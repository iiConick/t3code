import { it, expect } from "vite-plus/test";
import demoBoard from "../../../../../docs/user/examples/ai-engineering.t3dashboard.json?raw";
import demoSkill from "../../../../../docs/user/examples/workflow-review.t3addon.json?raw";
import { type DashboardAddon, ADDON_PACK_LIMIT } from "@t3tools/contracts";
import {
  BoardTheme,
  WidgetId,
  presetCards,
  activeBoard,
  attach,
  detach,
  exportAddon,
  forget,
  importAddon,
  initialDashboard,
  install,
  moveCard,
  newBoard,
  profileKey,
  replaceLocal,
  toggleStep,
  validAddon,
} from "./dashboard.logic";
import { starters } from "./catalog";
import {
  exportLayout,
  installLayout,
  layoutSnapshot,
  readGalleryFile,
  LAYOUT_FILE_LIMIT,
} from "./portableLayout";
const note: DashboardAddon = {
  kind: "skill",
  name: "Music review",
  description: "Check the export",
  content: "Review at 48 kHz.",
};
const checklist: DashboardAddon = { ...note, kind: "checklist", content: "Playback\nExport" };
const bytes = (input: string) => new TextEncoder().encode(input).buffer;
it("round-trips only the explicit portable fields and rejects unsupported or active payloads", () => {
  const hidden = {
    ...note,
    owner: "profile",
    memo: "private",
    projectId: "secret",
    script: "example",
  };
  const raw = exportAddon(hidden);
  expect(importAddon(bytes(raw))).toEqual(note);
  expect(raw).not.toContain("private");
  expect(raw).not.toContain("secret");
  for (const invalid of [
    { version: 2, format: "t3-addon", addon: note },
    { version: 1, format: "t3-addon", addon: hidden },
    { version: 1, format: "t3-addon", addon: note, hook: "example" },
    { version: 1, format: "t3-addon", addon: { ...note, kind: "executable" } },
    { version: 1, format: "t3-addon", addon: { ...note, content: "  " } },
  ])
    expect(() => importAddon(bytes(JSON.stringify(invalid)))).toThrow();
  expect(() => importAddon(new ArrayBuffer(ADDON_PACK_LIMIT + 1))).toThrow();
  expect(() => importAddon(new Uint8Array([255, 254]).buffer)).toThrow();
  expect(validAddon({ ...checklist, content: "item\n".repeat(33) })).toBe(false);
  expect(validAddon({ ...note, name: "x\u202ez" })).toBe(false);
  expect(validAddon({ ...note, content: "\ud800" })).toBe(false);
  expect(validAddon({ ...note, name: "🎶" })).toBe(true);
});
it("isolates account and host keys, supports reordering and preserves private progress on detach", () => {
  expect(profileKey("host", "a")).not.toEqual(profileKey("host", "b"));
  expect(profileKey("host", "a")).not.toEqual(profileKey("host2", "a"));
  const board = toggleStep(attach(attach(newBoard("one", "Work"), "test"), "next"), "test", 1);
  expect(moveCard(board, "next", "test").cards.map((c) => c.id)).toEqual(["next", "test"]);
  expect(attach(detach(board, "test"), "test").progress).toEqual(board.progress);
  expect(board.cards.map((c) => c.id)).toEqual(["test", "next"]);
  expect(toggleStep(board, "test", 1).progress).toEqual([]);
});
it("deduplicates by content across boards and removes only the selected installation", () => {
  const first = {
    ...initialDashboard,
    boards: [newBoard("home", "Home"), newBoard("build", "Build")],
  };
  const one = install(first, "home", { id: "one", origin: "server", addon: checklist });
  const two = install(one, "build", { id: "two", origin: "import", addon: checklist });
  const again = install(two, "home", { id: "three", origin: "custom", addon: checklist });
  expect(again.library).toHaveLength(1);
  expect(again.boards.map((b) => b.cards.map((c) => c.id))).toEqual([["one"], ["one"]]);
  const progressed = { ...again, boards: again.boards.map((b) => toggleStep(b, "one", 0)) };
  const changed = replaceLocal(progressed, "one", { ...checklist, content: "Playback" });
  expect(activeBoard(changed).progress).toHaveLength(0);
  expect(activeBoard(progressed).progress).toHaveLength(1);
  expect(forget(changed, "one")).toEqual(first);
});

it("imports the example skill and dashboard together without creating duplicate copies", () => {
  const file = readGalleryFile(bytes(demoBoard));
  const skill = readGalleryFile(bytes(demoSkill));
  if (file.format !== "t3-dashboard" || skill.format !== "t3-addon")
    throw new Error("Unexpected examples");
  const base = install(initialDashboard, "home", {
    id: "workflow",
    origin: "import",
    addon: skill.addon,
  });
  let count = 0;
  const result = installLayout(base, file, null, () => String(++count));
  expect(result.library).toHaveLength(3);
  expect(activeBoard(result).cards).toHaveLength(7);
  expect(activeBoard(result).cards[2]?.id).toBe("workflow");
});

