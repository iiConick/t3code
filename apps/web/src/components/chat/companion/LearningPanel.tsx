import { useState } from "react";
import { useGT } from "gt-react";
import {
  BrainIcon,
  MessagesSquareIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { Button } from "../../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { Switch } from "../../ui/switch";
import type { Learning } from "./useLearning";
import type { Skill } from "./skills";
import { PreferenceEditor, ReviewCard } from "./LearningReview";

function Choice({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid min-w-0 gap-1 text-xs font-medium">
      <span>{label}</span>
      <Select
        value={value}
        disabled={!!disabled}
        onValueChange={(v) => {
          if (v !== null) onChange(v);
        }}
      >
        <SelectTrigger size="sm" className="w-full min-w-0" aria-label={label}>
          <SelectValue>{options.find((o) => o.value === value)?.label}</SelectValue>
        </SelectTrigger>
        <SelectPopup align="start" alignItemWithTrigger={false}>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
    </div>
  );
}

function Toggle({
  label,
  detail,
  onChange,
  checked,
  disabled,
}: {
  label: string;
  detail?: string;
  onChange: (next: boolean) => void;
  checked: boolean;
  disabled?: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 text-sm">
      <span className="grid min-w-0 gap-0.5">
        <span className="font-medium">{label}</span>
        {detail ? (
          <span className="text-xs leading-relaxed text-muted-foreground">{detail}</span>
        ) : null}
      </span>
      <Switch
        aria-label={label}
        checked={checked}
        disabled={!!disabled}
        onCheckedChange={onChange}
      />
    </label>
  );
}

function ReviewSettings({ learning, check }: { learning: Learning; check: (ok: boolean) => void }) {
  const gt = useGT();
  const { project: p, store, models, canReview, usage } = learning;
  const options = [
    { value: "", label: gt`On device · no model` },
    ...models.map((m) => ({ value: m.key, label: m.label })),
  ];
  if (!canReview) options.push({ value: p.reviewer, label: gt`Reviewer unavailable` });
  return (
    <div className="grid gap-3">
      <Choice
        label={gt`Reviewer`}
        value={p.reviewer}
        options={options}
        onChange={(reviewer) => check(store.project({ reviewer, frequency: "manual" }))}
      />
      <p className="text-xs leading-relaxed text-muted-foreground">
        {p.reviewer
          ? gt`Each review sends up to four feedback excerpts to the selected Codex model and uses your allowance. Choosing an automatic frequency authorizes these calls.`
          : gt`Local matching is free. No feedback is sent to a model.`}
      </p>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <Choice
          label={gt`Review frequency`}
          value={p.frequency}
          options={[
            { value: "manual", label: gt`On request` },
            { value: "reply", label: gt`After a reply` },
            { value: "daily", label: gt`Once a day` },
          ]}
          onChange={(value) => {
            if (value === "manual" || value === "reply" || value === "daily")
              check(store.project({ frequency: value }));
          }}
        />
        <Choice
          label={gt`Daily cap`}
          value={String(p.cap)}
          options={[0, 1, 2, 3, 5, 10, 20].map((n) => ({ value: String(n), label: String(n) }))}
          onChange={(value) => check(store.project({ cap: Number(value) }))}
        />
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {gt`Today · ${{ used: usage.used }} of ${{ cap: p.cap }} reviews · ${{ calls: usage.calls }} model calls`}
        {p.frequency === "daily" ? (
          <span className="mt-1 block">{gt`Runs on the first eligible batch while the project is open.`}</span>
        ) : null}
        {usage.used >= p.cap ? (
          <span className="mt-1 block">{gt`Daily limit reached. Chat is still available.`}</span>
        ) : null}
      </p>
    </div>
  );
}

export default function LearningPanel({
  learning,
  skills,
  write,
  close,
}: {
  learning: Learning;
  skills: readonly Skill[];
  write: (before: Skill, next: Skill) => boolean;
  close: () => void;
}) {
  const gt = useGT();
  const { mode, project: p, store, profile, batches } = learning;
  const [error, setError] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const check = (ok: boolean) => setError(!ok);
  const preferences = profile.preferences.filter(
    (item) => item.project === p.id || item.project === null,
  );
  const header = "flex items-center gap-2 text-sm font-semibold";
  const hint = "text-xs leading-relaxed text-muted-foreground";
  const box = "grid min-w-0 gap-3 rounded-xl border p-4";
  return (
    <div className="grid min-w-0 gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="me-auto text-xl font-semibold">{gt`Automatic skill reviews`}</h2>
        <Toggle
          label={gt`Temporary chat`}
          checked={mode.temporary}
          onChange={(temporary) => check(store.chat({ temporary }))}
        />
      </div>
      <p className="-mt-3 max-w-prose text-sm leading-relaxed text-muted-foreground">{gt`Turn on Learn from feedback, then use a skill in two chats. If you repeat a correction, review the suggestion here before anything changes.`}</p>
      {error || learning.failed ? (
        <p role="alert" className="text-sm text-destructive">
          {!error && learning.failed === "file-unavailable"
            ? gt`Open a chat with access to the original skill and retry the review. Your examples are still saved.`
            : gt`Could not complete this change. Check local storage and try again.`}
        </p>
      ) : null}
      {mode.temporary ? (
        <div className="flex items-start gap-3 rounded-xl border bg-muted/30 p-5">
          <ShieldCheckIcon className="size-5 shrink-0 text-aimax" />
          <p className="text-sm leading-relaxed">{gt`Learning, discovery and personalization are off for this chat. You can still choose skills yourself. Chat history and sync settings are unchanged.`}</p>
        </div>
      ) : (
        <div className="grid items-start gap-5 md:grid-cols-[minmax(16rem,0.85fr)_minmax(0,1.35fr)]">
          <div className="grid min-w-0 gap-3">
            <section className={box}>
              <h3 className={header}>
                <SlidersHorizontalIcon className="size-4 text-aimax" />
                {gt`This project`}
              </h3>
              <Toggle
                label={gt`Learn from feedback`}
                checked={p.learning}
                detail={gt`Use new corrections after replies. Turning this off clears pending evidence.`}
                onChange={(learning) => check(store.project({ learning }))}
              />
              {p.learning ? (
                <div className="grid gap-3 border-s-2 border-aimax/30 ps-3">
                  <Choice
                    label={gt`Allowed chats`}
                    value={p.relevant ? "relevant" : "invoked"}
                    options={[
                      { value: "invoked", label: gt`Invoked skills only` },
                      { value: "relevant", label: gt`Relevant conversations` },
                    ]}
                    onChange={(value) => check(store.project({ relevant: value === "relevant" }))}
                  />
                  <p className={hint}>
                    {p.relevant
                      ? gt`Also considers feedback without a skill in this project. Narrowing the scope clears pending examples.`
                      : gt`Only after you explicitly select an Assisted skill that allows cross-chat learning.`}
                  </p>
                  <details>
                    <summary className="cursor-pointer py-1 text-xs font-medium">{gt`Advanced matching`}</summary>
                    <Toggle
                      label={gt`Discover skill matches`}
                      checked={p.relevant && p.discover}
                      disabled={!p.relevant}
                      detail={gt`Match repeated steps to eligible skills in relevant conversations. You choose the destination.`}
                      onChange={(discover) => check(store.project({ discover }))}
                    />
                  </details>
                </div>
              ) : null}
              <Toggle
                label={gt`Use approved preferences`}
                checked={p.personalize}
                detail={gt`Include matching defaults in messages to your provider. Sent text can stay in history.`}
                onChange={(personalize) => check(store.project({ personalize }))}
              />
            </section>
            <details className="rounded-xl border p-4">
              <summary className="cursor-pointer text-sm font-medium">
                <ShieldCheckIcon className="mx-1 inline size-4 text-aimax" />
                {gt`This chat`}
              </summary>
              <div className="mt-3 grid gap-3">
                <Toggle
                  label={gt`Pause learning`}
                  checked={mode.paused}
                  onChange={(paused) => check(store.chat({ paused }))}
                  detail={gt`Remove this chat’s pending examples and stop reviews. Keep approved defaults.`}
                />
                <Toggle
                  label={gt`Disable personalization`}
                  checked={mode.unpersonalized}
                  onChange={(unpersonalized) => check(store.chat({ unpersonalized }))}
                />
              </div>
            </details>
          </div>
          <div className="grid min-w-0 gap-4">
            <section className="grid gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className={header}>
                  <MessagesSquareIcon className="size-4 text-aimax" />
                  {gt`Repeated feedback`}
                </h3>
                {p.learning && !mode.paused && p.observations.length ? (
                  <Button
                    variant="ghost-muted"
                    size="xs"
                    onClick={() => {
                      if (confirm) check(store.clear());
                      setConfirm(!confirm);
                    }}
                  >
                    {confirm ? gt`Confirm clear` : gt`Clear examples`}
                  </Button>
                ) : null}
              </div>
              {batches.length ? (
                batches.map((batch) => (
                  <ReviewCard
                    key={JSON.stringify([
                      batch.topic,
                      batch.examples.map((e) => e.message),
                      batch.review?.status,
                    ])}
                    batch={batch}
                    learning={learning}
                    skills={skills}
                    write={write}
                    close={close}
                  />
                ))
              ) : (
                <div className="space-y-2 rounded-xl border border-dashed bg-muted/20 p-5 text-sm">
                  <p className="font-medium">
                    {mode.paused ? gt`Learning paused` : gt`Nothing to review yet`}
                  </p>
                  <p className="leading-relaxed text-muted-foreground">{gt`AIMAX waits for similar feedback in two different chats before suggesting a change. “Be brief today” stays temporary.`}</p>
                  {learning.permitted ? (
                    <p
                      className={hint}
                    >{gt`Pending examples · ${{ count: p.observations.length }}`}</p>
                  ) : null}
                </div>
              )}
              {p.dismissed.length ? (
                <div>
                  <Button
                    variant="ghost-muted"
                    size="xs"
                    onClick={() =>
                      check(store.update((project) => ({ ...project, dismissed: [] })))
                    }
                  >{gt`Reset dismissed suggestions`}</Button>
                </div>
              ) : null}
            </section>
            {preferences.length > 0 || p.personalize ? (
              <section className={box}>
                <h3 className={header}>{gt`Approved preferences`}</h3>
                <p
                  className={hint}
                >{gt`Your request, conversation and selected skills take priority. Project preferences come before general ones.`}</p>
                {preferences.map((p) => (
                  <PreferenceEditor key={JSON.stringify(p)} learning={learning} previous={p} />
                ))}
                {!preferences.length ? (
                  <p className="text-sm text-muted-foreground">{gt`No saved defaults.`}</p>
                ) : null}
              </section>
            ) : null}
            {p.learning ? (
              <details className="rounded-xl border p-4">
                <summary className="cursor-pointer text-sm font-medium">
                  <BrainIcon className="mx-1 inline size-4 text-aimax" />
                  {gt`Reviewer, schedule and daily limit`}
                </summary>
                <div className="mt-3 grid gap-3">
                  <ReviewSettings learning={learning} check={check} />
                </div>
              </details>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
