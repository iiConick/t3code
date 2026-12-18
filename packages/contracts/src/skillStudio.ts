import * as Schema from "effect/Schema";
import { ThreadId, MessageId } from "./baseSchemas.ts";

const SkillScope = Schema.Literals(["project", "personal"]);
export type SkillScope = typeof SkillScope.Type;
const Name = Schema.String.check(Schema.isMaxLength(64));
const Description = Schema.String.check(Schema.isMaxLength(1024));
const Instructions = Schema.String.check(Schema.isMaxLength(48000));
const Location = { scope: SkillScope, name: Name };
const Target = { threadId: ThreadId };
export const SkillDraft = Schema.Struct({
  description: Schema.String,
  instructions: Schema.String,
});
export type SkillDraft = typeof SkillDraft.Type;
export const SkillSummary = Schema.Struct({ ...Location, description: Description });
export type SkillSummary = typeof SkillSummary.Type;
export const SkillDocument = Schema.Struct({
  ...SkillSummary.fields,
  instructions: Instructions,
  revision: Schema.String,
});
export type SkillDocument = typeof SkillDocument.Type;
export const SkillStudioInput = Schema.Union([
  Schema.Struct({ ...Target, action: Schema.Literal("list") }),
  Schema.Struct({ ...Target, action: Schema.Literal("open"), ...Location }),
  Schema.Struct({
    ...Target,
    action: Schema.Literal("save"),
    ...Location,
    description: Description,
    instructions: Instructions,
    revision: Schema.NullOr(Schema.String.check(Schema.isMaxLength(64))),
  }),
  Schema.Struct({
    ...Target,
    action: Schema.Literal("draft"),
    ...Location,
    selection: Schema.String.check(Schema.isMaxLength(48000)),
    messageId: Schema.NullOr(MessageId),
    sourceRole: Schema.NullOr(Schema.Literals(["user", "assistant"])),
    context: Schema.Boolean,
    projectNotes: Schema.Boolean,
    guidance: Schema.String.check(Schema.isMaxLength(2000)),
    description: Description,
    instructions: Instructions,
  }),
]);
export type SkillStudioInput = typeof SkillStudioInput.Type;
export const SkillStudioResult = Schema.Union([
  Schema.Struct({ action: Schema.Literal("list"), items: Schema.Array(SkillSummary) }),
  Schema.Struct({ action: Schema.Literal("open"), skill: SkillDocument }),
  Schema.Struct({
    action: Schema.Literal("save"),
    skill: SkillDocument,
    refreshed: Schema.Boolean,
  }),
  Schema.Struct({ action: Schema.Literal("draft"), draft: SkillDraft }),
]);
export type SkillStudioResult = typeof SkillStudioResult.Type;
export class SkillStudioError extends Schema.TaggedError<SkillStudioError>()("SkillStudioError", {
  detail: Schema.String,
}) {
  override get message() {
    return this.detail;
  }
}
