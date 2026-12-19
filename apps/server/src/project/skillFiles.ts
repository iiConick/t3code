// oxlint-disable effecttsgo/node-builtin-import -- Atomic exclusive links, file identity checks, lstat and byte hashes require the native filesystem boundary.
import * as NodeCrypto from "node:crypto";
import * as Schema from "effect/Schema";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import { withLockRetry } from "./fileLockRetry.ts";
import { isMap, parseDocument, stringify } from "yaml";
import type { SkillDocument, SkillScope, SkillStudioInput, SkillSummary } from "@t3tools/contracts";

class SkillFileError extends Schema.TaggedError<SkillFileError>()("SkillFileError", {
  detail: Schema.String,
}) {
  override get message() {
    return this.detail;
  }
}
export const isSkillFileError = Schema.is(SkillFileError);
const fail = (reason: string): never => {
  throw new SkillFileError({ detail: reason });
};
export function checkName(name: string) {
  if (
    name.length > 64 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) ||
    /^(con|aux|prn|nul|com[0-9]|lpt[0-9])$/.test(name)
  ) {
    fail("Use a short skill name with lowercase letters, digits and single hyphens.");
  }
}
const isMissing = (e: unknown) => e instanceof Error && "code" in e && e.code === "ENOENT";
const stat = (p: string) =>
  NodeFSP.lstat(p).catch((e: unknown) => {
    if (isMissing(e)) return null;
    throw e;
  });
export type SkillRoots = { project: string; personal: string };

// Only fixed skill directories are accessible. Never follow a skill or parent directory link.
async function folder(
  roots: SkillRoots,
  scope: SkillScope,
  name?: string,
  create = false,
  exclusive = false,
) {
  const base = scope === "project" ? roots.project : NodePath.dirname(roots.personal);
  if (!create && !(await stat(base))) return null;
  let current = await NodeFSP.realpath(base);
  for (const [index, part] of [
    scope === "project" ? ".agents" : NodePath.basename(roots.personal),
    "skills",
    ...(name ? [name] : []),
  ].entries()) {
    current = NodePath.join(current, part);
    if (create)
      await NodeFSP.mkdir(current).catch((e: unknown) => {
        if (
          (exclusive && index === 2) ||
          !(e instanceof Error && "code" in e && e.code === "EEXIST")
        )
          throw e;
      });
    const info = await stat(current);
    if (!info) return null;
    if (!info.isDirectory() || info.isSymbolicLink())
      fail("A skill folder is a link or is inaccessible.");
  }
  return current;
}
function documentOf(text: string, scope: SkillScope, name: string) {
  const front = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n/.exec(text);
  if (!front) return fail("This skill has no readable YAML header.");
  const doc = parseDocument(front[1]!, { uniqueKeys: true });
  const description = doc.get("description");
  const instructions = text
    .slice(front[0].length)
    .replace(/^\r?\n/, "")
    .replace(/\r?\n$/, "");
  if (
    doc.errors.length ||
    doc.warnings.length ||
    doc.get("name") !== name ||
    typeof description !== "string" ||
    description.length > 1024 ||
    instructions.length > 48000
  )
    return fail("This skill needs to be edited in its original file.");
  const skill: SkillDocument = {
    scope,
    name,
    description,
    instructions,
    revision: NodeCrypto.createHash("sha256").update(text).digest("hex"),
  };
  return { skill, doc, header: front[0] };
}
async function read(directory: string, scope: SkillScope, name: string) {
  const file = NodePath.join(directory, "SKILL.md");
  const info = await stat(file);
  if (!info) return null;
  if (!info.isFile() || info.nlink !== 1 || info.size > 256 * 1024)
    return fail("This file is linked or too large for the editor.");
  const handle = await NodeFSP.open(file, "r");
  try {
    const actual = await handle.stat();
    if (
      !actual.isFile() ||
      actual.ino !== info.ino ||
      actual.dev !== info.dev ||
      actual.nlink !== 1 ||
      actual.size !== info.size
    )
      return fail("The skill changed while opening it.");
    const bytes = Buffer.alloc(actual.size);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) return fail("The skill changed while reading it.");
      offset += bytesRead;
    }
    return documentOf(bytes.toString("utf8"), scope, name);
  } finally {
    await handle.close();
  }
}
// Only attach a small excerpt from known project documents. Do not follow links or read arbitrary paths.
export async function readProjectNotes(cwd: string) {
  const notes: Record<string, string> = {};
  for (const name of ["AGENTS.md", "README.md"]) {
    const file = NodePath.join(cwd, name);
    const info = await stat(file);
    if (!info?.isFile() || info.nlink !== 1) continue;
    const handle = await NodeFSP.open(file, "r");
    try {
      const opened = await handle.stat();
      if (
        !opened.isFile() ||
        opened.ino !== info.ino ||
        opened.dev !== info.dev ||
        opened.nlink !== 1
      )
        continue;
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(8192), 0, 8192, 0);
      const text = buffer.toString("utf8", 0, bytesRead).trim();
      if (text && !text.includes("\0")) notes[name] = text.slice(0, 3000);
    } finally {
      await handle.close();
    }
  }
  return notes;
}

