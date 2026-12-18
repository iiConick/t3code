import { it, expect } from "vite-plus/test";
import { type BrainNote, type BrainTray } from "@t3tools/contracts";
import { moveItem, pinnedContext, resolveTray, withPinnedContext } from "./projectBrain.logic";

const note: BrainNote = {
  path: "Overview.md",
  body: "First line\r\nSecond line.",
  revision: "v1",
  modified: "2026-12-17",
};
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
