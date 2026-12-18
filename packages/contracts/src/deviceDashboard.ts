import * as Schema from "effect/Schema";
import { DashboardAddon } from "./addonGallery.ts";
import { CommunitySource } from "./communityGallery.ts";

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
export const Card = Schema.Struct({
  id,
  wide: Schema.Boolean,
});
export type Card = typeof Card.Type;
export const Board = Schema.Struct({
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

export const defaultDashboardWidgets = [
  "recent",
  "tools",
  "scratch",
  "starter:launch",
  "starter:review",
] as const;

const plainId = id.check(Schema.isPattern(/^[a-zA-Z0-9][a-zA-Z0-9-]*$/));
const deviceCardId = Schema.Union([
  plainId,
  Schema.Literals([
    "starter:review",
    "starter:paper",
    "starter:launch",
    "starter:experiment",
    "starter:plan",
    "starter:interview",
    "starter:handoff",
    "starter:ui",
    "starter:audio",
    "starter:reproduce",
    "starter:debug",
  ]),
]);
const deviceName = Schema.String.check(
  Schema.isMaxLength(50),
  Schema.makeFilter(
    (value) => !/[\p{Cs}\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value),
  ),
);

export const DeviceDashboardItem = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("board"),
    name: deviceName,
    theme: BoardTheme,
    cards: Schema.Array(Schema.Struct({ id: deviceCardId, wide: Schema.Boolean })).check(
      Schema.isMaxLength(CARD_LIMIT),
      Schema.makeFilter((cards) => new Set(cards.map((c) => c.id)).size === cards.length),
    ),
  }),
  Schema.Struct({ kind: Schema.Literal("addon"), addon: DashboardAddon }),
  Schema.Struct({ kind: Schema.Literal("removed") }),
]);
export type DeviceDashboardItem = typeof DeviceDashboardItem.Type;