it("merges only new cards, preserving local widths, progress and project despite a repeated import", () => {
  const home = {
    ...toggleStep(activeBoard(initialDashboard), "starter:launch", 1),
    project: "mine",
    memo: "My notes",
    theme: "career" as const,
  };
  const start = { ...initialDashboard, boards: [home] };
  const pack = {
    ...layoutSnapshot(home, [], "A different board"),
    cards: [
      { widget: "recent" as const, wide: false },
      { addon: checklist, wide: true },
      { addon: checklist, wide: false },
      { widget: "projects" as const, wide: false },
      { widget: "projects" as const, wide: true },
    ],
  };
  const result = installLayout(start, pack, "not-mine", () => "added", home.id);
  expect(result.current).toBe(home.id);
  expect(result.library).toEqual([{ id: "added", addon: checklist, origin: "import" }]);
  expect(result.boards).toEqual([
    {
      ...home,
      cards: [...home.cards, { id: "added", wide: true }, { id: "projects", wide: false }],
    },
  ]);
  expect(installLayout(result, pack, null, () => "other", home.id)).toEqual(result);
  expect(() => installLayout(start, pack, null, () => "other", "missing")).toThrow();
});

it("resolves every preset and ships portable starter text for every card", () => {
  const keys = new Set<string>([...WidgetId.literals, ...starters.map((s) => s.id)]);
  expect(keys.size).toBe(WidgetId.literals.length + starters.length);
  for (const theme of BoardTheme.literals) {
    const cards = presetCards(theme);
    expect(cards.every((card) => keys.has(card.id))).toBe(true);
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
  }
  for (const starter of starters) {
    expect(readGalleryFile(bytes(exportAddon(starter.addon)))).toEqual({
      format: "t3-addon",
      version: 1,
      addon: starter.addon,
    });
  }
});

it("moves layout and prompt text to another profile while leaving out host, project, private notes and progress", () => {
  const privateId = "private-identifier";
  const owner = install(initialDashboard, "home", {
    id: privateId,
    origin: "studio",
    addon: checklist,
  });
  const personal = {
    ...toggleStep(activeBoard(owner), privateId, 1),
    memo: "Private memo",
    project: "/private/project",
  };
  const snapshot = layoutSnapshot(personal, owner.library, "Studio");
  const augmented = { ...snapshot, memo: "Private memo", host: "my host" };
  const raw = exportLayout(augmented);
  for (const term of [
    privateId,
    "Private memo",
    "/private/project",
    "progress",
    "my host",
    'studio"',
  ])
    expect(raw).not.toContain(term);
  const parsed = readGalleryFile(bytes(raw));
  if (parsed.format !== "t3-dashboard") throw new Error("Missing layout");
  let sequence = 0;
  const next = () => String(++sequence);
  const peer = installLayout(initialDashboard, parsed, "receiver-project", next);
  const board = activeBoard(peer);
  expect(board.name).toBe("Studio");
  expect(board.memo).toBe("");
  expect(board.project).toBe("receiver-project");
  expect(board.progress).toEqual([]);
  expect(board.cards.slice(0, -1)).toEqual(activeBoard(initialDashboard).cards);
  expect(peer.library).toEqual([{ id: "2", origin: "import", addon: checklist }]);
  expect(installLayout(peer, parsed, null, next).library).toHaveLength(1);
  expect(peer.boards[0]).toEqual(activeBoard(initialDashboard));
});

it("refuses unrecognized layouts and injected fields in nested cards", () => {
  const packet = layoutSnapshot(activeBoard(initialDashboard), [], "Tools");
  for (const invalid of [
    { ...packet, version: 3 },
    { ...packet, project: "somewhere" },
    { ...packet, cards: [] },
    { ...packet, cards: [{ widget: "unknown", wide: true }] },
    { ...packet, cards: [{ addon: note, wide: false, execute: true }] },
    { ...packet, cards: [{ addon: { ...note, extra: "ignored" }, wide: true }] },
    { ...packet, cards: [{ widget: "tools", wide: true, addon: note }] },
    { ...packet, name: "\u202eabc" },
    { ...packet, cards: Array.from({ length: 31 }, () => ({ widget: "recent", wide: false })) },
  ])
    expect(() => readGalleryFile(bytes(JSON.stringify(invalid)))).toThrow();
  expect(() => readGalleryFile(new ArrayBuffer(LAYOUT_FILE_LIMIT + 1))).toThrow();
});
