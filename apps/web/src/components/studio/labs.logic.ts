import * as Schema from "effect/Schema";

const s = Schema.String;
const MetricSchema = Schema.Struct({ name: s, value: Schema.Finite });
export type Metric = typeof MetricSchema.Type;

export function parseMetrics(text: string): Metric[] | null {
  const metrics: Metric[] = [];
  for (const line of text.trim().split(/\r?\n/u)) {
    if (!line.trim()) continue;
    const match = /^([^=\n]{1,80})=\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/iu.exec(
      line.trim(),
    );
    const name = match?.[1]?.trim();
    const value = Number(match?.[2]);
    if (
      !name ||
      /[\p{Cc}]/u.test(name) ||
      !Number.isFinite(value) ||
      metrics.length >= 30 ||
      metrics.some((m) => m.name === name)
    )
      return null;
    metrics.push({ name, value });
  }
  return metrics;
}

const ExperimentSchema = Schema.Struct({
  id: s,
  created: s,
  name: s,
  data: s,
  preprocessing: s,
  model: s,
  parameters: s,
  seed: s,
  revision: s,
  command: s,
  notes: s,
  metrics: Schema.Array(MetricSchema),
  thread: s,
  agent: s,
  prompt: s,
  started: s,
  summary: s,
  duration: s,
  runId: s,
  workspace: s,
});
export type Experiment = typeof ExperimentSchema.Type;
export const isExperiments = Schema.is(Schema.Array(ExperimentSchema));

export function compareMetrics(rows: readonly Experiment[]) {
  return Array.from(new Set(rows.flatMap((row) => row.metrics.map((m) => m.name))), (name) => ({
    name,
    values: rows.map((row) => row.metrics.find((m) => m.name === name)?.value),
  }));
}

const texEscapes: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "{": "\\{",
  "}": "\\}",
  "%": "\\%",
  $: "\\$",
  "&": "\\&",
  "#": "\\#",
  _: "\\_",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
};
export function escapeTex(text: string) {
  return text
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ")
    .replace(/[\\{}%$&#_~^]/gu, (s) => texEscapes[s]!);
}

export function makeTexTable(rows: readonly Experiment[]) {
  const line = (cells: string[]) => cells.join(" & ") + " \\\\";
  return (
    [
      "\\begin{tabular}{l" + "r".repeat(rows.length) + "}",
      "\\hline",
      line(["Metric", ...rows.map((row) => escapeTex(row.name))]),
      "\\hline",
      ...compareMetrics(rows).map(({ name, values }) =>
        line([
          escapeTex(name),
          ...values.map((v) =>
            v === undefined
              ? "--"
              : "$" +
                String(v).replace("e", "\\times 10^{") +
                (String(v).includes("e") ? "}" : "") +
                "$",
          ),
        ]),
      ),
      "\\hline",
      "\\end{tabular}",
    ].join("\n") + "\n"
  );
}

const EntrySchema = Schema.Struct({
  id: s,
  modelId: s,
  label: s,
  variation: s,
  thread: s,
  started: s,
  answer: s,
  score: Schema.Int,
  duration: s,
  runId: s,
});
export type Entry = typeof EntrySchema.Type;
const TrialSchema = Schema.Struct({
  id: s,
  date: s,
  task: s,
  rubric: s,
  entries: Schema.Array(EntrySchema).check(Schema.isMinLength(2), Schema.isMaxLength(5)),
  phase: Schema.Literals(["setup", "blind", "scored"]),
  notes: s,
});
export type Trial = typeof TrialSchema.Type;
export const isTrials = Schema.is(Schema.Array(TrialSchema));

export function runDuration(
  run: { startedAt: string | null; completedAt: string | null } | null | undefined,
) {
  if (!run?.startedAt || !run.completedAt) return "";
  const delta = Date.parse(run.completedAt) - Date.parse(run.startedAt);
  return Number.isFinite(delta) && delta >= 0 ? (delta / 1000).toFixed(2) + " s" : "";
}

export function trialPrompt(task: string, variation: string) {
  return [task.trim(), variation.trim()].filter(Boolean).join("\n\n");
}

export function startReview(trial: Trial, random: () => number): Trial {
  if (
    trial.phase !== "setup" ||
    trial.entries.length < 2 ||
    trial.entries.some((entry) => !entry.answer.trim())
  )
    return trial;
  const entries = [...trial.entries];
  for (let i = entries.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [entries[i], entries[j]] = [entries[j]!, entries[i]!];
  }
  return { ...trial, phase: "blind", entries };
}

export function recordScore(trial: Trial, id: string, score: number): Trial {
  if (trial.phase !== "blind" || !Number.isInteger(score) || score < 1 || score > 5) return trial;
  return {
    ...trial,
    entries: trial.entries.map((entry) => (entry.id === id ? { ...entry, score } : entry)),
  };
}

export function reveal(trial: Trial): Trial {
  if (trial.phase !== "blind" || trial.entries.some((entry) => !entry.score)) return trial;
  return { ...trial, phase: "scored" };
}

export function scoreboard(trials: readonly Trial[]) {
  const summary = new Map<string, { label: string; total: number; count: number; best: number }>();
  for (const trial of trials) {
    if (trial.phase !== "scored") continue;
    const best = Math.max(...trial.entries.map((entry) => entry.score));
    for (const entry of trial.entries) {
      if (!entry.thread) continue;
      const row = summary.get(entry.modelId) ?? { label: entry.label, total: 0, count: 0, best: 0 };
      row.total += entry.score;
      row.count++;
      if (entry.score === best) row.best++;
      summary.set(entry.modelId, row);
    }
  }
  return Array.from(summary, ([modelId, row]) => ({
    modelId,
    ...row,
    average: row.total / row.count,
  })).sort((a, b) => b.average - a.average || b.count - a.count);
}
