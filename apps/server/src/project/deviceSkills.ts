// oxlint-disable effecttsgo/node-builtin-import -- Hash portable documents and exclusively create private, inert recovery files alongside device state.
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { stringify } from "yaml";
import { PortableSkill, type SkillDocument, SYNC_SKILLS_BYTES } from "@t3tools/contracts";
import { checkSkill } from "./brainSync.ts";
import type { DeviceProject } from "./deviceChats.ts";
import type { DeviceIO, Head } from "./deviceStore.ts";
import { openSkill, saveSkill, skillDocuments, type SkillRoots } from "./skillFiles.ts";

type Library = { id: string; scope: PortableSkill["scope"]; roots: SkillRoots };
const hash = (value: unknown) =>
  NodeCrypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const skillKey = (library: Library, name: string) => library.id + "-" + hash(name);
const portable = Schema.decodeUnknownOption(PortableSkill);
const localOnly = "Bundled, custom, sensitive or unsupported skills stayed local.";
const budgetWarning = "Some skills exceeded the sync size or count limit.";

function libraries(projects: readonly DeviceProject[], fallback: string) {
  const result: Library[] = [];
  const seen = new Set<string>();
  const add = (scope: Library["scope"], key: string, roots: SkillRoots) => {
    const path = roots[scope];
    if (!NodePath.isAbsolute(path)) return;
    const normalized = NodePath.resolve(path);
    const identity = scope + ":" + (NodePath.sep === "\\" ? normalized.toLowerCase() : normalized);
    if (seen.has(identity)) return;
    seen.add(identity);
    result.push({ scope, id: hash([scope, key]).slice(0, 32), roots });
  };
  // A custom provider home is only paired through its project. Never mix it into the default home.
  add("personal", "", { project: "", personal: fallback });
  for (const { key, root, personal } of [...projects].sort((a, b) => a.key.localeCompare(b.key))) {
    const roots = { project: root, personal };
    add("project", key, roots);
    add("personal", key, roots);
  }
  return result;
}

function validate(raw: unknown) {
  const skill = Option.getOrUndefined(portable(raw, { onExcessProperty: "error" }));
  if (!skill || skill.description !== skill.description.trim()) return null;
  try {
    checkSkill(skill);
    return skill;
  } catch {
    return null;
  }
}

// No recovery copy is a live skill. Keep exact instruction text and a reusable YAML header.
async function archive(io: DeviceIO, library: Library, skill: PortableSkill) {
  const dir = NodePath.join(io.stateDir, "skill-conflicts");
  await NodeFSP.mkdir(dir, { mode: 0o700 }).catch((e: unknown) => {
    if (!(e instanceof Error && "code" in e && e.code === "EEXIST")) throw e;
  });
  const info = await NodeFSP.lstat(dir);
  if (!info.isDirectory() || info.isSymbolicLink()) return false;
  const { scope, name, description, instructions } = skill;
  const path = NodePath.join(
    dir,
    [scope, name, library.id.slice(0, 12), hash(skill).slice(0, 24)].join("-") + ".txt",
  );
  const text =
    "---\n" + stringify({ name, description }, { lineWidth: 0 }) + "---\n\n" + instructions + "\n";
  try {
    await NodeFSP.writeFile(path, text, { flag: "wx", mode: 0o600 });
    return true;
  } catch (e) {
    if (!(e instanceof Error && "code" in e && e.code === "EEXIST")) throw e;
    const old = await NodeFSP.lstat(path);
    return (
      old.isFile() &&
      old.nlink === 1 &&
      old.size === Buffer.byteLength(text) &&
      (await NodeFSP.readFile(path, "utf8")) === text
    );
  }
}

