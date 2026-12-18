import { useState } from "react";
import { useGT } from "gt-react";
import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  PlusIcon,
  ShuffleIcon,
  TrophyIcon,
  XIcon,
} from "lucide-react";
import { cn, randomUUID } from "../../lib/utils";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { Input } from "../ui/input";
import { type Studio, useStudioStore } from "./studio";
import {
  DeleteRecord,
  LabSelect,
  ThreadLink,
  downloadLab,
  labField,
  labHint,
  labPanel,
} from "./LabsShared";
import {
  type Entry,
  type Trial,
  isTrials,
  runDuration,
  startReview,
  recordScore,
  reveal,
  scoreboard,
  trialPrompt,
} from "./labs.logic";

const answerLimit = 24_000;
const blankEntry = (modelId: string, label: string, variation = ""): Entry => ({
  id: randomUUID(),
  modelId,
  label,
  variation,
  thread: "",
  started: "",
  answer: "",
  score: 0,
  duration: "",
  runId: "",
});

function blankTrial(studio: Studio, source?: Trial): Trial {
  const models = studio.models;
  const entries =
    source?.entries.map((e) => blankEntry(e.modelId, e.label, e.variation)) ??
    [0, 1].map((n) => {
      const model = models[n] ?? models[0];
      return blankEntry(model?.id ?? "", model?.label ?? "");
    });
  return {
    id: randomUUID(),
    task: source?.task ?? "",
    date: "",
    rubric: source?.rubric ?? "",
    notes: "",
    phase: "setup",
    entries,
  };
}
const nameOf = (index: number) => String.fromCharCode(65 + index);
const emptyTrials: readonly Trial[] = [];

