// This Windows entry runs before the desktop bundle exists. A warm start must load it
// synchronously so Electron can register its schemes before the ready event.
const { app, BrowserWindow, dialog, Menu, shell } = require("electron");
const { execFileSync, spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const desktop = path.resolve(__dirname, "..");
const root = path.resolve(desktop, "../..");
const home = process.env.AIMAX_DATA_DIR || path.join(process.env.LOCALAPPDATA, "AIMAX-Data");
const bin = path.join(process.env.LOCALAPPDATA, "vite-plus/bin");
const log = path.join(home, "desktop-build.log");
const stamp = path.join(desktop, "dist-electron/.aimax-build");
const icon = path.join(desktop, "resources/aimax.ico");
const outputs = [
  "apps/desktop/dist-electron/boot.cjs",
  "apps/desktop/dist-electron/compileCache.cjs",
  "apps/desktop/dist-electron/main.cjs",
  "apps/desktop/dist-electron/preload.cjs",
  "apps/desktop/dist-electron/electron/WindowsForegroundFocusWorker.cjs",
  "apps/server/dist/bin.mjs",
  "apps/server/dist/client/index.html",
];

function git(args) {
  return execFileSync("git.exe", args, {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
    timeout: 10000,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function revision() {
  return git(["rev-parse", "--verify", "HEAD"]).trim();
}

function needsInstall(head) {
  try {
    const [previous] = JSON.parse(fs.readFileSync(stamp, "utf8"));
    if (typeof previous !== "string" || !/^[a-f0-9]{40}$/u.test(previous)) return true;
    if (previous === head) return false;
    const paths = git([
      "diff",
      "--no-ext-diff",
      "--no-renames",
      "--name-only",
      "-z",
      previous,
      head,
      "--",
    ]);
    return paths
      .split("\0")
      .some(
        (file) =>
          file === "package.json" ||
          file.endsWith("/package.json") ||
          file === "pnpm-lock.yaml" ||
          file === "pnpm-workspace.yaml" ||
          file === ".pnpmfile.cjs" ||
          file === ".npmrc" ||
          file.startsWith("patches/"),
      );
  } catch {
    // A clean checkout or an interrupted build may not have the previous stamp or Git object.
    return true;
  }
}

function fingerprint(head, electronVersion = process.versions.electron) {
  const files = outputs.map((file) => {
    const stat = fs.statSync(path.join(root, file));
    return [stat.size, stat.mtimeMs];
  });
  return JSON.stringify([head, electronVersion, files]);
}

function current(head) {
  try {
    return fs.readFileSync(stamp, "utf8") === fingerprint(head);
  } catch {
    return false;
  }
}

function fail(error) {
  dialog.showErrorBox("AIMAX could not start", error.message);
  app.exit(1);
}

function runVp(fd, args, step) {
  return new Promise((resolve, reject) => {
    fs.writeSync(fd, "\n" + step + "\n");
    const child = spawn(path.join(bin, "vp.exe"), args, {
      cwd: root,
      windowsHide: true,
      stdio: ["ignore", fd, fd],
    });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(step + " failed. Check the log and try again."));
    });
  });
}

async function build(head) {
  const fd = fs.openSync(log, "w");
  try {
    let version = process.versions.electron;
    if (needsInstall(head)) {
      await runVp(fd, ["install", "--frozen-lockfile"], "Installing dependencies");
      await runVp(
        fd,
        ["run", "--filter", "@t3tools/desktop", "ensure:electron"],
        "Preparing Electron",
      );
      const manifest = path.join(desktop, "node_modules/electron/package.json");
      version = JSON.parse(fs.readFileSync(manifest, "utf8")).version;
    }
    if (head !== revision())
      throw new Error("The checkout changed during setup. Retry to build the current version.");
    await runVp(fd, ["run", "build:desktop"], "Building AIMAX");
    if (head !== revision())
      throw new Error("The checkout changed during setup. Retry to build the current version.");
    fs.writeFileSync(stamp, fingerprint(head, version));
  } finally {
    fs.closeSync(fd);
  }
}

async function prepare(head) {
  // Hold the same profile lock as DesktopClerk before replacing any running app's files.
  const data = app.getPath("appData");
  const legacy = path.join(data, "T3 Code (Dev)");
  const profile = fs.existsSync(legacy) ? legacy : path.join(data, "t3code-dev");
  fs.mkdirSync(profile, { recursive: true });
  app.setPath("userData", profile);
  if (!app.requestSingleInstanceLock({ stageLabel: "Dev", execPath: process.execPath })) {
    app.quit();
    return;
  }

  await app.whenReady();
  Menu.setApplicationMenu(null);
  const splash = new BrowserWindow({
    title: "AIMAX",
    icon,
    width: 408,
    height: 132,
    useContentSize: true,
    center: true,
    show: false,
    frame: false,
    resizable: false,
    closable: false,
    backgroundColor: "#131219",
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: false,
    },
  });
  app.on("second-instance", () => {
    if (splash.isMinimized()) splash.restore();
    splash.focus();
  });
  splash.once("ready-to-show", () => splash.show());
  await splash.loadURL(
    "data:text/html;charset=utf-8," +
      encodeURIComponent(`<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
  body { margin:0; height:100vh; display:flex; align-items:center; gap:18px; padding:0 30px;
    background:#131219; color:#f7f6ff; font:14px 'Segoe UI',sans-serif; -webkit-app-region:drag }
  svg { padding:10px; border-radius:14px; background:linear-gradient(135deg,#9b5bff,#4c24bc) }
  strong { font-size:18px; letter-spacing:2px }
  p { margin:5px 0 0; color:#c3bfce }
</style>
<svg width="38" height="38" viewBox="0 0 32 24" fill="none" stroke="white"
 stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round">
 <path d="M2 22 16 2l14 20H10l8-12M7 22l9-14"/>
</svg>
<div><strong>AIMAX</strong><p>Preparing this version…</p><p>This can take a few minutes.</p></div>`),
  );

  let requested = head;
  for (;;) {
    try {
      await build(requested);
      break;
    } catch (error) {
      const { response } = await dialog.showMessageBox(splash, {
        type: "error",
        title: "AIMAX",
        message: error.message,
        detail: log,
        buttons: ["Retry", "Show log", "Close"],
        defaultId: 0,
        cancelId: 2,
      });
      if (response === 0) {
        requested = revision();
        continue;
      }
      if (response === 1) shell.showItemInFolder(log);
      app.exit(1);
      return;
    }
  }
  // Dependency updates can point the Electron package at a different runtime.
  app.relaunch({
    execPath: path.join(desktop, "node_modules/electron/dist/electron.exe"),
    args: [__filename],
  });
  app.exit(0);
}

try {
  if (!path.isAbsolute(home)) throw new Error("AIMAX_DATA_DIR must be an absolute path.");
  // Both the setup lock and the desktop runtime need the same private Chromium profile.
  const roaming = path.join(home, "Roaming");
  fs.mkdirSync(roaming, { recursive: true });
  app.setPath("appData", roaming);
  process.env.APPDATA = roaming;
  process.chdir(desktop);
  process.env.PATH = bin + path.delimiter + process.env.PATH;
  process.env.T3CODE_HOME = home;
  process.env.T3CODE_AIMAX_DESKTOP = "true";
  for (const key of [
    "T3CODE_PORT",
    "T3CODE_BUILT_DEV",
    "T3CODE_DESKTOP_DEV",
    "VITE_DEV_SERVER_URL",
    "VITE_HTTP_URL",
    "VITE_WS_URL",
  ]) {
    delete process.env[key];
  }
  const head = revision();
  if (current(head)) {
    require("../dist-electron/boot.cjs");
  } else {
    prepare(head).catch(fail);
  }
} catch (error) {
  fail(error);
}
