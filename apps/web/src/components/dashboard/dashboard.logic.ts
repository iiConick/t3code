import * as Schema from "effect/Schema";
import {
  DashboardAddon,
  AddonPackage,
  ADDON_PACK_LIMIT,
  type SkillDocument,
  CommunitySource,
} from "@t3tools/contracts";

export const BOARD_LIMIT = 12;
export const CARD_LIMIT = 30;
export const LIBRARY_LIMIT = 80;
export const validAddon = Schema.is(DashboardAddon);
const id = Schema.String.check(Schema.isMaxLength(96), Schema.isMinLength(1));
export const BoardTheme = Schema.Literals([
  "default",
  "engineering",
  "research",
  "audio",
  "career",
  "blank",
]);
export type BoardTheme = typeof BoardTheme.Type;
export const WidgetId = Schema.Literals(["recent", "tools", "scratch", "projects", "attention"]);
export type WidgetId = typeof WidgetId.Type;
const Card = Schema.Struct({
  id,
  wide: Schema.Boolean,
});
export type Card = typeof Card.Type;
const Board = Schema.Struct({
  id,
  name: Schema.String.check(Schema.isMaxLength(50)),
  project: Schema.NullOr(Schema.String),
  theme: Schema.optional(BoardTheme),
  cards: Schema.Array(Card).check(Schema.isMaxLength(CARD_LIMIT)),
  memo: Schema.String.check(Schema.isMaxLength(8000)),
  progress: Schema.Array(Schema.Struct({ id, done: Schema.Array(Schema.Int) })),
});
export type Board = typeof Board.Type;
export const LibraryItem = Schema.Struct({
  id,
  origin: Schema.Literals(["custom", "import", "studio", "server"]),
  addon: DashboardAddon,
  source: Schema.optional(CommunitySource),
});
export type LibraryItem = typeof LibraryItem.Type;
export const DashboardState = Schema.Struct({
  current: id,
  boards: Schema.Array(Board).check(Schema.isMinLength(1), Schema.isMaxLength(BOARD_LIMIT)),
  library: Schema.Array(LibraryItem).check(Schema.isMaxLength(LIBRARY_LIMIT)),
  landing: Schema.Boolean,
}).check(
  Schema.makeFilter(
    (s) =>
      s.boards.some((b) => b.id === s.current) &&
      new Set(s.boards.map((b) => b.id)).size === s.boards.length &&
      new Set(s.library.map((i) => i.id)).size === s.library.length &&
      s.boards.every((b) => new Set(b.cards.map((c) => c.id)).size === b.cards.length),
  ),
);
export type DashboardState = typeof DashboardState.Type;
export type Change = (state: DashboardState) => DashboardState;
export type Save = (change: Change) => boolean;

const layouts: Record<BoardTheme, readonly string[]> = {
  default: ["recent", "tools", "scratch", "starter:launch", "starter:review"],
  engineering: [
    "recent",
    "attention",
    "starter:plan",
    "starter:review",
    "starter:debug",
    "tools",
    "starter:launch",
    "scratch",
  ],
  research: [
    "recent",
    "tools",
    "starter:paper",
    "starter:experiment",
    "starter:reproduce",
    "scratch",
    "starter:handoff",
  ],
  audio: ["recent", "tools", "starter:audio", "starter:launch", "scratch"],
  career: ["recent", "scratch", "starter:interview", "starter:handoff", "projects"],
  blank: [],
};
export function presetCards(theme: BoardTheme): readonly Card[] {
  return layouts[theme].map((id) => ({ id, wide: id === "recent" }));
}

export function newBoard(
  key: string,
  name: string,
  project: string | null = null,
  starter = false,
): Board {
  return {
    id: key,
    name,
    project,
    memo: "",
    progress: [],
    cards: starter ? presetCards("default") : [],
  };
}
export const initialDashboard: DashboardState = {
  current: "home",
  boards: [newBoard("home", "", null, true)],
  library: [],
  landing: false,
};
export const activeBoard = (s: DashboardState) =>
  s.boards.find((b) => b.id === s.current) ?? s.boards[0]!;
