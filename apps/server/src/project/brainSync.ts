import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import {
  BrainSyncSnapshot,
  PortableSkill,
  PortableSyncData,
  ProjectBrainError,
  SYNC_DATA_BYTES,
  SYNC_SKILLS_BYTES,
  type BrainSyncInput,
  type BrainSyncResult,
} from "@t3tools/contracts";
import { checkName, saveSkill, skillDocuments, type SkillRoots } from "./skillFiles.ts";

const fail = (detail: string): never => {
  throw new ProjectBrainError({ detail });
};
const decoded = Schema.decodeUnknownOption(BrainSyncSnapshot);
const portable = Schema.decodeUnknownOption(Schema.fromJsonString(PortableSyncData));
const isSkill = Schema.is(PortableSkill);
export const isSnapshotId = Schema.is(BrainSyncSnapshot.fields.id);
export const credential =
  /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|\b(?:sk-|sk_live_|rk_live_|gh[pousr]_|github_pat_|glpat-|xox[abprs]-|xapp-|npm_|hf_|AIza|AKIA|ASIA)[A-Za-z0-9_-]{12,}|\beyJ[\w-]+\.[\w-]+\.[\w-]+|\b[a-z][\w+.-]{0,31}:\/\/[^/\s:@]+:[^/\s@]+@|\b(?:Bearer|Basic)\s+[\w.+/-]{12,}|(?:\b|_)(?:api[_ -]?key|access[_ -]?token|refresh[_ -]?token|client[_ -]?secret|password|private[_ -]?key|auth[_ -]?token)["']?\s*[:=]\s*["']?[\w+./=-]{8,}/i;

function checkText(value: string) {
  if (credential.test(value)) fail("Remove credential-like text before sharing this snapshot.");
}
const key = ({ scope, name }: Pick<PortableSkill, "scope" | "name">) => scope + ":" + name;
export function checkSkill(skill: PortableSkill) {
  checkName(skill.name);
  checkText(skill.name);
  checkText(skill.description);
  checkText(skill.instructions);
}

export function validateSnapshot(raw: unknown) {
  const value = Option.getOrUndefined(decoded(raw, { onExcessProperty: "error" }));
  if (
    !value ||
    !Option.exists(
      DateTime.make(value.updated),
      (time) => DateTime.formatIso(time) === value.updated,
    )
  )
    return fail("Invalid snapshot.");
  checkText(value.label);
  if (
    Buffer.byteLength(value.data) > SYNC_DATA_BYTES ||
    Buffer.byteLength(JSON.stringify(value.skills)) > SYNC_SKILLS_BYTES
  )
    return fail("Keep dashboards and workflows under 1 MB and skills under 1 MB.");
  if (value.data) {
    const data = Option.getOrUndefined(portable(value.data, { onExcessProperty: "error" }));
    if (!data || (!data.boards.length && !data.workflows.length && !data.addons.length))
      return fail("Choose a supported dashboard, workflow or add-on.");
    // Inspect decoded strings, including escaped JSON characters, then store only the portable schema.
    const clean = JSON.stringify(data, (_key, field: unknown) => {
      if (typeof field === "string") checkText(field);
      return field;
    });
    if (clean !== value.data) return validateSkills({ ...value, data: clean });
  }
  return validateSkills(value);
}

function validateSkills(value: BrainSyncSnapshot) {
  if (!value.data && !value.skills.length) return fail("Select at least one item to share.");
  if (new Set(value.skills.map(key)).size !== value.skills.length)
    return fail("Select each skill once.");
  for (const skill of value.skills) checkSkill(skill);
  return value;
}

export async function availableSkills(roots: SkillRoots): Promise<BrainSyncResult> {
  const skills: PortableSkill[] = [];
  let size = 2;
  let skipped = 0;
  for await (const item of skillDocuments(roots, { portableOnly: true })) {
    if (!item || skills.length >= 64) {
      skipped++;
      continue;
    }
    const { scope, name, description, instructions } = item;
    const skill = { scope, name, description, instructions };
    const bytes = Buffer.byteLength(JSON.stringify(skill)) + 1;
    if (size + bytes > SYNC_SKILLS_BYTES || !isSkill(skill)) {
      skipped++;
      continue;
    }
    try {
      checkSkill(skill);
    } catch {
      skipped++;
      continue;
    }
    size += bytes;
    skills.push(skill);
  }
  return { action: "syncSkills", skills, skipped };
}

export async function installSkills(
  roots: SkillRoots,
  snapshot: BrainSyncSnapshot,
  selected: Extract<BrainSyncInput, { action: "syncInstall" }>["selected"],
): Promise<BrainSyncResult> {
  const requested = new Set(selected.map(key));
  const chosen = snapshot.skills.filter((skill) => requested.has(key(skill)));
  if (!chosen.length || chosen.length !== selected.length)
    return fail("Select each skill from this snapshot once.");
  let added = 0;
  for (const skill of chosen) {
    try {
      await saveSkill(roots, { ...skill, action: "save", revision: null }, { newDirectory: true });
      added++;
    } catch {
      // Existing folders, conflicting writes and missing access leave the original untouched.
    }
  }
  return { action: "syncInstall", added, skipped: chosen.length - added };
}
