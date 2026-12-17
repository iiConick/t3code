// This Windows entry runs before the desktop bundle exists. A warm start must load it
// synchronously so Electron can register its schemes before the ready event.
const { app, BrowserWindow, dialog, Menu } = require("electron");
const { execFileSync, spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const desktop = path.resolve(__dirname, "..");
const root = path.resolve(desktop, "../..");
const home = path.join(process.env.LOCALAPPDATA, "AIMAX-Data");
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

function revision() {
  return execFileSync("git.exe", ["rev-parse", "--verify", "HEAD"], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
    timeout: 10000,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function fingerprint(head) {
  const files = outputs.map((file) => {
    const stat = fs.statSync(path.join(root, file));
    return [stat.size, stat.mtimeMs];
  });
  return JSON.stringify([head, process.versions.electron, files]);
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

function build() {
  return new Promise((resolve, reject) => {
    const fd = fs.openSync(log, "w");
    try {
      const child = spawn(path.join(bin, "vp.exe"), ["run", "build:desktop"], {
        cwd: root,
        windowsHide: true,
        stdio: ["ignore", fd, fd],
      });
      child.once("error", reject);
      child.once("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error("The desktop build failed. Check the log and try again.\n\n" + log));
      });
    } finally {
      fs.closeSync(fd);
    }
  });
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
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false },
  });
  app.on("second-instance", () => {
    if (splash.isMinimized()) splash.restore();
    splash.focus();
  });
  splash.once("ready-to-show", () => splash.show());
  await splash.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(`<!doctype html>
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
<div><strong>AIMAX</strong><p>Preparing this version…</p><p>This can take a few minutes.</p></div>`));

  await build();
  if (head !== revision()) throw new Error("AIMAX changed during setup. Open it again to finish.");
  fs.writeFileSync(stamp, fingerprint(head));
  app.relaunch({ args: [__filename] });
  app.exit(0);
}

try {
  fs.mkdirSync(home, { recursive: true });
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
