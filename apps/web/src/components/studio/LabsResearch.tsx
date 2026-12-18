import { useState } from "react";
import { useGT } from "gt-react";
import { CopyIcon, DownloadIcon, PencilIcon, PlusIcon } from "lucide-react";
import { cn, randomUUID } from "../../lib/utils";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { Checkbox } from "../ui/checkbox";
import { Modal } from "../dashboard/parts";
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
  type Experiment,
  isExperiments,
  parseMetrics,
  compareMetrics,
  makeTexTable,
  runDuration,
} from "./labs.logic";

const empty: readonly Experiment[] = [];
const noRun = {
  thread: "",
  agent: "",
  started: "",
  summary: "",
  duration: "",
  runId: "",
  workspace: "",
};

function newExperiment(studio: Studio, copy?: Experiment): Experiment {
  return {
    ...noRun,
    id: randomUUID(),
    created: "",
    name: "",
    data: copy?.data ?? "",
    preprocessing: copy?.preprocessing ?? "",
    model: copy?.model ?? "",
    parameters: copy?.parameters ?? "",
    seed: copy?.seed ?? "",
    revision: copy?.revision ?? studio.revision ?? "",
    command: copy?.command ?? "",
    metrics: [],
    notes: "",
    prompt: copy?.prompt ?? "",
  };
}

