import { useState } from "react";
import { useGT } from "gt-react";
import { LockKeyholeIcon, SlidersHorizontalIcon } from "lucide-react";
import { skillParagraphs, type SkillLearning } from "@t3tools/contracts";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { Switch } from "../ui/switch";
import { ClarificationSelect } from "./ClarificationSelect";

const hint = "text-xs font-normal leading-relaxed text-muted-foreground";

export function SkillLearningControls({
  value,
  onChange,
  instructions,
  initiallyOpen,
  hidden,
  clearHidden,
}: {
  value: SkillLearning;
  onChange: (value: SkillLearning) => void;
  instructions: string;
  initiallyOpen: boolean;
  hidden: number;
  clearHidden: (() => void) | null;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(initiallyOpen);
  const assisted = value.mode === "assisted";
  const paragraphs = Array.from(new Set([...value.locked, ...skillParagraphs(instructions)]));
  return (
    <div className="rounded-lg border">
      <div className="flex items-center gap-2 px-3 py-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <SlidersHorizontalIcon />
          {gt`Learning settings`}
        </Button>
        <span className="ml-auto text-xs text-muted-foreground">
          {assisted ? gt`Assisted` : gt`Static`}
        </span>
        <Switch
          aria-label={gt`Assisted learning`}
          checked={assisted}
          onCheckedChange={(checked) => {
            onChange({ ...value, mode: checked ? "assisted" : "static" });
            if (checked) setOpen(true);
          }}
        />
      </div>
      {!open ? (
        <p className={hint + " px-3 pb-3"}>
          {assisted
            ? gt`You approve every suggested skill edit.`
            : gt`Turn on Assisted to suggest edits from feedback.`}
        </p>
      ) : null}
      {open ? (
        <div className="space-y-3 border-t px-3 py-3">
          <p className={hint}>
            {assisted
              ? gt`Review a proposed edit from a message you select. You approve every change.`
              : gt`Static skills only change when you edit them. Enable Assisted to learn from a message.`}
          </p>
          {assisted ? (
            <label className="grid gap-1.5 text-sm font-medium">
              {gt`Learning focus`}
              <Textarea
                value={value.focus}
                maxLength={1000}
                rows={2}
                size="sm"
                placeholder={gt`For example, improve the structure and keep my methodology.`}
                onChange={(e) => onChange({ ...value, focus: e.target.value })}
              />
            </label>
          ) : null}
          {assisted ? (
            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={value.crossChat !== false}
                onCheckedChange={(crossChat) => onChange({ ...value, crossChat })}
              />
              {gt`Include when this project learns across chats`}
            </label>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">{gt`Clarification style`}</span>
            <ClarificationSelect
              value={value.clarification}
              onChange={(clarification) => onChange({ ...value, clarification })}
              canInherit
            />
          </div>
          {paragraphs.length > 0 ? (
            <details>
              <summary className="cursor-pointer text-sm font-medium">
                <LockKeyholeIcon className="mr-1 inline size-3.5" />
                {gt`Protected paragraphs`} ({value.locked.length})
              </summary>
              <p
                className={hint + " my-2"}
              >{gt`Checked paragraphs must stay intact. Save after unlocking before you edit their text.`}</p>
              <div className="max-h-40 space-y-2 overflow-auto">
                {paragraphs.map((text) => {
                  const checked = value.locked.includes(text);
                  return (
                    <label
                      key={text}
                      className="flex select-text items-start gap-2 text-xs leading-relaxed"
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 accent-primary"
                        checked={checked}
                        disabled={!checked && value.locked.length >= 64}
                        onChange={() =>
                          onChange({
                            ...value,
                            locked: checked
                              ? value.locked.filter((s) => s !== text)
                              : [...value.locked, text],
                          })
                        }
                      />
                      <span className="min-w-0 whitespace-pre-wrap wrap-anywhere">{text}</span>
                    </label>
                  );
                })}
              </div>
            </details>
          ) : null}
          {hidden > 0 ? (
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={!clearHidden}
              onClick={() => clearHidden?.()}
            >
              {gt`Reset hidden suggestions`} ({hidden})
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
