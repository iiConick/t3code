import type { ForkUpdate } from "@t3tools/contracts";
import type * as Electron from "electron";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- This per-window adapter executes fixed Git arguments without a shell or an inherited console.
import * as NodeChildProcess from "node:child_process";
import { COMPANION_CANCEL_UPDATE, COMPANION_UPDATE } from "../ipc/channels.ts";
import { checkFork } from "./ForkUpdate.ts";

export function connectCompanion(
  window: Electron.BrowserWindow,
  isApp: () => boolean,
  checkout: string | null,
  restart: () => Promise<boolean>,
) {
  const contents = window.webContents;
  const valid = (frame: Electron.WebFrameMain | null) =>
    !contents.isDestroyed() && frame !== null && frame === contents.mainFrame && isApp();
  let busy = false;
  let applying = false;
  let offered: ForkUpdate | undefined;
  const clearOffer = () => {
    offered = undefined;
  };
  contents.on("did-navigate", clearOffer);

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
    const reviewed = offered;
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
    contents.off("did-navigate", clearOffer);
  };
}
