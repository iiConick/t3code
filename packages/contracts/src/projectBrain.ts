import * as Schema from "effect/Schema";
import { BrainSyncInput, BrainSyncResult } from "./brainSync.ts";
import { ModelSelection } from "./modelSelection.ts";
import { MessageId, NonNegativeInt, ProjectId, ThreadId } from "./baseSchemas.ts";

const text = (limit: number) => Schema.String.check(Schema.isMaxLength(limit));
export const BRAIN_NOTE_LIMIT = 48_000;
export const BRAIN_TRAY_LIMIT = 48_000;
export const BRAIN_PIN_LIMIT = 16_000;
const NotePath = text(180);
const Revision = text(64);
export const BrainConnection = Schema.Struct({
  kind: Schema.Literals(["local", "folder", "google-drive", "onedrive"]),
  folder: text(2048),
  existing: Schema.optionalKey(Schema.Boolean),
});
export type BrainConnection = typeof BrainConnection.Type;
export const BrainNote = Schema.Struct({
  path: NotePath,
  body: text(BRAIN_NOTE_LIMIT),
  revision: Revision,
  modified: Schema.String,
});
export type BrainNote = typeof BrainNote.Type;

const Clip = Schema.Struct({
  kind: Schema.Literal("clip"),
  id: text(64),
  label: text(140),
  text: text(BRAIN_TRAY_LIMIT),
  source: Schema.NullOr(ThreadId),
  messageId: Schema.optionalKey(MessageId),
  enabled: Schema.Boolean,
});
export const BrainItem = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("note"), path: NotePath, enabled: Schema.Boolean }),
  Clip,
]);
export type BrainItem = typeof BrainItem.Type;
const Items = Schema.Array(BrainItem).check(Schema.isMaxLength(32));
export const BrainTray = Schema.Struct({
  items: Items,
  collections: Schema.Array(Schema.Struct({ name: text(80), items: Items })).check(
    Schema.isMaxLength(24),
  ),
});
export type BrainTray = typeof BrainTray.Type;
const ApprovedNotes = Schema.Array(Schema.Struct({ path: NotePath, revision: Revision })).check(
  Schema.isMaxLength(8),
);
export const BrainSettings = Schema.Struct({
  recent: Schema.optionalKey(Schema.Array(BrainConnection).check(Schema.isMaxLength(6))),
  connection: BrainConnection,
  pins: ApprovedNotes,
  sharedRevisions: Schema.optionalKey(ApprovedNotes),
  tray: BrainTray,
});
export type BrainSettings = typeof BrainSettings.Type;
export const BrainLibrary = Schema.Struct({
  ...BrainSettings.fields,
  version: Revision,
  root: Schema.String,
  ready: Schema.Boolean,
  notes: Schema.Array(BrainNote),
  shareTargets: Schema.optionalKey(Schema.Array(Schema.String)),
  sharedNotes: Schema.optionalKey(Schema.Array(BrainNote)),
  archive: Schema.Array(NotePath),
  unavailable: Schema.NullOr(Schema.String),
  skipped: Schema.Number,
});
export type BrainLibrary = typeof BrainLibrary.Type;
export const BrainStatus = Schema.Struct({
  itemCount: Schema.Number,
  pinned: Schema.Array(BrainNote),
  stale: Schema.Number,
});
export type BrainStatus = typeof BrainStatus.Type;