function ExperimentEditor({
  studio,
  record,
  close,
  submit,
}: {
  studio: Studio;
  record: Experiment;
  close: () => void;
  submit: (value: Experiment) => void;
}) {
  const gt = useGT();
  const [values, set] = useState(record);
  const [raw, metricsText] = useState(
    record.metrics.map((m) => m.name + " = " + m.value).join("\n"),
  );
  const [discard, confirm] = useState(false);
  const metrics = parseMetrics(raw);
  const complete = Boolean(values.name.trim()) && metrics !== null;
  const cancel = () => {
    if (values !== record || raw !== record.metrics.map((m) => m.name + " = " + m.value).join("\n"))
      confirm(true);
    else close();
  };
  const inputs = [
    ["name", gt`Experiment name`, gt`Baseline, seed 42`],
    ["data", gt`Dataset, version and split`, gt`Corpus v2 · held-out test`],
    ["model", gt`Model and checkpoint`, gt`Model ID or weights path`],
    ["seed", gt`Random seed`, "42"],
    ["preprocessing", gt`Preprocessing`, gt`Filters, tokenizer and normalization`],
    ["parameters", gt`Hyperparameters`, gt`Batch size, epochs and learning rate`],
  ] as const;
  if (discard)
    return (
      <Modal
        title={gt`Discard changes?`}
        description={values.name || gt`New experiment`}
        close={() => confirm(false)}
        footer={
          <>
            <Button variant="outline" onClick={() => confirm(false)}>{gt`Keep editing`}</Button>
            <Button variant="destructive" onClick={close}>{gt`Discard`}</Button>
          </>
        }
      >
        {gt`Your changes haven’t been saved.`}
      </Modal>
    );
  return (
    <Modal
      title={record.created ? gt`Edit experiment` : gt`New experiment`}
      description={gt`Save a reproducible record. You can link a chat or start an agent after saving.`}
      close={cancel}
      footer={
        <>
          <Button variant="outline" onClick={cancel}>{gt`Cancel`}</Button>
          <Button
            disabled={!complete}
            onClick={() => {
              if (complete && metrics)
                submit({
                  ...values,
                  metrics,
                  name: values.name.trim(),
                  created: values.created || new Date().toISOString(),
                });
            }}
          >{gt`Save experiment`}</Button>
        </>
      }
    >
      <div className="@container">
        <div className="grid gap-4 @sm:grid-cols-2">
          {inputs.map(([key, label, placeholder]) => (
            <label key={key} className={labField}>
              {label}
              <Input
                value={values[key]}
                placeholder={placeholder}
                maxLength={key === "name" ? 100 : 640}
                onChange={(e) => set({ ...values, [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <label className={labField}>
          {gt`Git revision`}
          <Input
            value={values.revision}
            maxLength={160}
            placeholder={gt`Commit SHA`}
            onChange={(e) => set({ ...values, revision: e.target.value })}
          />
        </label>
        {studio.revision ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="xs"
              variant="outline"
              onClick={() => set({ ...values, revision: studio.revision ?? "" })}
            >
              {gt`Use current commit`} · {studio.revision.slice(0, 8)}
            </Button>
            {studio.dirty ? (
              <span className={labHint}>{gt`Working tree changes are outside this commit.`}</span>
            ) : null}
          </div>
        ) : null}
      </div>
      <label className={labField}>
        {gt`Reproduction command`}
        <Textarea
          rows={2}
          maxLength={2000}
          value={values.command}
          placeholder={gt`Recorded as text only`}
          onChange={(e) => set({ ...values, command: e.target.value })}
        />
      </label>
      <label className={labField}>
        {gt`Metrics`}
        <Textarea
          rows={3}
          value={raw}
          maxLength={4000}
          aria-label={gt`Metrics`}
          aria-invalid={!metrics}
          placeholder={gt`macro_f1 = 0.851\nloss = 0.241`}
          onChange={(e) => metricsText(e.target.value)}
        />
        {!metrics ? (
          <span
            role="alert"
            className="text-destructive-foreground"
          >{gt`Enter one name = number per line. Use up to 30 distinct metric names.`}</span>
        ) : (
          <span
            className={labHint}
          >{gt`Use consistent names and units for comparison. You can add results later.`}</span>
        )}
      </label>
      <label className={labField}>
        {gt`Observations and artifact paths`}
        <Textarea
          rows={3}
          maxLength={6000}
          value={values.notes}
          onChange={(e) => set({ ...values, notes: e.target.value })}
        />
      </label>
    </Modal>
  );
}

function Comparison({ rows, clear }: { rows: readonly Experiment[]; clear: () => void }) {
  const gt = useGT();
  const data = compareMetrics(rows);
  const [show, showDelta] = useState(false);
  return (
    <section className={labPanel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{gt`Compare experiments`}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="xs"
            variant="outline"
            onClick={() => downloadLab("experiments.json", JSON.stringify(rows, null, 2))}
          >
            <DownloadIcon />
            {gt`JSON`}
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={!data.length}
            onClick={() => downloadLab("metrics.tex", makeTexTable(rows))}
          >
            <DownloadIcon />
            {gt`LaTeX table`}
          </Button>
          <Button size="xs" variant="ghost-muted" onClick={clear}>{gt`Clear selection`}</Button>
        </div>
      </div>
      {data.length ? (
        <div className="space-y-2">
          {rows.length > 1 ? (
            <label className="flex items-center gap-2 text-xs">
              <Checkbox checked={show} onCheckedChange={showDelta} />
              {gt`Show differences from the first selected experiment`}
            </label>
          ) : null}
          <div className="overflow-x-auto">
            <table className="w-full table-auto text-right text-xs tabular-nums">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th scope="col" className="min-w-28 p-2 text-left">{gt`Metric`}</th>
                  {rows.map((row) => (
                    <th scope="col" key={row.id} className="min-w-28 p-2 wrap-anywhere">
                      {row.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.map(({ name, values }) => (
                  <tr key={name} className="border-b last:border-none">
                    <th scope="row" className="p-2 text-left font-medium wrap-anywhere">
                      {name}
                    </th>
                    {rows.map((row, i) => {
                      const v = values[i];
                      const delta =
                        show && i > 0 && v !== undefined && values[0] !== undefined
                          ? v - values[0]
                          : undefined;
                      return (
                        <td key={row.id} className="p-2">
                          {v ?? "–"}
                          {delta !== undefined && Number.isFinite(delta) ? (
                            <span className="ms-1.5 text-muted-foreground">
                              ({delta > 0 ? "+" : ""}
                              {Number(delta.toPrecision(5))})
                            </span>
                          ) : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={labHint}>{gt`Missing metrics use a dash. LaTeX exports the raw scores.`}</p>
        </div>
      ) : (
        <p className={labHint}>{gt`Add metrics to see them here.`}</p>
      )}
    </section>
  );
}

function ExperimentRun({
  record,
  studio,
  patch,
  busy,
  setBusy,
}: {
  record: Experiment;
  studio: Studio;
  patch: (part: Partial<Experiment>) => boolean;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const gt = useGT();
  const [selectedId, choose] = useState("");
  const model = selectedId || studio.models[0]?.id || "";
  const [prompt, type] = useState(record.prompt);
  const [existing, link] = useState("");
  const [error, problem] = useState("");
  const [mode, switchTo] = useState<"run" | "link">("run");
  const suggestions = record.summary
    .split(/\r?\n/u)
    .filter((line) => parseMetrics(line)?.length === 1)
    .join("\n");
  const [unlink, ask] = useState(false);
  const selected = studio.models.find((m) => m.id === model);
  const linked = studio.threads.find((t) => t.id === record.thread);
  const ready = studio.canLaunch && !!selected && !!prompt.trim();
  async function launch() {
    if (!ready || busy || !selected || record.thread) return;
    setBusy(true);
    problem("");
    try {
      const started = new Date().toISOString();
      const thread = await studio.launch({ title: record.name, prompt, modelId: model });
      patch({
        thread,
        started,
        agent: selected.label,
        prompt,
        workspace: [studio.branch, studio.revision, studio.dirty ? gt`Uncommitted changes` : ""]
          .filter(Boolean)
          .join(" · "),
      });
    } catch (e) {
      problem(e instanceof Error ? e.message : gt`Couldn’t start the agent.`);
    } finally {
      setBusy(false);
    }
  }
  async function collect() {
    if (busy || !record.thread || studio.status(record.thread) !== "complete") return;
    setBusy(true);
    problem("");
    try {
      const { text: summary, runId } = await studio.readRun(
        record.thread,
        record.prompt || undefined,
      );
      if (summary.length > 24000) {
        problem(
          gt`This reply exceeds 24,000 characters. Copy the relevant metrics from the chat into the experiment.`,
        );
        return;
      }
      const run = linked?.latestRun?.runId === runId ? linked.latestRun : null;
      patch({ summary, duration: runDuration(run), runId: runId ?? "" });
    } catch (e) {
      problem(e instanceof Error ? e.message : gt`Couldn’t retrieve the reply.`);
    } finally {
      setBusy(false);
    }
  }
  const proposed = parseMetrics(suggestions);
  return (
    <div className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-medium">{gt`Agent run`}</h4>
        {record.thread ? (
          <ThreadLink studio={studio} id={record.thread} />
        ) : (
          <div className="flex items-center gap-1">
            <Button
              size="xs"
              variant={mode === "run" ? "secondary" : "ghost-muted"}
              aria-pressed={mode === "run"}
              disabled={busy}
              onClick={() => switchTo("run")}
            >{gt`New run`}</Button>
            <Button
              size="xs"
              variant={mode === "link" ? "secondary" : "ghost-muted"}
              aria-pressed={mode === "link"}
              disabled={busy}
              onClick={() => switchTo("link")}
            >{gt`Link chat`}</Button>
          </div>
        )}
      </div>
      {record.thread ? (
        <div className="space-y-3">
          <p className="text-xs wrap-anywhere">
            {[
              record.agent,
              record.started ? new Date(record.started).toLocaleString() : "",
              record.duration,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {record.workspace ? (
            <p className={cn(labHint, "wrap-anywhere")}>{record.workspace}</p>
          ) : null}
          {record.prompt ? (
            <details>
              <summary className="cursor-pointer text-xs">{gt`Sent prompt`}</summary>
              <p className="mt-2 whitespace-pre-wrap wrap-anywhere">{record.prompt}</p>
            </details>
          ) : null}
          {record.summary ? (
            <div className="max-h-56 overflow-auto rounded-lg bg-muted/50 p-3 text-sm whitespace-pre-wrap wrap-anywhere">
              {record.summary}
            </div>
          ) : null}
          {suggestions && !record.metrics.length && proposed?.length ? (
            <div className="space-y-2">
              <pre className="overflow-x-auto text-xs">{suggestions}</pre>
              <Button
                size="xs"
                variant="outline"
                onClick={() => patch({ metrics: proposed })}
              >{gt`Add these metrics`}</Button>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {!record.summary ? (
              <Button
                variant="outline"
                size="sm"
                disabled={busy || studio.status(record.thread) !== "complete"}
                onClick={() => void collect()}
              >
                {record.prompt ? gt`Capture initial reply` : gt`Capture latest reply`}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost-muted"
              disabled={busy}
              onClick={() => ask(true)}
            >{gt`Unlink`}</Button>
          </div>
          {unlink ? (
            <Modal
              title={gt`Unlink this chat?`}
              close={() => ask(false)}
              description={record.name}
              footer={
                <>
                  <Button variant="outline" onClick={() => ask(false)}>{gt`Cancel`}</Button>
                  <Button
                    variant="destructive"
                    onClick={() => {
                      if (patch({ ...noRun, prompt: "" })) {
                        ask(false);

                        type("");
                      }
                    }}
                  >{gt`Unlink`}</Button>
                </>
              }
            >
              {gt`This removes the saved agent details, prompt and reply. Metrics, the original chat and running agents are unaffected.`}
            </Modal>
          ) : null}
        </div>
      ) : mode === "link" ? (
        <>
          <LabSelect
            label={gt`Existing chat`}
            value={existing}
            choose={link}
            placeholder={studio.threads.length ? gt`Choose a project chat` : gt`No project chats`}
            items={studio.threads.map((t) => ({ id: t.id, label: t.title }))}
          />
          <Button
            size="sm"
            disabled={!existing || busy}
            onClick={() => {
              const t = studio.threads.find((row) => row.id === existing);
              if (t)
                patch({
                  thread: t.id,
                  prompt: "",
                  agent: t.title,
                  started: t.latestRun?.startedAt ?? "",
                });
            }}
          >{gt`Link chat`}</Button>
        </>
      ) : (
        <>
          <LabSelect
            label={gt`Agent model`}
            value={model}
            items={studio.models}
            choose={choose}
            disabled={busy}
            placeholder={gt`Select a model`}
          />
          <label className={labField}>
            {gt`Agent instructions`}
            <Textarea
              rows={3}
              value={prompt}
              maxLength={8000}
              disabled={busy}
              onChange={(e) => type(e.target.value)}
              placeholder={gt`For automatic metric detection, request one name = number per line.`}
            />
          </label>
          <p className={labHint}>
            {studio.canLaunch
              ? gt`Only these instructions are sent to a new project chat. Provider usage applies.`
              : gt`Connect an available provider with chat access to run an agent. Manual records work offline.`}
          </p>
          <Button size="sm" disabled={busy || !ready} onClick={() => void launch()}>
            {busy ? gt`Starting…` : gt`Start agent`}
          </Button>
        </>
      )}
      {error ? (
        <p role="alert" className="text-sm wrap-anywhere text-destructive-foreground">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function ResearchLab({ studio }: { studio: Studio }) {
  return <ResearchSession key={studio.key} studio={studio} />;
}
function ResearchSession({ studio }: { studio: Studio }) {
  const gt = useGT();
  const [records, save] = useStudioStore(studio.key, "research", empty, isExperiments);
  const [editing, edit] = useState<Experiment | null>(null);
  const [focus, open] = useState("");
  const [busy, setBusy] = useState(false);
  const [selection, change] = useState<string[]>([]);
  const [filter, search] = useState("");
  const current = records.find((row) => row.id === focus) ?? records[0];
  const rows = selection.flatMap((id) => records.filter((row) => row.id === id));
  const matches = records.filter((row) =>
    [row.name, row.model, row.data, row.seed, row.revision]
      .join(" ")
      .toLowerCase()
      .includes(filter.toLowerCase().trim()),
  );
  const submit = (value: Experiment) => {
    const fresh = !editing?.created;
    if (
      save((all) =>
        fresh ? [value, ...all] : all.map((row) => (row.id === value.id ? value : row)),
      )
    ) {
      open(value.id);
      edit(null);
      search("");
    }
  };
  return (
    <div className="@container space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{gt`Research Lab`}</h2>
          <p
            className={labHint}
          >{gt`Track experiment settings, link agent runs and compare metrics.`}</p>
        </div>
        <Button size="sm" disabled={busy} onClick={() => edit(newExperiment(studio))}>
          <PlusIcon />
          {gt`New experiment`}
        </Button>
      </div>
      {editing ? (
        <ExperimentEditor
          studio={studio}
          record={editing}
          close={() => edit(null)}
          submit={submit}
        />
      ) : null}
      {rows.length ? <Comparison rows={rows} clear={() => change([])} /> : null}
      {current ? (
        <div className="grid items-start gap-4 @2xl:grid-cols-[minmax(14rem,0.8fr)_minmax(0,1.5fr)]">
          <section className={labPanel}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">
                {gt`Experiments`} · {records.length}
              </h3>
              <Button
                variant="outline"
                size="xs"
                onClick={() => downloadLab("research-lab.json", JSON.stringify(records, null, 2))}
              >
                <DownloadIcon />
                {gt`Export all`}
              </Button>
            </div>
            <Input
              value={filter}
              placeholder={gt`Search experiments`}
              aria-label={gt`Search experiments`}
              onChange={(e) => search(e.target.value)}
            />
            <p
              className={labHint}
            >{gt`Check up to six rows to compare. The first selection is your baseline.`}</p>
            <div className="max-h-96 space-y-1 overflow-y-auto">
              {matches.map((row) => (
                <div
                  key={row.id}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-2",
                    row.id === current.id ? "bg-accent" : "hover:bg-muted/60",
                  )}
                >
                  <Checkbox
                    checked={selection.includes(row.id)}
                    aria-label={gt`Compare` + " " + row.name}
                    disabled={rows.length >= 6 && !selection.includes(row.id)}
                    onCheckedChange={(checked) =>
                      change((ids) =>
                        checked ? [...ids, row.id] : ids.filter((id) => id !== row.id),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="min-w-0 flex-1 cursor-pointer py-2 text-left -outline-offset-2"
                    aria-pressed={row.id === current.id}
                    disabled={busy}
                    onClick={() => open(row.id)}
                  >
                    <span className="block truncate font-medium">{row.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {new Date(row.created).toLocaleDateString()} {row.model}
                    </span>
                  </button>
                </div>
              ))}
              {!matches.length ? (
                <p className={labHint}>{gt`No experiments match this search.`}</p>
              ) : null}
            </div>
          </section>
          <section className={labPanel}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="min-w-0 font-semibold wrap-anywhere">{current.name}</h3>
              <div className="flex flex-wrap gap-1">
                <Button size="xs" variant="outline" disabled={busy} onClick={() => edit(current)}>
                  <PencilIcon />
                  {gt`Edit`}
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={busy}
                  onClick={() => edit(newExperiment(studio, current))}
                >
                  <CopyIcon />
                  {gt`Repeat`}
                </Button>
                <DeleteRecord
                  name={current.name}
                  disabled={busy}
                  onDelete={() => {
                    if (save((all) => all.filter((row) => row.id !== current.id)))
                      change((ids) => ids.filter((id) => id !== current.id));
                  }}
                />
              </div>
            </div>
            {current.metrics.length ? (
              <div className="flex flex-wrap gap-2">
                {current.metrics.map((m) => (
                  <div key={m.name} className="min-w-0 rounded-lg border px-3 py-2">
                    <p className="text-xs wrap-anywhere text-muted-foreground">{m.name}</p>
                    <p className="mt-1 text-base font-semibold tabular-nums">{m.value}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p
                className={labHint}
              >{gt`No metrics recorded yet. Edit this record or capture a completed agent reply.`}</p>
            )}
            <dl className="space-y-2 text-xs">
              {[
                [gt`Recorded`, new Date(current.created).toLocaleString()],
                [gt`Dataset`, current.data],
                [gt`Preprocessing`, current.preprocessing],
                [gt`Model`, current.model],
                [gt`Hyperparameters`, current.parameters],
                [gt`Seed`, current.seed],
                [gt`Revision`, current.revision],
                [gt`Command`, current.command],
                [gt`Observations`, current.notes],
              ].map(([label, value]) =>
                value ? (
                  <div key={label} className="grid gap-1 @lg:grid-cols-[7.5rem_minmax(0,1fr)]">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="whitespace-pre-wrap wrap-anywhere">{value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
            <ExperimentRun
              key={current.id}
              studio={studio}
              record={current}
              busy={busy}
              setBusy={setBusy}
              patch={(part) =>
                save((all) => all.map((row) => (row.id === current.id ? { ...row, ...part } : row)))
              }
            />
          </section>
        </div>
      ) : (
        <section className={labPanel}>
          <h3 className="font-medium">{gt`Start with a baseline`}</h3>
          <p
            className={labHint}
          >{gt`Record your dataset, model, command and seed. Repeat the configuration for a second run, then compare scores and export the table for your paper.`}</p>
        </section>
      )}
      <p
        className={labHint}
      >{gt`Records stay on this device for this project. JSON exports include prompts and captured replies. Avoid secrets and export before clearing local storage.`}</p>
    </div>
  );
}
