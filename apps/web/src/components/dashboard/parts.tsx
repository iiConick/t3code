import type { ReactNode } from "react";
import { useGT } from "gt-react";
import { cn } from "../../lib/utils";
import { Dialog, DialogPopup, DialogTitle, DialogDescription } from "../ui/dialog";
import type { Entry } from "./catalog";

export function EntryIcon({
  item,
  large = false,
}: {
  item: Pick<Entry, "Icon" | "tone">;
  large?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-lg",
        large ? "size-10" : "size-8",
        item.tone,
      )}
    >
      <item.Icon className={large ? "size-5" : "size-4"} strokeWidth={1.85} />
    </span>
  );
}
export function useLabels() {
  const gt = useGT();
  const origins = {
    widget: gt`Built in`,
    starter: gt`Starter`,
    studio: gt`Skill Manager`,
    community: gt`Shared`,
    server: gt`Saved copy`,
    import: gt`Imported`,
    file: gt`File preview`,
    custom: gt`Personal`,
  };
  return {
    kind: (entry: Entry) =>
      entry.addon ? (entry.addon.kind === "skill" ? gt`Skill` : gt`Checklist`) : gt`Widget`,
    source: (entry: Entry) =>
      entry.addon && entry.source && entry.origin === "import"
        ? gt`Community copy`
        : origins[entry.origin],
  };
}

export function Modal({
  title,
  description,
  close,
  children,
  footer,
  icon,
}: {
  title: string;
  description: string;
  close: () => void;
  children: ReactNode;
  footer: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="max-h-[min(90dvh,790px)] max-w-[600px] overflow-hidden">
        <div className="flex shrink-0 items-center gap-3 border-b px-5 py-4 pr-12">
          {icon}
          <div className="min-w-0">
            <DialogTitle className="break-words" dir="auto">
              {title}
            </DialogTitle>
            <DialogDescription className="mt-1 break-words">{description}</DialogDescription>
          </div>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5 text-sm">
          {children}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-5 py-3">
          {footer}
        </div>
      </DialogPopup>
    </Dialog>
  );
}
