import { expect, it } from "vite-plus/test";
import { type DashboardAddon } from "@t3tools/contracts";
import { emptyBook, makePlan, step } from "../studio/missions.logic";
import { initialDashboard, newBoard, type DashboardState } from "./dashboard.logic";
import { makeSnapshot, mergeSnapshot, parseSnapshot, serializeSnapshot } from "./sync.logic";

const addon: DashboardAddon = {
  kind: "skill",
  name: "Editorial",
  description: "Read once",
  content: "Check the citations.",
};

function source() {
  const state: DashboardState = {
    ...initialDashboard,
    current: "private-id",
    boards: [
      {
        ...newBoard("private-id", "Writing", "private-project"),
        theme: "research",
        memo: "private-memo",
        progress: [{ id: "private-card", done: [1] }],
        cards: [
          { id: "private-card", wide: true },
          { id: "recent", wide: false },
        ],
      },
    ],
    library: [{ id: "private-card", origin: "studio", addon }],
  };
  const template = makePlan(
    "workflows",
    "Write a paper",
    [
      {
        ...step("private-role", "Research", "Gather {{paper}}", [], true),
        accepted: "private-result",
        acceptedRun: "private-run",
        thread: "private-chat",
        prior: ["private-earlier"],
        summary: "private-message",
        model: "private-model",
      },
      step("private-second", "Edit", "Edit the draft", ["private-role"]),
    ],
    "private-branch",
    "private-sha",
  );
  const book = { plans: [{ ...template, goal: "private-objective" }], templates: [template] };
  return { state, book };
}

it("transfers only portable fields and rebinds dependencies without activating the new templates", () => {
  const { state, book } = source();
  const raw = serializeSnapshot(makeSnapshot(state, book));
  expect(raw).not.toContain("private-");
  const snapshot = parseSnapshot(raw);
  expect(snapshot.workflows[0]?.steps[1]?.after).toEqual([0]);
  const result = mergeSnapshot(initialDashboard, emptyBook, snapshot);
  expect(result.added).toEqual({ boards: 1, addons: 1, workflows: 1 });
  expect(result.state.current).toBe(initialDashboard.current);
  const board = result.state.boards[1]!;
  expect(board).toMatchObject({
    name: "Writing",
    theme: "research",
    project: null,
    progress: [],
    memo: "",
    cards: [
      { id: result.state.library[0]!.id, wide: true },
      { id: "recent", wide: false },
    ],
  });
  const plan = result.book.templates[0]!;
  expect(plan.id).not.toBe(book.templates[0]!.id);
  expect(plan.steps[1]!.after).toEqual([plan.steps[0]!.id]);
  expect(plan.steps[0]).toMatchObject({
    brief: "Gather {{paper}}",
    isolated: true,
    thread: "",
    model: "",
    accepted: "",
    acceptedRun: "",
    prior: [],
  });
  expect(result.book.plans).toEqual([]);
});

it("preserves local edits with the same names, repeats the merge safely and respects partial selections", () => {
  const { state, book } = source();
  const original = state.boards[0]!;
  const other = {
    ...state,
    library: [{ ...state.library[0]!, addon: { ...addon, content: "Different instructions" } }],
  };
  const modified = {
    ...book,
    templates: [{ ...book.templates[0]!, steps: [step("local", "Research", "Local workflow")] }],
  };
  const snapshot = makeSnapshot(state, book);
  const merged = mergeSnapshot(other, modified, snapshot);
  expect(merged.added).toEqual({ boards: 1, addons: 1, workflows: 1 });
  expect(merged.renamed).toEqual(["Writing → Writing (2)"]);
  expect(merged.state.boards[0]).toEqual(original);
  expect(merged.state.library[0]).toEqual(other.library[0]);
  expect(merged.book.plans).toEqual(book.plans);
  expect(merged.book.templates[0]).toEqual(modified.templates[0]);
  const again = mergeSnapshot(merged.state, merged.book, snapshot);
  expect(again.added).toEqual({ boards: 0, addons: 0, workflows: 0 });
  expect(again.state).toEqual(merged.state);
  expect(again.book).toEqual(merged.book);
  const reverse = mergeSnapshot(state, book, makeSnapshot(merged.state, merged.book));
  expect(reverse.added).toEqual({ boards: 1, addons: 1, workflows: 1 });
  expect(
    mergeSnapshot(merged.state, merged.book, makeSnapshot(reverse.state, reverse.book)).added,
  ).toEqual({ boards: 0, addons: 0, workflows: 0 });
  const partial = mergeSnapshot(other, modified, { ...snapshot, boards: [], addons: [] });
  expect(partial.added).toEqual({ boards: 0, addons: 0, workflows: 1 });
  expect(partial.state).toBe(other);
});

it("rejects execution state, invalid dependencies, excessive UTF-8 bytes and full local dashboards before saving", () => {
  const { state, book } = source();
  const snapshot = makeSnapshot(state, book);
  const template = snapshot.workflows[0]!;
  const task = template.steps[0]!;
  for (const field of [{ thread: "another-chat" }, { after: [0] }, { accepted: "preapproved" }]) {
    expect(() =>
      parseSnapshot(
        JSON.stringify({
          ...snapshot,
          workflows: [{ ...template, steps: [{ ...task, ...field }] }],
        }),
      ),
    ).toThrow();
  }
  expect(() =>
    serializeSnapshot({
      ...snapshot,
      workflows: Array.from({ length: 24 }, () => ({
        ...template,
        steps: [{ ...task, brief: "字".repeat(16_000) }],
      })),
    }),
  ).toThrow(/1 MB/);
  const full = {
    ...initialDashboard,
    boards: Array.from({ length: 12 }, (_, i) => newBoard(String(i), "Row " + i)),
    current: "0",
  };
  expect(() => mergeSnapshot(full, book, snapshot)).toThrow(/12 dashboards/);
  expect(full.boards).toHaveLength(12);
  expect(serializeSnapshot(parseSnapshot(""))).toBe("");
});