export async function openSkill(
  roots: SkillRoots,
  scope: SkillScope,
  name: string,
  options?: { portableOnly: boolean },
) {
  checkName(name);
  const dir = await folder(roots, scope, name);
  if (!dir) return fail("Skill no longer exists. Refresh the library.");
  const result = await read(dir, scope, name);
  if (!result) return fail("Skill no longer exists. Refresh the library.");
  if (options?.portableOnly) {
    // Never silently drop bundled tools, reference files or custom front matter such as tool restrictions.
    const yaml = result.doc.contents;
    if (!isMap(yaml) || yaml.items.length !== 2) return fail("This skill has custom metadata.");
    for await (const entry of await NodeFSP.opendir(dir)) {
      if (entry.name !== "SKILL.md") return fail("This skill uses additional files.");
    }
  }
  return result.skill;
}
export async function* skillDocuments(
  roots: SkillRoots,
  options?: { portableOnly: boolean; scope?: SkillScope },
) {
  for (const scope of ["project", "personal"] as const) {
    if (options?.scope && options.scope !== scope) continue;
    const dir = await folder(roots, scope);
    if (!dir) continue;
    const names: string[] = [];
    let count = 0;
    for await (const entry of await NodeFSP.opendir(dir)) {
      if (options?.portableOnly && ++count > 256) {
        yield null;
        break;
      }
      if (entry.isDirectory() && !entry.name.startsWith(".")) names.push(entry.name);
    }
    for (const name of names.sort((a, b) => a.localeCompare(b))) {
      try {
        yield await openSkill(roots, scope, name, options);
      } catch (e) {
        if (!(isSkillFileError(e) || isMissing(e))) throw e;
        yield null;
      }
    }
  }
}
export async function listSkills(roots: SkillRoots) {
  const skills: SkillSummary[] = [];
  for await (const skill of skillDocuments(roots)) {
    if (!skill) continue;
    const { name, scope, description } = skill;
    skills.push({ name, scope, description });
  }
  return skills;
}

export async function saveSkill(
  roots: SkillRoots,
  input: Omit<Extract<SkillStudioInput, { action: "save" }>, "threadId">,
  options?: {
    newDirectory?: boolean;
    beforeWrite?: (previous: SkillDocument | null) => Promise<() => Promise<void>>;
  },
) {
  const { scope, name, revision, instructions } = input;
  checkName(name);
  const description = input.description.trim();
  if (
    !description ||
    !instructions.trim() ||
    description.length > 1024 ||
    instructions.length > 48000 ||
    (description + instructions).includes("\0")
  )
    return fail("Add a description and instructions within the editor limits.");
  const directory = await folder(roots, scope, name, revision === null, options?.newDirectory);
  if (!directory) return fail("The original skill folder is missing. Reload the library.");
  const dest = NodePath.join(directory, "SKILL.md");
  const temp = NodePath.join(directory, "." + NodeCrypto.randomUUID() + ".tmp");
  const lock = NodePath.join(directory, ".t3-skill.lock");
  const handle = await NodeFSP.open(lock, "wx", 0o600).catch(() =>
    fail("Cannot lock this skill. Check permissions or wait for the other save."),
  );
  try {
    const existing = await read(directory, scope, name);
    if ((existing?.skill.revision ?? null) !== revision) {
      return fail(
        revision === null
          ? "A skill with that name already exists. Open it to edit or choose a different name."
          : "The skill changed on disk. Copy your edits and reopen it before saving.",
      );
    }
    // Keep unrelated front matter, comments, scripts and references intact on update.
    let header = existing?.header;
    if (!existing) header = "---\n" + stringify({ name, description }, { lineWidth: 0 }) + "---\n";
    else if (existing.skill.description !== description) {
      existing.doc.set("description", description);
      header = "---\n" + existing.doc.toString({ lineWidth: 0 }) + "---\n";
    }
    if (
      existing &&
      existing.skill.description === description &&
      existing.skill.instructions === instructions
    ) {
      // Changing a learning preference must not rewrite a portable skill or trigger file sync.
      await options?.beforeWrite?.(existing.skill);
      return existing.skill;
    }
    const source = header + "\n" + instructions + "\n";
    const value = documentOf(source, scope, name);
    await NodeFSP.writeFile(temp, source, { flag: "wx", mode: 0o600 });
    let rollback: (() => Promise<void>) | undefined;
    try {
      rollback = await options?.beforeWrite?.(existing?.skill ?? null);
      if (!existing) {
        // Some cloud or network drives reject hard links. Keep exclusive creation on those filesystems too.
        await NodeFSP.link(temp, dest).catch(async (e: unknown) => {
          if (!(
            e instanceof Error &&
            "code" in e &&
            ["EPERM", "ENOTSUP", "EOPNOTSUPP", "ENOSYS", "EXDEV"].includes(String(e.code))
          ))
            throw e;
          await NodeFSP.copyFile(temp, dest, NodeFSP.constants.COPYFILE_EXCL);
        });
      } else {
        await withLockRetry(async () => {
          if ((await read(directory, scope, name))?.skill.revision !== revision)
            return fail("Skill changed on disk. Reopen it before saving.");
          await NodeFSP.rename(temp, dest);
        });
      }
    } catch (cause) {
      await rollback?.();
      throw cause;
    } finally {
      await NodeFSP.unlink(temp).catch(() => undefined);
    }
    return value.skill;
  } finally {
    await handle.close();
    await NodeFSP.unlink(lock);
  }
}
