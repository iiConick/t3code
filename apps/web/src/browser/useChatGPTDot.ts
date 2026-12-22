import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { isAtomCommandInterrupted } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";

import { toastManager } from "~/components/ui/toast";
import { ensureLocalApi } from "~/localApi";
import {
  isPreviewSupportedInRuntime,
  readThreadPreviewState,
  setActivePreviewTab,
} from "~/previewStateStore";
import { rightPanelHostRef, useRightPanelStore } from "~/rightPanelStore";
import { previewEnvironment } from "~/state/preview";
import { useAtomCommand } from "~/state/use-atom-command";
import { canOpenLinksInApp } from "./browserLinkTarget";
import { openUrlInPreview } from "./openFileInPreview";

// The label is a local build preference. ChatGPT selects the dot for the signed-in account.
export const chatGPTDotName = import.meta.env.VITE_CHATGPT_DOT_NAME?.trim();
export const DOT_PRODUCT_NAME = "ChatGPT Dot";
const DOT_URL = "https://chatgpt.com/dots";
const opening = new Set<string>();

export function useChatGPTDot(thread: ScopedThreadRef | null, primary: EnvironmentId | null) {
  const gt = useGT();
  const openPreview = useAtomCommand(previewEnvironment.open, { reportFailure: false });
  // Never send the user's sign-in to a remote browser host.
  const local =
    thread && thread.environmentId === primary && isPreviewSupportedInRuntime()
      ? rightPanelHostRef(thread)
      : null;

  const open = async (external = true) => {
    try {
      if (!external && local && canOpenLinksInApp(local)) {
        const key = scopedThreadKey(local);
        if (opening.has(key)) return;
        const state = readThreadPreviewState(local);
        const existing = Object.values(state.sessions).find(
          ({ tabId, navStatus }) =>
            !state.closingTabIds.has(tabId) &&
            navStatus._tag !== "Idle" &&
            /^https:\/\/chatgpt\.com\/dots(?:[/?#]|$)/.test(navStatus.url),
        );
        if (existing) {
          setActivePreviewTab(local, existing.tabId);
          useRightPanelStore.getState().openBrowser(local, existing.tabId);
          return;
        }
        opening.add(key);
        try {
          const result = await openUrlInPreview({ threadRef: local, url: DOT_URL, openPreview });
          if (isAtomCommandInterrupted(result) || result._tag === "Success") return;
        } finally {
          opening.delete(key);
        }
      }
      await ensureLocalApi().shell.openExternal(DOT_URL);
    } catch {
      toastManager.add({ type: "error", title: gt`Unable to open in browser` });
    }
  };
  return { open, inApp: local !== null && canOpenLinksInApp(local) };
}