export function Playground({ studio }: { studio: Studio }) {
  return <TrialSession key={studio.key} studio={studio} />;
}
function TrialSession({ studio }: { studio: Studio }) {
  const gt = useGT();
  const [trials, save] = useStudioStore(studio.key, "playground", emptyTrials, isTrials);
  const [active, select] = useState<string | null>(
    () => trials.find((t) => t.phase !== "scored")?.id ?? null,
  );
  const [draft, editDraft] = useState(() => blankTrial(studio));
  const [busy, work] = useState("");
  const [error, setError] = useState("");
  const saved = trials.find((t) => t.id === active);
  const current = saved ?? draft;
  const totals = scoreboard(trials);
  const started = current.entries.some((entry) => !!entry.thread);
  const ready =
    Boolean(current.task.trim()) &&
    current.entries.every((entry) => entry.answer.trim() || entry.thread);
  const blind = current.phase === "blind";
  const phaseText = { setup: gt`Prepare`, blind: gt`Rate`, scored: gt`Results` };
  function update(change: (trial: Trial) => Trial) {
    const id = current.id;
    if (!saved) {
      editDraft(change);
      return;
    }
    save((all) => all.map((t) => (t.id === id ? change(t) : t)));
  }
  function patch(entry: Entry, part: Partial<Entry>) {
    update((t) => ({
      ...t,
      entries: t.entries.map((e) => (e.id === entry.id ? { ...e, ...part } : e)),
    }));
  }
  function saveDraft() {
    if (!current.task.trim()) return;
    const t = { ...current, date: new Date().toISOString() };
    if (!save((all) => [t, ...all])) return;
    select(t.id);
    editDraft(blankTrial(studio));
  }
  function go(id: string | null) {
    select(id);
    setError("");
  }
  async function run(entry: Entry) {
    if (
      !saved ||
      busy ||
      !entry.modelId ||
      entry.thread ||
      !studio.canLaunch ||
      !current.task.trim()
    )
      return;
    work(entry.id);
    setError("");
    try {
      const startedAt = new Date().toISOString();
      const thread = await studio.launch({
        title: gt`Trial` + " · " + current.task.trim().slice(0, 65),
        prompt: trialPrompt(current.task, entry.variation),
        modelId: entry.modelId,
      });
      patch(entry, {
        thread,
        started: startedAt,
        label: studio.models.find((m) => m.id === entry.modelId)?.label ?? entry.label,
      });
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : gt`Couldn’t start this run. Check the project and provider.`,
      );
    } finally {
      work("");
    }
  }
  async function review() {
    if (!saved || busy || !ready) return;
    work("review");
    setError("");
    try {
      const answers = await Promise.all(
        current.entries.map(async (e) => {
          if (!e.thread) return e;
          const status = studio.status(e.thread);
          if (status !== "complete")
            throw new Error(gt`Wait for each run to finish or replace failed runs before scoring.`);
          const { text: answer, runId } = await studio.readRun(
            e.thread,
            trialPrompt(current.task, e.variation),
          );
          if (!answer.trim())
            throw new Error(gt`No response found. Check each linked chat before scoring.`);
          if (answer.length > answerLimit)
            throw new Error(
              gt`An answer exceeds the 24,000 character limit. Paste an excerpt into a new trial instead.`,
            );
          const latest = studio.threads.find((t) => t.id === e.thread)?.latestRun;
          const run = latest?.runId === runId ? latest : null;
          return { ...e, answer, duration: runDuration(run), runId: runId ?? "" };
        }),
      );
      const next = startReview(
        { ...current, entries: answers },
        () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32,
      );
      update(() => next);
    } catch (e) {
      setError(e instanceof Error ? e.message : gt`Couldn’t collect the answers.`);
    } finally {
      work("");
    }
  }
  return (
    <div className="@container space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{gt`AI Playground`}</h2>
          <p
            className={labHint}
          >{gt`Compare up to five responses. Rate them before revealing the models.`}</p>
        </div>
        {saved ? (
          <Button variant="outline" size="sm" disabled={!!busy} onClick={() => go(null)}>
            <PlusIcon />
            {gt`New trial`}
          </Button>
        ) : null}
      </div>
      {trials.length ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="min-w-0 max-w-lg flex-1">
            <LabSelect
              value={saved?.id ?? ""}
              label={gt`Saved trials`}
              placeholder={gt`Open a saved trial`}
              disabled={!!busy}
              items={trials.map((t) => ({
                id: t.id,
                label:
                  phaseText[t.phase] +
                  " · " +
                  t.task.trim().slice(0, 65) +
                  " · " +
                  new Date(t.date).toLocaleString(),
              }))}
              choose={(id) => go(id)}
            />
          </div>
          {saved ? (
            <DeleteRecord
              name={current.task}
              disabled={!!busy}
              onDelete={() => {
                if (save((all) => all.filter((t) => t.id !== current.id))) go(null);
              }}
            />
          ) : null}
        </div>
      ) : null}
      <section className={labPanel} key={current.id}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-semibold">{saved ? phaseText[current.phase] : gt`New trial`}</h3>
          {saved && current.phase === "scored" ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="xs"
                onClick={() => downloadLab("playground.json", JSON.stringify(current, null, 2))}
              >
                <DownloadIcon />
                {gt`Export results`}
              </Button>
              <Button
                variant="outline"
                size="xs"
                disabled={!!draft.task || draft.entries.some((e) => e.answer || e.variation)}
                onClick={() => {
                  editDraft(blankTrial(studio, current));
                  go(null);
                }}
              >
                <CopyIcon />
                {gt`Repeat trial`}
              </Button>
            </div>
          ) : null}
        </div>
        {(started || current.phase !== "setup") && saved ? (
          <div className="space-y-2">
            <p dir="auto" className="max-h-40 overflow-auto whitespace-pre-wrap wrap-anywhere">
              {current.task}
            </p>
            {current.rubric ? (
              <p className="rounded-lg bg-muted/60 p-3 text-sm whitespace-pre-wrap wrap-anywhere">
                {current.rubric}
              </p>
            ) : null}
          </div>
        ) : (
          <>
            <label className={labField}>
              {gt`Shared task`}
              <Textarea
                rows={3}
                maxLength={8000}
                value={current.task}
                disabled={!!busy}
                placeholder={gt`Use the same input for every model or prompt variant.`}
                onChange={(e) => {
                  const task = e.target.value;
                  update((t) => ({ ...t, task }));
                }}
              />
            </label>
            <label className={labField}>
              {gt`What makes an excellent answer?`}
              <Input
                maxLength={400}
                value={current.rubric}
                disabled={!!busy}
                placeholder={gt`Optional scoring criteria`}
                onChange={(e) => {
                  const rubric = e.target.value;
                  update((t) => ({ ...t, rubric }));
                }}
              />
            </label>
          </>
        )}
        {current.phase === "setup" ? (
          <>
            <p className={labHint}>
              {!studio.canLaunch
                ? gt`Connect an available provider with chat access or choose Paste an answer to compare offline.`
                : saved
                  ? gt`Each Run sends the shared task plus that entry’s instructions to a separate chat in this project. Use read-only tasks to avoid conflicting edits. Provider usage applies.`
                  : gt`Save the setup before running agents. You can also paste responses for an offline comparison.`}
            </p>
            <div className="grid gap-3 @2xl:grid-cols-2">
              {current.entries.map((entry, index) => {
                const model = studio.models.find((m) => m.id === entry.modelId);
                const status = entry.thread ? studio.status(entry.thread) : null;
                const remove = () =>
                  update((t) => ({ ...t, entries: t.entries.filter((e) => e.id !== entry.id) }));
                return (
                  <div
                    key={entry.id}
                    className="min-w-0 space-y-3 rounded-lg border bg-background p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold">
                        {gt`Entry`} {nameOf(index)}
                      </span>
                      {current.entries.length > 2 && !entry.thread ? (
                        <Button
                          size="icon-xs"
                          variant="ghost-muted"
                          disabled={!!busy}
                          aria-label={gt`Remove entry` + " " + nameOf(index)}
                          onClick={remove}
                        >
                          <XIcon />
                        </Button>
                      ) : null}
                    </div>
                    {entry.thread ? (
                      <div className="space-y-2">
                        <p className="font-medium wrap-anywhere">{entry.label}</p>
                        {entry.variation ? (
                          <p className="max-h-32 overflow-y-auto wrap-anywhere">
                            {entry.variation}
                          </p>
                        ) : null}
                        <ThreadLink studio={studio} id={entry.thread} />
                        {status === "failed" ||
                        status === "stopped" ||
                        status === "unknown" ||
                        (status === "complete" && !!error) ? (
                          <Button
                            size="xs"
                            variant="outline"
                            disabled={!!busy}
                            onClick={() => patch(entry, { thread: "", started: "" })}
                          >{gt`Unlink run`}</Button>
                        ) : null}
                      </div>
                    ) : (
                      <>
                        <LabSelect
                          label={gt`Model` + " " + nameOf(index)}
                          value={entry.modelId}
                          disabled={!!busy}
                          items={[...studio.models, { id: "offline", label: gt`Paste an answer` }]}
                          placeholder={gt`Select a model or paste an answer`}
                          choose={(modelId) =>
                            patch(entry, {
                              modelId,
                              label: studio.models.find((m) => m.id === modelId)?.label ?? "",
                              answer: "",
                            })
                          }
                        />
                        <label className={labField}>
                          {gt`Extra instructions`}
                          <Textarea
                            rows={2}
                            maxLength={4000}
                            value={entry.variation}
                            disabled={!!busy}
                            placeholder={gt`Optional prompt variant`}
                            onChange={(e) => patch(entry, { variation: e.target.value })}
                          />
                        </label>
                        {entry.modelId === "offline" ? (
                          <>
                            <Input
                              maxLength={100}
                              aria-label={gt`Source name` + " " + nameOf(index)}
                              value={entry.label}
                              disabled={!!busy}
                              placeholder={gt`Source name (optional)`}
                              onChange={(e) => patch(entry, { label: e.target.value })}
                            />
                            <Textarea
                              rows={3}
                              maxLength={answerLimit}
                              aria-label={gt`Answer` + " " + nameOf(index)}
                              placeholder={gt`Paste the response`}
                              value={entry.answer}
                              disabled={!!busy}
                              onChange={(e) => patch(entry, { answer: e.target.value })}
                            />
                          </>
                        ) : saved ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!studio.canLaunch || !current.task.trim() || !model || !!busy}
                            onClick={() => void run(entry)}
                          >
                            {busy === entry.id ? gt`Starting…` : gt`Run` + " " + nameOf(index)}
                          </Button>
                        ) : null}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              {current.entries.length < 5 ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!!busy}
                  onClick={() => {
                    const m = studio.models[current.entries.length] ?? studio.models[0];
                    const item = blankEntry(m?.id ?? "", m?.label ?? "");
                    update((t) => ({ ...t, entries: [...t.entries, item] }));
                  }}
                >
                  <PlusIcon />
                  {gt`Add entry`}
                </Button>
              ) : (
                <span />
              )}
              {saved ? (
                <Button size="sm" disabled={!ready || !!busy} onClick={() => void review()}>
                  <ShuffleIcon />
                  {busy === "review" ? gt`Collecting answers…` : gt`Start blind review`}
                </Button>
              ) : (
                <Button
                  size="sm"
                  disabled={!current.task.trim()}
                  onClick={saveDraft}
                >{gt`Save trial`}</Button>
              )}
            </div>
          </>
        ) : (
          <>
            <p className={labHint}>
              {blind
                ? gt`Answers are shuffled. Rate each from 1 (poor) to 5 (excellent). A response may identify its source.`
                : gt`Scores were locked before revealing the sources. Ties share the highest rank.`}
            </p>
            <div className="grid gap-3 @2xl:grid-cols-2">
              {current.entries.map((entry, index) => {
                const top = !blind && current.entries.every((e) => e.score <= entry.score);
                return (
                  <div
                    key={entry.id}
                    className={cn(
                      "min-w-0 space-y-3 rounded-lg border p-3",
                      top && "border-success/40 bg-success/5",
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-2 font-medium">
                      {top ? <TrophyIcon className="size-4 text-success" /> : null}
                      <span>
                        {gt`Answer`} {nameOf(index)}
                      </span>
                      {!blind ? (
                        <span className="ms-auto text-xs tabular-nums">{entry.score} / 5</span>
                      ) : null}
                    </div>
                    {blind ? null : (
                      <div className="space-y-1">
                        <p className="font-medium wrap-anywhere">
                          {entry.label || gt`Manual answer`}
                        </p>
                        {entry.variation ? (
                          <p className="text-xs wrap-anywhere text-muted-foreground">
                            {entry.variation}
                          </p>
                        ) : null}
                        {entry.duration ? (
                          <p className={labHint}>
                            {gt`Run duration`} · {entry.duration}
                          </p>
                        ) : null}
                        {entry.thread ? <ThreadLink studio={studio} id={entry.thread} /> : null}
                      </div>
                    )}
                    <div
                      tabIndex={0}
                      dir="auto"
                      className="max-h-[45vh] overflow-auto overscroll-contain text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere"
                    >
                      {entry.answer}
                    </div>
                    {blind ? (
                      <div
                        className="flex flex-wrap gap-1"
                        role="group"
                        aria-label={gt`Rate answer` + " " + nameOf(index)}
                      >
                        {[1, 2, 3, 4, 5].map((score) => (
                          <Button
                            key={score}
                            size="icon-sm"
                            variant={entry.score === score ? "default" : "outline"}
                            aria-pressed={entry.score === score}
                            onClick={() => update((t) => recordScore(t, entry.id, score))}
                          >
                            {score}
                          </Button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <label className={labField}>
              {gt`Evaluation notes`}
              <Textarea
                maxLength={3000}
                rows={2}
                value={current.notes}
                onChange={(e) => {
                  const notes = e.target.value;
                  update((t) => ({ ...t, notes }));
                }}
              />
            </label>
            {blind ? (
              <Button
                size="sm"
                disabled={current.entries.some((e) => !e.score)}
                onClick={() => update(reveal)}
              >
                <CheckIcon />
                {gt`Lock scores and reveal`}
              </Button>
            ) : null}
          </>
        )}
        {error ? (
          <p role="alert" className="text-sm wrap-anywhere text-destructive-foreground">
            {error}
          </p>
        ) : null}
      </section>
      {totals.length && !blind ? (
        <section className={labPanel}>
          <h3 className="font-semibold">{gt`Model scores`}</h3>
          <p
            className={labHint}
          >{gt`Rated agent runs in this project. Different prompts can affect scores. Highest includes ties.`}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="p-2">{gt`Model`}</th>
                  <th className="p-2">{gt`Runs`}</th>
                  <th className="p-2">{gt`Highest`}</th>
                  <th className="p-2">{gt`Mean`}</th>
                </tr>
              </thead>
              <tbody>
                {totals.map((row) => (
                  <tr key={row.modelId} className="border-t">
                    <td className="p-2 wrap-anywhere">{row.label}</td>
                    <td className="p-2">{row.count}</td>
                    <td className="p-2">{row.best}</td>
                    <td className="p-2">{row.average.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
      <p
        className={labHint}
      >{gt`Saved on this device for this project. Export results before clearing local storage.`}</p>
    </div>
  );
}
