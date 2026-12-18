import { useState } from "react";
import { useGT } from "gt-react";
import { ArrowUpRightIcon, Trash2Icon } from "lucide-react";
import { Button } from "../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger } from "../ui/select";
import { Modal } from "../dashboard/parts";
import type { Studio } from "./studio";

export const labField = "grid min-w-0 gap-1.5 text-xs font-medium";
export const labHint = "text-xs leading-relaxed text-muted-foreground";
export const labPanel = "min-w-0 space-y-4 rounded-xl border bg-card p-4 text-sm shadow-xs @lg:p-5";

export function LabSelect({
  label,
  value,
  items,
  choose,
  placeholder,
  disabled = false,
}: {
  label: string;
  value: string;
  items: readonly { id: string; label: string }[];
  choose: (v: string) => void;
  placeholder: string;
  disabled?: boolean;
}) {
  return (
    <Select
      value={value || null}
      onValueChange={(v) => {
        if (v !== null) choose(v);
      }}
      disabled={disabled || !items.length}
    >
      <SelectTrigger aria-label={label} className="w-full min-w-0">
        <span className="truncate">{items.find((i) => i.id === value)?.label || placeholder}</span>
      </SelectTrigger>
      <SelectPopup alignItemWithTrigger={false}>
        {items.map((item) => (
          <SelectItem key={item.id} value={item.id}>
            <span className="block max-w-72 wrap-anywhere">{item.label}</span>
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

export function ThreadLink({ studio, id }: { studio: Studio; id: string }) {
  const gt = useGT();
  const phase = studio.status(id);
  const labels = {
    pending: gt`Queued`,
    running: gt`Running`,
    review: gt`Needs attention`,
    complete: gt`Complete`,
    failed: gt`Failed`,
    stopped: gt`Stopped`,
    unknown: gt`Status unavailable`,
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className={labHint}>{labels[phase]}</span>
      <Button
        variant="outline"
        size="xs"
        disabled={!studio.threads.some((t) => t.id === id)}
        onClick={() => studio.open(id)}
      >
        {gt`Open chat`}
        <ArrowUpRightIcon />
      </Button>
    </div>
  );
}

export function DeleteRecord({
  name,
  onDelete,
  disabled = false,
}: {
  name: string;
  onDelete: () => void;
  disabled?: boolean;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="icon-sm"
        variant="ghost-destructive"
        aria-label={gt`Delete record`}

        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <Trash2Icon />
      </Button>
      {open ? (
        <Modal
          title={gt`Delete this record?`}
          description={name.slice(0, 140)}
          close={() => setOpen(false)}
          footer={
            <>
              <Button variant="outline" onClick={() => setOpen(false)}>{gt`Cancel`}</Button>
              <Button
                variant="destructive"
                onClick={() => {
                  setOpen(false);
                  onDelete();
                }}
              >{gt`Delete`}</Button>
            </>
          }
        >
          {gt`This removes the saved record on this device. Linked chats and running agents are unaffected.`}
        </Modal>
      ) : null}
    </>
  );
}

export function downloadLab(filename: string, text: string) {
  const url = URL.createObjectURL(
    new Blob([text], {
      type: filename.endsWith(".tex")
        ? "text/plain;charset=utf-8"
        : "application/json;charset=utf-8",
    }),
  );
  try {
    const link = document.createElement("a");
    link.download = filename;
    link.href = url;
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
