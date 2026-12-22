import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { ArrowUpRightIcon, PanelRightOpenIcon, PawPrintIcon } from "lucide-react";

import { DOT_PRODUCT_NAME, useChatGPTDot } from "../../browser/useChatGPTDot";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Button } from "../ui/button";
import { SidebarMenuButton } from "../ui/sidebar";

export function SidebarDotShortcut({
  name,
  thread,
  primary,
}: {
  name: string;
  thread: ScopedThreadRef | null;
  primary: EnvironmentId | null;
}) {
  const gt = useGT();
  const dot = useChatGPTDot(thread, primary);
  const panelLabel = gt`Open in browser panel`;
  return (
    <div className="group/shortcut flex items-center gap-1">
      <SidebarMenuButton
        type="button"
        variant="shortcut"
        className="min-w-0 flex-1"
        title={gt`Open in system browser`}
        onClick={() => void dot.open(true)}
      >
        <PawPrintIcon aria-hidden />
        <span className="truncate" dir="auto">
          {name}
        </span>
        <span className="sr-only">{DOT_PRODUCT_NAME}</span>
        <ArrowUpRightIcon
          aria-hidden
          className="ml-auto size-3.5 shrink-0 pointer-fine:opacity-0 group-hover/shortcut:opacity-100 group-focus-within/shortcut:opacity-100"
        />
      </SidebarMenuButton>
      {dot.inApp ? (
        <span className="flex pointer-fine:opacity-0 group-hover/shortcut:opacity-100 group-focus-within/shortcut:opacity-100">
          <SharedTooltipTrigger
            label={panelLabel}
            render={
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-sm"
                aria-label={panelLabel}
                onClick={() => void dot.open(false)}
              />
            }
          >
            <PanelRightOpenIcon className="size-3.5" aria-hidden />
          </SharedTooltipTrigger>
        </span>
      ) : null}
    </div>
  );
}