// Keep the model's strict JSON schema separate from validated, revision-bound edits.
export const BrainSuggestions = Schema.Struct({
  summary: Schema.String,
  changes: Schema.Array(
    Schema.Struct({
      path: Schema.String,
      previousPath: Schema.String,
      reason: Schema.String,
      body: Schema.String,
    }),
  ),
});
export type BrainSuggestions = typeof BrainSuggestions.Type;
export const BrainProposal = Schema.Struct({
  path: NotePath,
  previousPath: Schema.optionalKey(NotePath),
  body: text(BRAIN_NOTE_LIMIT),
  reason: text(1500),
  revision: Schema.NullOr(Revision),
});
export type BrainProposal = typeof BrainProposal.Type;
const target = { projectId: ProjectId };
const edit = { ...target, version: Revision };
export const BRAIN_HISTORY_PAGE_SIZE = 8;
export const BRAIN_HISTORY_PART_SIZE = 12_000;
export const BrainHistoryMessage = Schema.Struct({
  role: Schema.Literals(["user", "assistant"]),
  createdAt: Schema.String,
  text: text(BRAIN_HISTORY_PART_SIZE + 1),
  index: NonNegativeInt,
  part: NonNegativeInt,
  parts: NonNegativeInt,
});
export type BrainHistoryMessage = typeof BrainHistoryMessage.Type;
export const StudioMissionId = Schema.String.check(
  Schema.isUUID(),
  Schema.isMinLength(36),
  Schema.isMaxLength(36),
);
export const StudioMission = Schema.Struct({
  id: StudioMissionId,
  goal: text(4_000),
  steps: Schema.Array(
    Schema.Struct({
      title: text(90),
      thread: text(256),
      phase: text(64),
      task: text(8_000),
    }),
  ).check(Schema.isMaxLength(13)),
});
export type StudioMission = typeof StudioMission.Type;
const MissionSummary = Schema.Struct({
  id: StudioMissionId,
  goal: StudioMission.fields.goal,
  updated: text(30),
});
export const ProjectBrainInput = Schema.Union([
  BrainSyncInput,
  Schema.Struct({ ...target, action: Schema.Literal("missionList") }),
  Schema.Struct({ ...target, action: Schema.Literal("missionSave"), mission: StudioMission }),
  Schema.Struct({ ...target, action: Schema.Literal("missionRemove"), id: StudioMissionId }),
  Schema.Struct({
    ...target,
    action: Schema.Literal("history"),
    threadId: ThreadId,
    query: text(200),
    role: Schema.Literals(["all", "user", "assistant"]),
    page: NonNegativeInt.check(Schema.isLessThanOrEqualTo(200_000)),
  }),
  Schema.Struct({ ...target, action: Schema.Literal("clip"), clip: Clip }),
  Schema.Struct({ ...target, action: Schema.Literal("status"), includePins: Schema.Boolean }),
  Schema.Struct({ ...target, action: Schema.Literal("load") }),
  Schema.Struct({
    ...edit,
    action: Schema.Literal("connect"),
    connection: BrainConnection,
    copy: Schema.Boolean,
  }),
  Schema.Struct({ ...edit, action: Schema.Literal("tray"), tray: BrainTray }),
  Schema.Struct({ ...edit, action: Schema.Literal("forget"), folder: text(2048) }),
  Schema.Struct({ ...edit, action: Schema.Literal("unpin"), path: NotePath }),
  Schema.Struct({
    ...edit,
    action: Schema.Literal("save"),
    path: NotePath,
    previousPath: Schema.optionalKey(NotePath),
    body: text(BRAIN_NOTE_LIMIT),
    revision: Schema.NullOr(Revision),
    pinned: Schema.Boolean,
    share: Schema.optionalKey(Schema.Boolean),
  }),
  Schema.Struct({ ...edit, action: Schema.Literal("archive"), path: NotePath, revision: Revision }),
  Schema.Struct({ ...edit, action: Schema.Literal("restore"), path: NotePath }),
  Schema.Struct({
    ...edit,
    action: Schema.Literal("review"),
    threadId: Schema.NullOr(ThreadId),
    modelSelection: ModelSelection,
    notes: Schema.Array(Schema.Struct({ path: NotePath, revision: Revision })).check(
      Schema.isMaxLength(256),
    ),
    useChat: Schema.Boolean,
    useTray: Schema.Boolean,
    guidance: text(2000),
  }),
]);
export type ProjectBrainInput = typeof ProjectBrainInput.Type;
export type StudioMissionInput = Extract<
  ProjectBrainInput,
  { action: "missionList" | "missionSave" | "missionRemove" }
>;
export const ProjectBrainResult = Schema.Union([
  BrainSyncResult,
  Schema.Struct({
    action: Schema.Literal("missions"),
    missions: Schema.Array(MissionSummary).check(Schema.isMaxLength(32)),
  }),
  Schema.Struct({
    action: Schema.Literal("history"),
    title: text(140),
    page: NonNegativeInt,
    pages: NonNegativeInt,
    total: NonNegativeInt,
    matches: NonNegativeInt,
    missingBase: Schema.Boolean,
    messages: Schema.Array(BrainHistoryMessage).check(Schema.isMaxLength(BRAIN_HISTORY_PAGE_SIZE)),
  }),
  Schema.Struct({
    action: Schema.Literal("clip"),
    count: Schema.Number,
    duplicate: Schema.Boolean,
  }),
  Schema.Struct({ action: Schema.Literal("status"), status: BrainStatus }),
  Schema.Struct({ action: Schema.Literal("library"), library: BrainLibrary }),
  Schema.Struct({
    action: Schema.Literal("review"),
    summary: Schema.String,
    proposals: Schema.Array(BrainProposal),
  }),
]);
export type ProjectBrainResult = typeof ProjectBrainResult.Type;
export class ProjectBrainError extends Schema.TaggedError<ProjectBrainError>()(
  "ProjectBrainError",
  {
    detail: Schema.String,
  },
) {
  override get message() {
    return this.detail;
  }
}
