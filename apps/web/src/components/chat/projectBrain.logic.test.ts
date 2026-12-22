import { it, expect } from "vite-plus/test";
import * as DateTime from "effect/DateTime";
import { type BrainNote, type BrainTray } from "@t3tools/contracts";
import {
  moveItem,
  pinnedContext,
  resolveTray,
  sessionHandoff,
  withPinnedContext,
} from "./projectBrain.logic";

const note: BrainNote = {
  path: "Overview.md",
  body: "First line\r\nSecond line.",
  revision: "v1",
  modified: "2026-12-17",
};
const question = {
  role: "user",
  createdAt: DateTime.makeUnsafe(new Date(2026, 11, 16, 11)),
  streaming: false,
  runId: "run:4e8139ab-cd21",
  text: "Next time, run tests.\n\n" + pinnedContext([note]),
} as const;
const answer = {
  ...question,
  role: "assistant",
  text: "Saved the new layout.\n" + "a".repeat(1500) + "\nNext step: test the phone.",
} as const;
it("proposes a bounded draft from one completed exchange without recirculating quoted memory", () => {
  const draft = sessionHandoff([question, { ...answer, text: "Progress" }, answer], answer.runId);
  expect(draft).toMatchObject({
    path: "Session Summaries/2026-12-16 Next time run tests 4e8139abcd21.md",
    request: "Next time, run tests.",
    preference: true,
    instruction: "Next time, run tests.",
    followUp: "Next step: test the phone.",
  });
  expect(draft?.outcome.startsWith("Saved the new layout.")).toBe(true);
  expect(draft?.outcome.length).toBeLessThan(1250);
  expect(JSON.stringify(draft)).not.toContain("First line");
  const contextFirst = { ...question, text: pinnedContext([note]) + "\n\nCheck the release." };
  expect(sessionHandoff([contextFirst, answer], answer.runId)?.request).toBe("Check the release.");
});
it("skips unfinished, unrelated, internal, command and sensitive exchanges", () => {
  expect(sessionHandoff([question, answer], null)).toBeNull();
  expect(sessionHandoff([question, answer], "another")).toBeNull();
  expect(sessionHandoff([{ ...question, workflowScript: true }, answer], answer.runId)).toBeNull();
  expect(sessionHandoff([question, { ...answer, streaming: true }], answer.runId)).toBeNull();
  expect(sessionHandoff([question, answer, question], answer.runId)).toBeNull();
  expect(sessionHandoff([{ ...question, runId: "old" }, answer], answer.runId)).toBeNull();
  for (const text of [
    "/compact",
    "<codex_internal_context>hidden",
    "Approve Pup 0000-0000-0000",
    "password: dummy",
    "API_KEY=demo",
    "",
  ]) {
    expect(sessionHandoff([{ ...question, text }, answer], answer.runId)).toBeNull();
  }
  expect(
    sessionHandoff([question, { ...answer, text: "Bearer exampletest" }], answer.runId),
  ).toBeNull();
});
const tray: BrainTray = {
  items: [
    { kind: "clip", id: "1", label: "Quoted", text: "A\nB", source: null, enabled: true },
    { kind: "note", path: note.path, enabled: true },
    { kind: "clip", id: "2", label: "Disabled", text: "Private", source: null, enabled: false },
  ],
  collections: [],
};
it("quotes every line, preserves order and excludes disabled data and unresolved files", () => {
  const prompt = resolveTray(tray, [note]);
  expect(prompt.text).toContain(
    "> Quoted\n> A\n> B\n\n> Overview.md\n> First line\n> Second line.",
  );
  expect(prompt.text).not.toContain("Private");
  expect(prompt.tokens).toBeGreaterThan(1);
  expect(resolveTray(tray, []).missing).toBe(true);
  expect(resolveTray({ ...tray, items: moveItem(tray.items, 1, -1) }, [note]).text).toContain(
    "Second line.\n\n> Quoted",
  );
  expect(resolveTray(tray, [{ ...note, body: "x".repeat(48000) }]).overBudget).toBe(true);
});
it("adds the exact pinned preview to ordinary messages once and leaves commands alone", () => {
  const context = pinnedContext([note]);
  expect(withPinnedContext("Start", context)).toBe("Start\n\n" + context);
  expect(withPinnedContext("Start\n\n" + context, context)).toBe("Start\n\n" + context);
  const inserted = resolveTray(tray, [note]).text;
  expect(withPinnedContext(inserted, context)).toBe(inserted);
  const mixed = withPinnedContext(
    inserted,
    pinnedContext([note, { ...note, path: "Todo.md", body: "Next" }]),
  );
  expect(mixed.match(/Overview.md/g)).toHaveLength(1);
  expect(mixed).toContain("Todo.md");
  expect(withPinnedContext(" /compact", context)).toBe(" /compact");
  expect(withPinnedContext("", context)).toBe("");
  expect(withPinnedContext("Start", pinnedContext([]))).toBe("Start");
});
