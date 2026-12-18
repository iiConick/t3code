import { useState } from "react";
import { useGT } from "gt-react";
import { CircleDotIcon, SquareIcon, ListOrderedIcon, PlusIcon, XIcon } from "lucide-react";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { Input } from "../ui/input";
import { LabSelect, labHint, labField } from "./LabsShared";
import { MAX_STEPS, asSteps, step, type Step } from "./missions.logic";
import { type Studio, useStudioStore } from "./studio";
import { randomUUID } from "../../lib/utils";

type Marker = { thread: string; count: number; digest: string };
async function digest(items: string[]) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(items)),
  );
  return Array.from(new Uint8Array(bytes)).join(".");
}
export function WorkflowRecorder({
  studio,
  apply,
}: {
  studio: Studio;
  apply: (s: Step[]) => void;
}) {
  const gt = useGT();
  const [mark, save] = useStudioStore<Marker>(studio.key, "recorder", {
    thread: "",
    count: 0,
    digest: "",
  });
  const [selected, choose] = useState(mark.thread || studio.threads[0]?.id || "");
  const id = mark.thread || selected;
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const [review, show] = useState<{ messages: string[]; ids: string[]; chosen: number[] } | null>(
    null,
  );
  function clear() {
    return save({ thread: "", count: 0, digest: "" });
  }
  async function load(record: boolean) {
    lock(true);
    fail("");
    try {
      const all = await studio.prompts(id);
      if (record) {
        show(null);
        save({ thread: id, count: all.length, digest: await digest(all) });
        return;
      }
      if (
        mark.thread &&
        (all.length < mark.count || (await digest(all.slice(0, mark.count))) !== mark.digest)
      )
        throw new Error(
          gt`That chat changed during recording. Cancel recording and import the current prompts instead.`,
        );
      const messages = all.slice(mark.thread ? mark.count : 0);
      if (!messages.length)
        throw new Error(gt`No new prompts yet. Send a message in the selected chat first.`);
      show({
        messages,
        ids: messages.map(() => randomUUID()),
        chosen:
          messages.length <= MAX_STEPS
            ? messages.flatMap((v, i) => (v.length <= 16000 ? [i] : []))
            : [],
      });
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <div className="space-y-3 rounded-lg border bg-muted/25 p-3">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <CircleDotIcon className="size-4" />
        {gt`Workflow Recorder`}
      </h3>
      <p
        className={labHint}
      >{gt`Capture the prompts you send in one chat, or select earlier prompts. Tool calls, files and replies are excluded. Review private details before saving.`}</p>
      <LabSelect
        label={gt`Recording source`}
        value={id}
        items={studio.threads.map((t) => ({ id: t.id, label: t.title }))}
        choose={(v) => {
          choose(v);
          show(null);
          fail("");
        }}
        placeholder={gt`Choose a chat`}
        disabled={busy || !!mark.thread}
      />
      <div className="flex flex-wrap items-center gap-2">
        {mark.thread ? (
          <>
            <Button size="sm" disabled={busy} onClick={() => void load(false)}>
              <SquareIcon />
              {gt`Review recording`}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => studio.open(id)}
            >{gt`Open chat`}</Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => {
                clear();
                show(null);
                fail("");
              }}
            >{gt`Cancel recording`}</Button>
          </>
        ) : (
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={busy || !id}
              onClick={() => void load(true)}
            >{gt`Start recording`}</Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy || !id}
              onClick={() => void load(false)}
            >
              <ListOrderedIcon />
              {gt`Use existing prompts`}
            </Button>
          </>
        )}
      </div>
      {busy ? <p role="status">{gt`Reading prompts…`}</p> : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      {review ? (
        <div className="space-y-2">
          <p
            className={labHint}
          >{gt`Choose up to 12 prompts. These replace the draft steps below.`}</p>
          <div className="max-h-56 divide-y overflow-auto">
            {review.messages.map((text, i) => (
              <label className="flex items-start gap-2 py-2 text-xs" key={review.ids[i]}>
                <input
                  type="checkbox"
                  checked={review.chosen.includes(i)}
                  disabled={
                    text.length > 16000 ||
                    (!review.chosen.includes(i) && review.chosen.length >= MAX_STEPS)
                  }
                  onChange={() =>
                    show({
                      ...review,
                      chosen: review.chosen.includes(i)
                        ? review.chosen.filter((k) => k !== i)
                        : [...review.chosen, i],
                    })
                  }
                />
                <span className="min-w-0 whitespace-pre-wrap wrap-anywhere">
                  {text.length > 16000
                    ? gt`This prompt exceeds 16,000 characters. Add a shorter excerpt manually.`
                    : text}
                </span>
              </label>
            ))}
          </div>
          <Button
            size="sm"
            disabled={!review.chosen.length}
            onClick={() => {
              apply(
                asSteps(
                  review.messages.filter(
                    (text, i) => text.length <= 16000 && review.chosen.includes(i),
                  ),
                ),
              );
              show(null);
              clear();
            }}
          >{gt`Use selected prompts`}</Button>
        </div>
      ) : null}
    </div>
  );
}
export function StepEditor({
  steps,
  change,
  variants,
  forced,
}: {
  steps: readonly Step[];
  change: (steps: Step[]) => void;
  variants: boolean;
  forced: boolean;
}) {
  const gt = useGT();
  const update = (id: string, patch: Partial<Step>) =>
    change(steps.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  return (
    <div className="space-y-2">
      {steps.map((s, i) => (
        <details key={s.id} className="group min-w-0 rounded-lg border bg-background">
          <summary className="flex cursor-pointer items-center gap-3 p-3 text-sm font-medium hover:bg-muted/40">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs tabular-nums">
              {i + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">{s.title || gt`Untitled step`}</span>
              <span className="block truncate text-xs font-normal text-muted-foreground">
                {s.brief || gt`Add instructions`}
              </span>
            </span>
            <span className={labHint}>
              {s.after.length
                ? gt`After` +
                  " " +
                  s.after.map((id) => steps.findIndex((p) => p.id === id) + 1).join(", ")
                : forced
                  ? gt`Isolated`
                  : gt`Ready`}
            </span>
            <span className="text-xs text-muted-foreground group-open:hidden">{gt`Edit`}</span>
          </summary>
          <div className="space-y-3 border-t p-3">
            <label className={labField}>
              {gt`Role or step`}
              <Input
                maxLength={90}
                value={s.title}
                onChange={(e) => update(s.id, { title: e.target.value })}
              />
            </label>
            <label className={labField}>
              {gt`Instructions`}
              <Textarea
                rows={4}
                maxLength={16000}
                value={s.brief}
                onChange={(e) => update(s.id, { brief: e.target.value })}
              />
            </label>
            {i > 0 && !variants ? (
              <fieldset className="flex flex-wrap gap-3 text-xs">
                <legend className="mb-2 font-medium">{gt`Wait for reviewed outputs from`}</legend>
                {steps.slice(0, i).map((p) => (
                  <label key={p.id} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={s.after.includes(p.id)}
                      onChange={(e) =>
                        update(s.id, {
                          after: e.target.checked
                            ? [...s.after, p.id]
                            : s.after.filter((id) => id !== p.id),
                        })
                      }
                    />
                    {p.title}
                  </label>
                ))}
              </fieldset>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {!forced ? (
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={s.isolated}
                    onChange={(e) => update(s.id, { isolated: e.target.checked })}
                  />
                  {gt`Use an isolated Git worktree`}
                </label>
              ) : null}
              <Button
                variant="ghost-destructive"
                size="xs"
                disabled={steps.length <= (variants ? 2 : 1)}
                onClick={() =>
                  change(
                    steps
                      .filter((p) => p.id !== s.id)
                      .map((p) => ({ ...p, after: p.after.filter((d) => d !== s.id) })),
                  )
                }
              >
                <XIcon />
                {gt`Remove`}
              </Button>
            </div>
          </div>
        </details>
      ))}
      {steps.length < (variants ? 4 : MAX_STEPS) ? (
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            change([
              ...steps,
              step(randomUUID(), variants ? gt`Another option` : gt`New step`, "", [], forced),
            ])
          }
        >
          <PlusIcon />
          {variants ? gt`Add option` : gt`Add step`}
        </Button>
      ) : null}
    </div>
  );
}
