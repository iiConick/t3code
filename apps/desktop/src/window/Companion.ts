import * as Electron from "electron";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- This per-window adapter executes fixed Git arguments without a shell or an inherited console.
import { execFile } from "node:child_process";
import { msg } from "gt-i18n";
import { m } from "../i18n/messages.ts";
import { COMPANION_SHORTCUT, COMPANION_UPDATE, COMPANION_WATCH } from "../ipc/channels.ts";
import { holdBackgroundThrottlingOff } from "./backgroundThrottling.ts";
import { checkFork } from "./ForkUpdate.ts";

const talkKey = "CommandOrControl+Shift+F9";
const stopKey = "CommandOrControl+Shift+F10";

function chooseSource(window: Electron.BrowserWindow, sources: Electron.DesktopCapturerSource[]) {
  return new Promise<Electron.DesktopCapturerSource | null>((resolve) => {
    if (window.isDestroyed() || sources.length === 0) return resolve(null);
    const menu = Electron.Menu.buildFromTemplate([
      { label: m(msg("Share one window or screen without audio")), enabled: false },
      { type: "separator" },
      ...sources.map((source, index) => ({
        label: `${index + 1}  ${source.name.replaceAll("&", "&&").replace(/[\r\n\t]/gu, " ").slice(0, 100)}`,
        ...(source.appIcon && !source.appIcon.isEmpty()
          ? { icon: source.appIcon.resize({ width: 16, height: 16 }) }
          : {}),
        click: () => resolve(source),
      })),
      { type: "separator" },
      { label: m(msg("Cancel")), click: () => resolve(null) },
    ]);
    menu.popup({ window, callback: () => setImmediate(() => resolve(null)) });
  });
}

export function connectCompanion(
  window: Electron.BrowserWindow,
  isApp: () => boolean,
  checkout: string | null,
) {
  const contents = window.webContents;
  const session = contents.session;
  const valid = (frame: Electron.WebFrameMain | null) =>
    !contents.isDestroyed() && frame !== null && frame === contents.mainFrame && isApp();
  let picking = false;
  let granted = false;
  let watching = false;
  let talking = false;
  let stopping = false;
  let busy = false;
  const send = (action: "talk" | "stop") => {
    if (watching && !contents.isDestroyed() && isApp()) contents.send(COMPANION_SHORTCUT, action);
  };
  const clear = () => {
    if (talking) Electron.globalShortcut.unregister(talkKey);
    if (stopping) Electron.globalShortcut.unregister(stopKey);
    if (watching && !contents.isDestroyed()) holdBackgroundThrottlingOff(contents, "companion", false);
    granted = watching = talking = stopping = false;
  };
  contents.on("did-navigate", clear);
  contents.on("render-process-gone", clear);
  contents.once("destroyed", clear);

  session.setDisplayMediaRequestHandler((request, callback) => {
    const frame = request.frame;
    if (picking || watching || !valid(frame) || !request.userGesture ||
        !request.videoRequested || request.audioRequested) {
      callback(null);
      return;
    }
    picking = true;
    void Electron.desktopCapturer.getSources({
      types: ["window", "screen"],
      fetchWindowIcons: true,
      thumbnailSize: { width: 64, height: 36 },
    }).then((sources) => valid(frame) ? chooseSource(window, sources) : null)
      .catch(() => null)
      .then((source) => {
        picking = false;
        granted = source !== null && valid(frame);
        callback(granted && source ? { video: source } : null);
      });
  });

  contents.ipc.handle(COMPANION_WATCH, (event, active: unknown, voice: unknown) => {
    if (!valid(event.senderFrame)) return false;
    if (active !== true) {
      clear();
      return true;
    }
    if (!granted) return false;
    if (!watching) {
      watching = true;
      holdBackgroundThrottlingOff(contents, "companion", true);
    }
    if (voice !== true && talking) {
      Electron.globalShortcut.unregister(talkKey);
      talking = false;
    }
    if (!stopping) stopping = Electron.globalShortcut.register(stopKey, () => send("stop"));
    if (voice === true && !talking) {
      talking = Electron.globalShortcut.register(talkKey, () => send("talk"));
    }
    return stopping && (voice !== true || talking);
  });

  contents.ipc.handle(COMPANION_UPDATE, async (event, expected: unknown) => {
    const sender = event.senderFrame;
    if (!valid(sender) || checkout === null || busy) return null;
    if (expected !== undefined && typeof expected !== "string") return null;
    busy = true;
    const git = (...args: string[]) => new Promise<string>((resolve, reject) => {
      execFile("git", ["-C", checkout, ...args], {
        windowsHide: true, timeout: 60_000, maxBuffer: 1024 * 1024, encoding: "utf8",
      }, (error, stdout) => {
        if (error) reject(error);
        else resolve(stdout.trim());
      });
    });
    try {
      return await checkFork(git, async (branch, current, target) => {
        if (!valid(sender) || watching) return false;
        const answer = await Electron.dialog.showMessageBox(window, {
          type: "question",
          message: m(msg("Update this development checkout?")),
          detail: `iiConick/t3code · ${branch}\n${current.slice(0, 10)} → ${target.slice(0, 10)}\n\n` +
            m(msg("Files will change immediately. Stop running tasks first. Restart the development app after updating.")),
          buttons: [m(msg("Cancel")), m(msg("Update"))],
          defaultId: 0,
          cancelId: 0,
        });
        return answer.response === 1 && valid(sender) && !watching;
      }, expected);
    } finally {
      busy = false;
    }
  });

  return () => {
    clear();
    session.setDisplayMediaRequestHandler(null);
  };
}
