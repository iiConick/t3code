// oxlint-disable effecttsgo/node-builtin-import -- Store private snapshots under the server state directory while the native skill file lock is held.
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as Schema from "effect/Schema";
import * as DateTime from "effect/DateTime";
import {
  DEFAULT_SKILL_LEARNING,
  SkillLearning,
  SkillStudioError,
  type SkillDraft,
  type SkillScope,
  type SkillStudioInput,
  type SkillStudioState,
} from "@t3tools/contracts";
import { saveSkill, type SkillRoots } from "./skillFiles.ts";
import { withLockRetry } from "./fileLockRetry.ts";

const Stored = Schema.Struct({
  version: Schema.String,
  learning: SkillLearning,
  hidden: Schema.Array(Schema.String),
  history: Schema.Array(
    Schema.Struct({
      revision: Schema.String,
      savedAt: Schema.String,
      description: Schema.String,
      instructions: Schema.String,
    }),
  ),
});
type Stored = typeof Stored.Type;
type Save = Extract<SkillStudioInput, { action: "save" }>;
const decode = Schema.decodeUnknownSync(Schema.fromJsonString(Stored));
const empty: Stored = { version: "", learning: DEFAULT_SKILL_LEARNING, hidden: [], history: [] };
const digest = (text: string) => NodeCrypto.createHash("sha256").update(text).digest("hex");
const missing = (cause: unknown) =>
  cause instanceof Error && "code" in cause && cause.code === "ENOENT";
const error = (detail: string) => new SkillStudioError({ detail });

function location(stateDir: string, roots: SkillRoots, scope: SkillScope, name: string) {
  const root = NodePath.resolve(roots[scope]);
  const key = NodePath.sep === "\\" ? root.toLowerCase() : root;
  return NodePath.join(
    stateDir,
    "skill-studio",
    digest(JSON.stringify([key, scope, name])) + ".json",
  );
}

async function load(file: string): Promise<Stored> {
  const info = await NodeFSP.lstat(file).catch((cause: unknown) => {
    if (missing(cause)) return null;
    throw cause;
  });
  if (!info) return empty;
  if (!info.isFile() || info.nlink !== 1 || info.size > 8 * 1024 * 1024)
    throw error("Cannot open this skill’s private history.");
  return decode(await NodeFSP.readFile(file, "utf8"));
}

async function write(file: string, data: Stored) {
  await NodeFSP.mkdir(NodePath.dirname(file), { recursive: true, mode: 0o700 });
  const temp = file + "." + NodeCrypto.randomUUID();
  await NodeFSP.writeFile(temp, JSON.stringify(data), { flag: "wx", mode: 0o600 });
  try {
    await withLockRetry(() => NodeFSP.rename(temp, file));
  } finally {
    await NodeFSP.unlink(temp).catch(() => undefined);
  }
}

export function skillState(data: Stored): SkillStudioState {
  return {
    version: data.version,
    learning: data.learning,
    hidden: data.hidden.length,
    history: data.history.map(({ revision, savedAt }) => ({ revision, savedAt })),
  };
}

export function readSkillState(
  stateDir: string,
  roots: SkillRoots,
  scope: SkillScope,
  name: string,
) {
  return load(location(stateDir, roots, scope, name));
}

export function reviewId(before: SkillDraft, after: SkillDraft) {
  const lines = (draft: SkillDraft) =>
    [draft.description, ...draft.instructions.split(/\r?\n/)]
      .map((line) => line.trim())
      .filter(Boolean);
  const oldLines = new Set(lines(before));
  const newLines = new Set(lines(after));
  const added = Array.from(newLines).filter((line) => !oldLines.has(line));
  const removed = Array.from(oldLines).filter((line) => !newLines.has(line));
  // Changing the rationale or an unrelated paragraph must not revive the same hidden edit.
  return digest(JSON.stringify(added.length || removed.length ? [added, removed] : lines(after)));
}

export function checkLocked(learning: SkillLearning, instructions: string) {
  const blocks = new Set(
    instructions
      .replaceAll("\r\n", "\n")
      .split(/\n[ \t]*\n+/)
      .map((s) => s.trim()),
  );
  if (
    learning.locked.join("\n\n").length > 48000 ||
    learning.locked.some((s) => !s || !blocks.has(s))
  )
    throw error(
      "A protected paragraph changed. Restore its text or unlock it and save before editing.",
    );
}

export async function saveStudioSkill(stateDir: string, roots: SkillRoots, input: Save) {
  const file = location(stateDir, roots, input.scope, input.name);
  let state = empty;
  const skill = await saveSkill(roots, input, {
    beforeWrite: async (previous) => {
      const stored = await load(file);
      const prior = previous ? stored : empty;
      if (input.version !== undefined && input.version !== prior.version)
        throw error(
          "Learning settings or history changed. Reopen the skill and compare before saving.",
        );
      if ((input.learning || input.hide !== undefined) && input.version === undefined)
        throw error("Open the current version before changing learning settings.");
      const learning = input.learning ?? prior.learning;
      const changed =
        previous &&
        (previous.instructions !== input.instructions ||
          previous.description !== input.description.trim());
      if (changed) checkLocked(prior.learning, input.instructions);
      checkLocked(learning, input.instructions);
      const hidden =
        input.hide === null
          ? []
          : input.hide
            ? Array.from(new Set([...prior.hidden, input.hide]))
            : prior.hidden;
      const history = changed
        ? [
            {
              description: previous.description,
              instructions: previous.instructions,
              revision: previous.revision,
              savedAt: DateTime.formatIso(DateTime.nowUnsafe()),
            },
            ...prior.history.filter(
              (item) =>
                item.revision !== previous.revision &&
                (item.description !== input.description.trim() ||
                  item.instructions !== input.instructions),
            ),
          ].slice(0, 20)
        : prior.history;
      state = { version: NodeCrypto.randomUUID(), learning, hidden, history };
      await write(file, state);
      return async () => {
        if (stored === empty) await NodeFSP.unlink(file);
        else await write(file, stored);
      };
    },
  });
  return { skill, state: skillState(state) };
}
