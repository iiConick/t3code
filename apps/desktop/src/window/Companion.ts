import type { ForkUpdate } from "@t3tools/contracts";
import * as Electron from "electron";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- This per-window adapter executes fixed Git arguments without a shell or an inherited console.
import * as NodeChildProcess from "node:child_process";
import { msg } from "gt-i18n";
import { m } from "../i18n/messages.ts";
import {
  COMPANION_CANCEL_UPDATE,
  COMPANION_SHORTCUT,
  COMPANION_UPDATE,
  COMPANION_WATCH,
} from "../ipc/channels.ts";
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
        label: `${index + 1}  ${source.name
          .replaceAll("&", "&&")
          .replace(/[\r\n\t]/gu, " ")
          .slice(0, 100)}`,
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
  restart: () => Promise<boolean>,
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
  let applying = false;
  let offered: ForkUpdate | undefined;
  const send = (action: "talk" | "stop") => {
    if (watching && !contents.isDestroyed() && isApp()) contents.send(COMPANION_SHORTCUT, action);
  };
  const clear = () => {
    if (talking) Electron.globalShortcut.unregister(talkKey);
    if (stopping) Electron.globalShortcut.unregister(stopKey);
    if (watching && !contents.isDestroyed())
      holdBackgroundThrottlingOff(contents, "companion", false);
    granted = watching = talking = stopping = false;
  };
  contents.on("did-navigate", () => {
    offered = undefined;
    clear();
  });
  contents.on("render-process-gone", clear);
  contents.once("destroyed", clear);

  session.setDisplayMediaRequestHandler((request, callback) => {
    const frame = request.frame;
    if (
      applying ||
      picking ||
      watching ||
      !valid(frame) ||
      !request.userGesture ||
      !request.videoRequested ||
      request.audioRequested
    ) {
      callback(null);
      return;
    }
    picking = true;
    void Electron.desktopCapturer
      .getSources({
        types: ["window", "screen"],
        fetchWindowIcons: true,
        thumbnailSize: { width: 64, height: 36 },
      })
      .then((sources) => (valid(frame) ? chooseSource(window, sources) : null))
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

  contents.ipc.on(COMPANION_CANCEL_UPDATE, (event) => {
    if (applying && valid(event.senderFrame)) offered = undefined;
  });

  contents.ipc.handle(COMPANION_UPDATE, async (event, expected: unknown) => {
    const sender = event.senderFrame;
    if (!valid(sender) || checkout === null) return null;
    if (busy) throw new Error("An update is already in progress.");
    if (expected !== undefined && (typeof expected !== "string" || !window.isFocused())) {
      throw new Error("Update requires a focused AIMAX window.");
    }
    const reviewed = watching || picking || granted ? undefined : offered;
    busy = true;
    applying = expected !== undefined;
    const git = (...args: string[]) =>
      new Promise<string>((resolve, reject) => {
        NodeChildProcess.execFile(
          "git",
          ["-C", checkout, ...args],
          {
            windowsHide: true,
            timeout: 60_000,
            maxBuffer: 1024 * 1024,
            encoding: "utf8",
          },
          (error, stdout) => {
            if (error) reject(error);
            else resolve(stdout.trim());
          },
        );
      });
    try {
      const update = await checkFork(
        git,
        async (branch, current, target) =>
          valid(sender) &&
          !watching &&
          !picking &&
          !granted &&
          reviewed !== undefined &&
          reviewed === offered &&
          reviewed.branch === branch &&
          reviewed.current === current &&
          reviewed.target === target,
        expected,
      );
      offered = update.state === "available" ? update : undefined;
      if (update.state === "updated") await restart();
      return update;
    } finally {
      busy = false;
      applying = false;
    }
  });

  return () => {
    clear();
    session.setDisplayMediaRequestHandler(null);
  };
}
