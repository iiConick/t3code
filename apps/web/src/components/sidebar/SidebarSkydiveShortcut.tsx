import { useAtomValue } from "@effect/atom-react";
import type { DesktopBridge } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useGT } from "gt-react";
import { ArrowUpRightIcon, AudioLinesIcon } from "lucide-react";
import { useState } from "react";

import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarMenuButton } from "../ui/sidebar";
import { toastManager } from "../ui/toast";

export const SKYDIVE_NAME = "Skydive";

// Share one local Windows installation check between the sidebar and its customization menu.
const skydiveAtom = Atom.make((get): DesktopBridge["skydive"] => {
  const bridge = window.desktopBridge?.skydive;
  bridge?.isInstalled().then(
    (installed) => {
      if (installed) get.setSelf(bridge);
    },
    () => undefined,
  );
  return undefined;
}).pipe(Atom.keepAlive, Atom.withLabel("desktop:skydive"));

export function useSkydive() {
  return useAtomValue(skydiveAtom);
}

export function SidebarSkydiveShortcut() {
  const skydive = useSkydive();
  const [opening, setOpening] = useState(false);
  const gt = useGT();
  if (!skydive) return null;

  const open = async () => {
    setOpening(true);
    const opened = await skydive.open().catch(() => false);
    setOpening(false);
    if (!opened) {
      toastManager.add({
        type: "error",
        title: gt`Could not open ${{ app: SKYDIVE_NAME }}. Try opening it from the ChatGPT desktop app.`,
      });
    }
  };

  return (
    <SharedTooltipTrigger
      label={gt`Open ${{ app: SKYDIVE_NAME }} on this PC`}
      side="right"
      render={
        <SidebarMenuButton
          type="button"
          variant="shortcut"
          disabled={opening}
          onClick={() => void open()}
        />
      }
    >
      <AudioLinesIcon aria-hidden />
      <span className="truncate">{SKYDIVE_NAME}</span>
      <ArrowUpRightIcon aria-hidden className="ml-auto size-3.5" />
    </SharedTooltipTrigger>
  );
}
