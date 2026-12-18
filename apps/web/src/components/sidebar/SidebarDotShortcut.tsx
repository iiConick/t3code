import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { ArrowUpRightIcon, PawPrintIcon } from "lucide-react";

import { DOT_PRODUCT_NAME, useChatGPTDot } from "../../browser/useChatGPTDot";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Button } from "../ui/button";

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
  const externalLabel = gt`Open in system browser`;
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        className="flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-(--control-radius) px-(--sidebar-row-content-inset) text-left text-sm font-medium text-sidebar-foreground/90 outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        onClick={(event) => void dot.open(event.ctrlKey || event.metaKey)}
      >
        <PawPrintIcon className="size-4 shrink-0 text-(--sidebar-icon-color)" aria-hidden />
        <span className="truncate" dir="auto">
          {name}
        </span>
        <span className="truncate text-xs font-normal text-sidebar-muted-foreground">
          {DOT_PRODUCT_NAME}
        </span>
        {!dot.inApp ? (
          <ArrowUpRightIcon
            aria-hidden
            className="ml-auto size-3.5 shrink-0 text-sidebar-muted-foreground"
          />
        ) : null}
      </button>
      {dot.inApp ? (
        <SharedTooltipTrigger
          label={externalLabel}
          render={
            <Button
              type="button"
              variant="ghost-muted"
              size="icon-sm"
              aria-label={externalLabel}
              onClick={() => void dot.open(true)}
            />
          }
        >
          <ArrowUpRightIcon className="size-3.5" aria-hidden />
        </SharedTooltipTrigger>
      ) : null}
    </div>
  );
}
