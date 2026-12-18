import { expect, it } from "vite-plus/test";
import {
  type Experiment,
  type Trial,
  parseMetrics,
  compareMetrics,
  makeTexTable,
  startReview,
  recordScore,
  reveal,
  scoreboard,
} from "./labs.logic";

const experiment = (name: string, metrics: string): Experiment => ({
  id: name,
  name,
  created: "",
  model: "",
  parameters: "",
  seed: "",
  command: "",
  data: "",
  preprocessing: "",
  revision: "",
  notes: "",
  thread: "",
  agent: "",
  prompt: "",
  started: "",
  summary: "",
  duration: "",
  runId: "",
  workspace: "",
  metrics: parseMetrics(metrics)!,
});

it("compares by exact metric name across reordered or missing scores and escapes labels in exported LaTeX", () => {
  const rows = [
    experiment("model_1", "macro F1 (%) = 0\nloss = 1e-8"),
    experiment("x & \\input{y}", "loss = .5\nprecision = 0.92"),
  ];
  expect(compareMetrics(rows)).toEqual([
    { name: "macro F1 (%)", values: [0, undefined] },
    { name: "loss", values: [1e-8, 0.5] },
    { name: "precision", values: [undefined, 0.92] },
  ]);
  const tex = makeTexTable(rows);
  expect(tex).toContain("model\\_1 & x \\& \\textbackslash{}input\\{y\\}");
  expect(tex).toContain("macro F1 (\\%) & $0$ & --");
  expect(tex).toContain("loss & $1\\times 10^{-8}$ & $0.5$");
  expect(parseMetrics("loss = .4\nloss = .7")).toBeNull();
  expect(parseMetrics("score = 1e999")).toBeNull();
});

it("keeps scores paired with the shuffled source, locks scored results and excludes offline or unfinished runs from model rankings", () => {
  const trial: Trial = {
    id: "trial",
    date: "",
    task: "test",
    rubric: "",
    phase: "setup",
    notes: "",
    entries: ["a", "b", "offline"].map((id) => ({
      id,
      modelId: id,
      label: id,
      variation: "",
      thread: id === "offline" ? "" : id,
      runId: id,
      started: "",
      duration: "",
      answer: id,
      score: 0,
    })),
  };
  const shuffled = startReview(trial, () => 0);
  expect(shuffled.entries.map((e) => e.answer)).toEqual(["b", "offline", "a"]);
  const rated = recordScore(recordScore(shuffled, "b", 4), "offline", 5);
  expect(reveal(rated).phase).toBe("blind");
  const done = reveal(recordScore(rated, "a", 2));
  expect(recordScore(done, "a", 5)).toEqual(done);
  expect(scoreboard([rated, done]).map((r) => [r.modelId, r.count, r.average])).toEqual([
    ["b", 1, 4],
    ["a", 1, 2],
  ]);
});
import { studioReply } from "./labsReply";

it("binds a score to the initial run, never borrowing a later answer or stale reply from a different run", () => {
  const first = { type: "user_message", text: "Evaluate model", runId: "1", status: "completed" };
  const answer = {
    type: "assistant_message",
    messageId: "answer",
    phase: "final_answer",
    runId: "1",
    status: "completed",
    streaming: false,
    text: "Original.",
  };
  const followup = { ...first, runId: "2", text: "Review metrics" };
  const last = { ...answer, runId: "2", messageId: "other", text: "Second." };
  const latest = { runId: "2", status: "completed", assistantMessageId: null };
  const all = [first, answer, followup, last];
  expect(studioReply(all, latest, first.text)).toEqual({ text: "Original.", runId: "1" });
  expect(studioReply(all, latest)).toEqual({ text: "Second.", runId: "2" });
  expect(studioReply(all, latest, "Another trial")).toBeNull();
  expect(studioReply([first, answer, followup], latest)).toBeNull();
  expect(
    studioReply([first, answer, followup, { ...last, phase: "commentary" }], latest),
  ).toBeNull();
  expect(studioReply([first, followup, last], latest, first.text)).toBeNull();
  expect(
    studioReply([first, { ...answer, streaming: true }, followup, last], latest, first.text),
  ).toBeNull();
});