async function reconcile(
  io: DeviceIO,
  library: Library,
  key: string,
  heads: readonly Head[],
  local: SkillDocument | null,
  charge: (raw: unknown) => boolean,
) {
  const baseKey = "skills:" + key;
  const conflictKey = "skills:conflict:" + key;
  const base = io.local[baseKey];
  const ours =
    local &&
    validate({
      scope: local.scope,
      name: local.name,
      description: local.description.trim(),
      instructions: local.instructions,
    });
  if (local && !ours) return io.skip(localOnly);
  const digest = ours ? hash(ours) : "";
  const unique = new Map(heads.map((head) => [head.hash, head]));
  const remember = (value: string) => {
    io.local[baseKey] = value;
    delete io.local[conflictKey];
  };
  if (ours && unique.size === 1 && unique.has(digest)) return remember(digest);
  const versions = [...unique.keys()].sort();
  const marker = hash(versions) + ":";
  const previous = io.local[conflictKey];

  // A peer can only update the exact version we last saw. A user edit after a conflict
  // can choose a version only if all previously archived remote versions are still current.
  if (
    ours &&
    (!unique.size ||
      (unique.size === 1 && base === versions[0]) ||
      (previous?.startsWith(marker) && previous !== marker + digest))
  ) {
    const saved = await io.put("skill", key, ours, heads);
    return remember(saved.hash);
  }
  if (!local && base && unique.size === 1 && base === versions[0]) return; // Respect a local removal.
  const copies = new Map<string, PortableSkill>();
  if (ours) copies.set(digest, ours);
  for (const [version, head] of unique) {
    if (copies.has(version)) continue;
    const raw = await io.read(head).catch((cause: unknown) => {
      charge(null);
      throw cause;
    });
    if (!charge(raw)) return;
    const body = validate(raw);
    if (
      !body ||
      body.scope !== library.scope ||
      skillKey(library, body.name) !== key ||
      hash(body) !== version
    ) {
      return io.skip("An invalid or sensitive shared skill was ignored.");
    }
    copies.set(version, body);
  }
  const incoming = versions[0];
  if (incoming && unique.size === 1 && (local ? digest === base : !base)) {
    const body = copies.get(incoming)!;
    // Exclusive new directories protect opaque bundles. Revision checks protect in-flight edits.
    if (local) await openSkill(library.roots, library.scope, local.name, { portableOnly: true });
    await saveSkill(
      library.roots,
      { ...body, action: "save", revision: local?.revision ?? null },
      { newDirectory: !local },
    );
    return remember(incoming);
  }
  for (const body of copies.values()) {
    if (!(await archive(io, library, body)))
      return io.skip("Skill conflict. Recovery copies could not be saved safely.");
  }
  io.local[conflictKey] = marker + digest;
  io.skip(
    "Skill conflict. Review the .txt copies in skill-conflicts in local sync data, then edit the original to choose a version.",
  );
}

export async function syncDeviceSkills(
  io: DeviceIO,
  projects: readonly DeviceProject[],
  fallbackPersonal: string,
): Promise<void> {
  const targets = libraries(projects, fallbackPersonal);
  const groups = new Map(targets.map(({ id }) => [id, new Map<string, Head[]>()]));
  for (const head of io.list("skill")) {
    const pending = groups.get(head.key.slice(0, 32));
    if (!pending || head.key[32] !== "-") continue;
    const group = pending.get(head.key) ?? [];
    group.push(head);
    pending.set(head.key, group);
  }
  let remaining = 512;
  let bytes = 8 * SYNC_SKILLS_BYTES;
  const charge = (raw: unknown) => {
    bytes -= Buffer.byteLength(JSON.stringify(raw) ?? "");
    if (--remaining < 0 || bytes < 0) {
      io.skip(budgetWarning);
      return false;
    }
    return true;
  };
  for (const library of targets) {
    const pending = groups.get(library.id)!;
    const sync = async (key: string, local: SkillDocument | null) => {
      const heads = pending.get(key) ?? [];
      pending.delete(key);
      try {
        await reconcile(io, library, key, heads, local, charge);
      } catch {
        io.skip("A skill could not be synced safely. Check for existing folders or local edits.");
      }
    };
    try {
      for await (const local of skillDocuments(library.roots, {
        portableOnly: true,
        scope: library.scope,
      })) {
        if (!charge(local)) return;
        if (!local) io.skip(localOnly);
        else await sync(skillKey(library, local.name), local);
        if (remaining < 0 || bytes < 0) return;
      }
    } catch {
      io.skip("A skill library could not be read safely.");
      continue;
    }
    for (const key of pending.keys()) {
      await sync(key, null);
      if (remaining < 0 || bytes < 0) return;
    }
  }
}
