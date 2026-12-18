import * as Schema from "effect/Schema";
import { DashboardAddon } from "./addonGallery.ts";
import { NonNegativeInt, ProjectId } from "./baseSchemas.ts";

export const SYNC_DATA_BYTES = 1_000_000;
export const SYNC_SKILLS_BYTES = 1_000_000;
const clean = (value: string) =>
  Boolean(value.trim()) &&
  !/[\p{Cs}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value);
const text = (n: number) => Schema.String.check(Schema.isMaxLength(n), Schema.makeFilter(clean));
const line = (n: number) => text(n).check(Schema.makeFilter((value) => !/[\r\n\t]/.test(value)));
const portableBoard = Schema.Struct({
  format: Schema.Literal("t3-dashboard"),
  version: Schema.Literal(1),
  name: line(50),
  theme: Schema.Literals(["default", "engineering", "research", "audio", "career", "blank"]),
  cards: Schema.Array(
    Schema.Union([
      Schema.Struct({
        widget: Schema.Literals(["recent", "tools", "scratch", "projects", "attention"]),
        wide: Schema.Boolean,
      }),
      Schema.Struct({ addon: DashboardAddon, wide: Schema.Boolean }),
    ]),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(30)),
});
const portableWorkflow = Schema.Struct({
  goal: text(4_000),
  steps: Schema.Array(
    Schema.Struct({
      title: text(90),
      brief: text(16_000),
      isolated: Schema.Boolean,
      after: Schema.Array(NonNegativeInt).check(Schema.isMaxLength(11)),
    }),
  ).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(12),
    Schema.makeFilter((steps) =>
      steps.every(
        ({ after }, i) => new Set(after).size === after.length && after.every((n) => n < i),
      ),
    ),
  ),
});
export const PortableSyncData = Schema.Struct({
  version: Schema.Literal(1),
  boards: Schema.Array(portableBoard).check(Schema.isMaxLength(12)),
  addons: Schema.Array(DashboardAddon).check(Schema.isMaxLength(80)),
  workflows: Schema.Array(portableWorkflow).check(Schema.isMaxLength(100)),
});
export type PortableSyncData = typeof PortableSyncData.Type;
const skillRef = {
  scope: Schema.Literals(["project", "personal"]),
  name: line(64),
};
export const PortableSkill = Schema.Struct({
  ...skillRef,
  description: text(1_024),
  instructions: text(48_000),
});
export type PortableSkill = typeof PortableSkill.Type;
const name = {
  id: Schema.String.check(Schema.isUUID(), Schema.isMinLength(36), Schema.isMaxLength(36)),
  label: line(80),
  updated: line(30),
};
const data = {
  data: Schema.String.check(Schema.isMaxLength(SYNC_DATA_BYTES)),
  skills: Schema.Array(PortableSkill).check(Schema.isMaxLength(32)),
};
export const BrainSyncSnapshot = Schema.Struct({
  format: Schema.Literal("t3-project-snapshot"),
  version: Schema.Literal(1),
  ...name,
  ...data,
});
export type BrainSyncSnapshot = typeof BrainSyncSnapshot.Type;
const target = { projectId: ProjectId };
const connected = { ...target, version: Schema.String.check(Schema.isMaxLength(64)) };
const revision = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/));
const existing = { ...connected, id: name.id, revision };
export const BrainSyncSummary = Schema.Struct({
  ...name,
  revision,
  skillCount: NonNegativeInt,
  hasData: Schema.Boolean,
});
export type BrainSyncSummary = typeof BrainSyncSummary.Type;
export const BrainSyncInput = Schema.Union([
  Schema.Struct({ ...target, action: Schema.Literal("syncList") }),
  Schema.Struct({ ...target, action: Schema.Literal("syncSkills") }),
  Schema.Struct({
    ...connected,
    action: Schema.Literal("syncPublish"),
    label: name.label,
    ...data,
  }),
  Schema.Struct({ ...existing, action: Schema.Literal("syncOpen") }),
  Schema.Struct({ ...existing, action: Schema.Literal("syncRemove") }),
  Schema.Struct({
    ...existing,
    action: Schema.Literal("syncInstall"),
    selected: Schema.Array(Schema.Struct(skillRef)).check(
      Schema.isMinLength(1),
      Schema.isMaxLength(32),
    ),
  }),
]);
export type BrainSyncInput = typeof BrainSyncInput.Type;
export const BrainSyncResult = Schema.Union([
  Schema.Struct({
    action: Schema.Literal("sync"),
    snapshots: Schema.Array(BrainSyncSummary).check(Schema.isMaxLength(64)),
    skipped: NonNegativeInt,
  }),
  Schema.Struct({ action: Schema.Literal("snapshot"), ...name, ...data, revision }),
  Schema.Struct({
    action: Schema.Literal("syncSkills"),
    skills: Schema.Array(PortableSkill).check(Schema.isMaxLength(64)),
    skipped: NonNegativeInt,
  }),
  Schema.Struct({
    action: Schema.Literal("syncInstall"),
    added: NonNegativeInt,
    skipped: NonNegativeInt,
  }),
]);
export type BrainSyncResult = typeof BrainSyncResult.Type;
