import { useGT } from "gt-react";
import { LayoutDashboardIcon, PuzzleIcon } from "lucide-react";
import { cn } from "../../lib/utils";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Button } from "../ui/button";

export function SidebarDashboardShortcut({
  active,
  open,
}: {
  active: boolean;
  open: (gallery: boolean) => void;
}) {
  const gt = useGT();
  const label = gt`Browse add-ons`;
  return (
    <div className="flex items-center gap-1 not-pointer-fine:mt-5">
      <button
        type="button"
        className={cn(
          "flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-(--control-radius) px-(--sidebar-row-content-inset) text-left text-sm font-medium text-sidebar-foreground/90 outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          active && "bg-sidebar-row-active text-sidebar-foreground",
        )}
        aria-current={active ? "page" : undefined}
        onClick={() => open(false)}
      >
        <LayoutDashboardIcon className="size-4 shrink-0 text-(--sidebar-icon-color)" aria-hidden />
        <span className="truncate">{gt`Dashboard`}</span>
      </button>
      <SharedTooltipTrigger
        label={label}
        render={
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-sm"
            aria-label={label}
            onClick={() => open(true)}
          />
        }
      >
        <PuzzleIcon className="size-4" aria-hidden />
      </SharedTooltipTrigger>
    </div>
  );
}
