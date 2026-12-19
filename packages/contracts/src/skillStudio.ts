import * as Schema from "effect/Schema";
import { ThreadId, MessageId, ProjectId } from "./baseSchemas.ts";
import { ModelSelection } from "./modelSelection.ts";

const SkillScope = Schema.Literals(["project", "personal"]);
export type SkillScope = typeof SkillScope.Type;
const Name = Schema.String.check(Schema.isMaxLength(64));
const Description = Schema.String.check(Schema.isMaxLength(1024));
const Instructions = Schema.String.check(Schema.isMaxLength(48000));
const Location = { scope: SkillScope, name: Name };
const Target = { threadId: ThreadId };
const text = (size: number) => Schema.String.check(Schema.isMaxLength(size));
const Revision = text(64);
const ComposerTarget = {
  projectId: ProjectId,
  threadId: Schema.NullOr(ThreadId),
  modelSelection: ModelSelection,
};
export const ClarificationStyle = Schema.Literals([
  "balanced",
  "independent",
  "collaborative",
  "manual",
]);
export type ClarificationStyle = typeof ClarificationStyle.Type;

export const SkillLearning = Schema.Struct({
  mode: Schema.Literals(["static", "assisted"]),
  crossChat: Schema.optionalKey(Schema.Boolean),
  focus: text(1000),
  locked: Schema.Array(Instructions).check(Schema.isMaxLength(64)),
  clarification: Schema.NullOr(ClarificationStyle),
});
export type SkillLearning = typeof SkillLearning.Type;
export function skillParagraphs(instructions: string) {
  return instructions
    .replaceAll("\r\n", "\n")
    .split(/\n[ \t]*\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
export function retainsProtectedParagraphs(learning: SkillLearning, instructions: string) {
  if (learning.locked.length === 0) return true;
  const blocks = new Set(skillParagraphs(instructions));
  return (
    learning.locked.join("\n\n").length <= 48000 && learning.locked.every((s) => blocks.has(s))
  );
}
export const DEFAULT_SKILL_LEARNING: SkillLearning = {
  mode: "static",
  focus: "",
  locked: [],
  clarification: null,
};
export const SkillStudioState = Schema.Struct({
  version: Revision,
  learning: SkillLearning,
  hidden: Schema.Number,
  history: Schema.Array(Schema.Struct({ revision: Revision, savedAt: Schema.String })),
});
export type SkillStudioState = typeof SkillStudioState.Type;
const Example = Schema.Struct({
  id: MessageId,
  role: Schema.Literals(["user", "assistant"]),
  text: text(2200),
});
const ReviewContext = Schema.Struct({
  examples: Schema.Array(Example).check(Schema.isMaxLength(8)),
  notes: text(6400),
});
export type SkillReviewContext = typeof ReviewContext.Type;
const ReviewExample = {
  ...Target,
  reviewer: Schema.String,
  selection: Instructions,
  sourceRole: Schema.Literals(["user", "assistant"]),
  guidance: text(2000),
  context: ReviewContext,
};
export const SkillReview = Schema.Struct({
  decision: Schema.Literals(["change", "covered", "unchanged"]),
  reason: Schema.String,
  evidence: Schema.String,
  description: Schema.String,
  instructions: Schema.String,
});
export type SkillReview = typeof SkillReview.Type;
export const EnhancedPrompt = Schema.Struct({ prompt: Schema.String, question: Schema.String });
export type EnhancedPrompt = typeof EnhancedPrompt.Type;
const ComposerSkill = Schema.Struct({
  learningVersion: Schema.optionalKey(Revision),
  ...Location,
  instructions: Instructions,
  clarification: Schema.NullOr(ClarificationStyle),
});
export type ComposerSkill = typeof ComposerSkill.Type;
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
    revision: Schema.NullOr(Revision),
    version: Schema.optionalKey(Revision),
    learning: Schema.optionalKey(SkillLearning),
    hide: Schema.optionalKey(Schema.NullOr(Revision)),
  }),
  Schema.Struct({ ...Target, action: Schema.Literal("version"), ...Location, revision: Revision }),
  Schema.Struct({
    ...Target,
    action: Schema.Literal("preview"),
    messageId: MessageId,
    context: Schema.Boolean,
    projectNotes: Schema.Boolean,
  }),
  Schema.Struct({
    ...ReviewExample,
    action: Schema.Literal("review"),
    ...Location,
    revision: Revision,
    version: Revision,
  }),
  Schema.Struct({
    ...ReviewExample,
    action: Schema.Literal("reviewLocal"),
    name: text(80),
    instructions: text(5000),
    learning: SkillLearning,
  }),
  Schema.Struct({
    ...ComposerTarget,
    action: Schema.Literal("sources"),
    skills: Schema.Array(Schema.Struct({ name: Name, path: text(4096) })).check(
      Schema.isMaxLength(8),
    ),
  }),
  Schema.Struct({
    ...ComposerTarget,
    action: Schema.Literal("reviewPattern"),
    kind: Schema.Literals(["preference", "skill", "note"]),
    examples: Schema.Array(text(280)).check(Schema.isMinLength(2), Schema.isMaxLength(4)),
  }),
  Schema.Struct({
    ...ComposerTarget,
    action: Schema.Literal("enhance"),
    prompt: Instructions,
    sources: text(48000),
    clarification: ClarificationStyle,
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
  Schema.Struct({
    action: Schema.Literal("open"),
    skill: SkillDocument,
    state: Schema.optionalKey(SkillStudioState),
  }),
  Schema.Struct({
    action: Schema.Literal("save"),
    skill: SkillDocument,
    state: Schema.optionalKey(SkillStudioState),
    refreshed: Schema.Boolean,
  }),
  Schema.Struct({ action: Schema.Literal("version"), draft: SkillDraft }),
  Schema.Struct({ action: Schema.Literal("preview"), context: ReviewContext }),
  Schema.Struct({
    action: Schema.Literal("review"),
    review: Schema.NullOr(SkillReview),
    id: Revision,
  }),
  Schema.Struct({ action: Schema.Literal("sources"), skills: Schema.Array(ComposerSkill) }),
  Schema.Struct({
    action: Schema.Literal("reviewPattern"),
    instruction: Schema.NullOr(text(360)),
    reason: text(500),
  }),
  Schema.Struct({ action: Schema.Literal("enhance"), result: EnhancedPrompt }),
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
