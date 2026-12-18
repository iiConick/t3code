import * as Schema from "effect/Schema";
import { ADDON_PACK_LIMIT, AddonPackage, DashboardAddon } from "@t3tools/contracts";
import {
  BoardTheme,
  CARD_LIMIT,
  WidgetId,
  newBoard,
  portableFields,
  sameAddon,
  toSkillName,
  type Board,
  type DashboardState,
  type LibraryItem,
} from "./dashboard.logic";
import { starters } from "./catalog";

export const LAYOUT_FILE_LIMIT = 1_000_000;
const PackedCard = Schema.Union([
  Schema.Struct({ widget: WidgetId, wide: Schema.Boolean }),
  Schema.Struct({ addon: DashboardAddon, wide: Schema.Boolean }),
]);
export type PackedCard = typeof PackedCard.Type;
export const DashboardFile = Schema.Struct({
  format: Schema.Literal("t3-dashboard"),
  version: Schema.Literal(1),
  name: Schema.String.check(
    Schema.isMaxLength(50),
    Schema.makeFilter(
      (name) =>
        Boolean(name.trim()) &&
        !/\p{Cs}/u.test(name) &&
        !/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/u.test(name),
    ),
  ),
  theme: BoardTheme,
  cards: Schema.Array(PackedCard).check(Schema.isMinLength(1), Schema.isMaxLength(CARD_LIMIT)),
});
export type DashboardFile = typeof DashboardFile.Type;
const decode = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Union([AddonPackage, DashboardFile])),
);
const widget = Schema.is(WidgetId);
export const validLayout = Schema.is(DashboardFile);
export function readGalleryFile(bytes: ArrayBuffer) {
  if (bytes.byteLength > LAYOUT_FILE_LIMIT) throw new Error("Oversized file");
  const raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const file = decode(raw, { onExcessProperty: "error" });
  if (file.format === "t3-addon" && bytes.byteLength > ADDON_PACK_LIMIT)
    throw new Error("Oversized add-on");
  return file;
}

export function layoutSnapshot(
  board: Board,
  library: readonly LibraryItem[],
  name: string,
): DashboardFile {
  const cards: PackedCard[] = [];
  for (const { id, wide } of board.cards) {
    if (widget(id)) cards.push({ widget: id, wide });
    else {
      const addon =
        starters.find((item) => item.id === id)?.addon ??
        library.find((item) => item.id === id)?.addon;
      if (addon) cards.push({ addon: portableFields(addon), wide });
    }
  }
  return { format: "t3-dashboard", version: 1, name, theme: board.theme ?? "default", cards };
}
export function exportLayout(file: DashboardFile) {
  if (!validLayout(file)) throw new Error("Invalid layout");
  // A layout never carries a board id, server, project, source path, private notes or checked steps.
  const clean: DashboardFile = {
    format: "t3-dashboard",
    version: 1,
    name: file.name,
    theme: file.theme,
    cards: file.cards.map((c) =>
      "widget" in c
        ? { widget: c.widget, wide: c.wide }
        : { addon: portableFields(c.addon), wide: c.wide },
    ),
  };
  const json = JSON.stringify(clean, null, 2) + "\n";
  if (new TextEncoder().encode(json).length > LAYOUT_FILE_LIMIT)
    throw new Error("Oversized layout");
  return json;
}

// Use the same matching rules for the selection preview and the final write. A local
// variant can share a starter's name, so only an exact text match counts as installed.
export function planLayout(file: DashboardFile, library: readonly LibraryItem[], target?: Board) {
  const present = new Set(target?.cards.map((card) => card.id));
  const choices = [...starters, ...library];
  const rows = file.cards.map((card, index) => {
    const matches =
      "addon" in card ? choices.filter((item) => sameAddon(item.addon, card.addon)) : [];
    const id =
      "widget" in card
        ? card.widget
        : (matches.find((item) => present.has(item.id)) ?? matches[0])?.id;
    return { card, index, id, installed: id !== undefined && present.has(id) };
  });
  return rows.filter(
    ({ card }, index) =>
      !rows
        .slice(0, index)
        .some(({ card: earlier }) =>
          "widget" in card
            ? "widget" in earlier && earlier.widget === card.widget
            : "addon" in earlier && sameAddon(earlier.addon, card.addon),
        ),
  );
}

export function installLayout(
  state: DashboardState,
  file: DashboardFile,
  project: string | null,
  createId: () => string,
  targetId?: string,
): DashboardState {
  const board =
    targetId === undefined
      ? { ...newBoard(createId(), file.name, project), theme: file.theme }
      : state.boards.find((b) => b.id === targetId);
  if (!board) throw new Error("The dashboard no longer exists.");
  const library = [...state.library];
  const cards = [...board.cards];
  for (const { card, id, installed } of planLayout(file, library, board)) {
    if (installed) continue;
    const key = id ?? createId();
    if (id === undefined && "addon" in card)
      library.push({ id: key, origin: "import", addon: portableFields(card.addon) });
    cards.push({ id: key, wide: card.wide });
  }
  const next = { ...board, cards };
  return {
    ...state,
    library,
    current: board.id,
    boards:
      targetId === undefined
        ? [...state.boards, next]
        : state.boards.map((b) => (b.id === targetId ? next : b)),
  };
}

export function downloadFile(name: string, contents: string, format: "addon" | "dashboard") {
  const url = URL.createObjectURL(new Blob([contents], { type: "application/json;charset=utf-8" }));
  try {
    const link = document.createElement("a");
    link.download = "t3-" + (toSkillName(name) || format) + ".t3" + format + ".json";
    link.href = url;
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