export function updateBoard(
  s: DashboardState,
  key: string,
  edit: (board: Board) => Board,
): DashboardState {
  return { ...s, boards: s.boards.map((b) => (b.id === key ? edit(b) : b)) };
}
export function moveCard(board: Board, from: string, to: string): Board {
  const start = board.cards.findIndex((item) => item.id === from);
  const end = board.cards.findIndex((item) => item.id === to);
  if (start < 0 || end < 0 || start === end) return board;
  return {
    ...board,
    cards: board.cards.toSpliced(start, 1).toSpliced(end, 0, board.cards[start]!),
  };
}
export function toggleStep(board: Board, key: string, step: number | null): Board {
  const completed = new Set(board.progress.find((entry) => entry.id === key)?.done ?? []);
  if (step === null) completed.clear();
  else if (completed.has(step)) completed.delete(step);
  else completed.add(step);
  const progress = board.progress.filter((entry) => entry.id !== key);
  if (completed.size) progress.push({ id: key, done: Array.from(completed) });
  return { ...board, progress };
}
export function attach(board: Board, key: string): Board {
  if (board.cards.some((c) => c.id === key)) return board;
  return { ...board, cards: [...board.cards, { id: key, wide: false }] };
}
export function detach(board: Board, key: string): Board {
  return { ...board, cards: board.cards.filter((c) => c.id !== key) };
}
export const sameAddon = (a: DashboardAddon, b: DashboardAddon) =>
  a.kind === b.kind &&
  a.name === b.name &&
  a.description === b.description &&
  a.content === b.content;
export function install(s: DashboardState, target: string, item: LibraryItem): DashboardState {
  const existing = s.library.find((i) => sameAddon(i.addon, item.addon));
  return updateBoard(existing ? s : { ...s, library: [item, ...s.library] }, target, (board) =>
    attach(board, existing?.id ?? item.id),
  );
}
export function forget(s: DashboardState, key: string): DashboardState {
  return {
    ...s,
    library: s.library.filter((item) => item.id !== key),
    boards: s.boards.map((b) => toggleStep(detach(b, key), key, null)),
  };
}
export function replaceLocal(
  s: DashboardState,
  key: string,
  addon: DashboardAddon,
): DashboardState {
  const previous = s.library.find((item) => item.id === key);
  if (!previous) return s;
  const reset = previous.addon.kind === "checklist" && previous.addon.content !== addon.content;
  return {
    ...s,
    library: s.library.map((item) =>
      item.id === key ? { ...item, origin: "custom" as const, addon } : item,
    ),
    boards: reset ? s.boards.map((b) => toggleStep(b, key, null)) : s.boards,
  };
}
export function addonSteps(addon: DashboardAddon) {
  return addon.content
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}
export function toSkillName(name: string) {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 64)
    .replace(/^-+|-+$/g, "");
}
export const skillAddon = (
  skill: Pick<SkillDocument, "name" | "description" | "instructions">,
): DashboardAddon => ({
  kind: "skill",
  name: skill.name,
  description: skill.description,
  content: skill.instructions,
});
export const portableFields = (addon: DashboardAddon): DashboardAddon => ({
  kind: addon.kind,
  name: addon.name,
  description: addon.description,
  content: addon.content,
});
export function exportAddon(addon: DashboardAddon): string {
  // Pick the portable fields explicitly. Never spread a board entry or its private progress here.
  const clean: AddonPackage = {
    format: "t3-addon",
    version: 1,
    addon: portableFields(addon),
  };
  const json = JSON.stringify(clean, null, 2) + "\n";
  if (!validAddon(clean.addon) || new TextEncoder().encode(json).length > ADDON_PACK_LIMIT)
    throw new Error("Invalid add-on");
  return json;
}
const decode = Schema.decodeUnknownSync(Schema.fromJsonString(AddonPackage));
export function importAddon(bytes: ArrayBuffer): DashboardAddon {
  if (bytes.byteLength > ADDON_PACK_LIMIT) throw new Error("Oversized add-on file");
  const raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  return decode(raw, { onExcessProperty: "error" }).addon;
}
export function profileKey(env: string | null, account: string | null) {
  return "t3code:dashboard:v1:" + JSON.stringify([env, account]);
}
