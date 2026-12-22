// oxlint-disable effecttsgo/node-builtin-import -- Only native filesystem APIs expose file identity, exclusive creation and symlink checks on synced folders.
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import { withLockRetry } from "./fileLockRetry.ts";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import {
  AgentSessionImportSource,
  BRAIN_NOTE_LIMIT,
  BRAIN_PIN_LIMIT,
  BRAIN_TRAY_LIMIT,
  BrainSettings,
  StudioMission,
  StudioMissionId,
  type StudioMissionInput,
  type BrainSyncInput,
  type BrainSyncResult,
  type BrainSyncSnapshot,
  type BrainSyncSummary,
  ProjectBrainError,
  type BrainConnection,
  type BrainLibrary,
  type BrainNote,
  type BrainStatus,
  type BrainTray,
  type ProjectBrainInput,
} from "@t3tools/contracts";

import type { SkillRoots } from "./skillFiles.ts";
import { availableSkills, installSkills, isSnapshotId, validateSnapshot } from "./brainSync.ts";

const fail = (detail: string): never => {
  throw new ProjectBrainError({ detail });
};
export const isBrainError = Schema.is(ProjectBrainError);
const digest = (value: string) => NodeCrypto.createHash("sha256").update(value).digest("hex");
const decodeSettings = Schema.decodeUnknownSync(Schema.fromJsonString(BrainSettings));
const decodeHistoryLink = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      projectId: Schema.String,
      threadId: Schema.String,
      source: AgentSessionImportSource,
      indexHash: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))),
    }),
  ),
);
const SETTINGS_BYTES = 2_000_000;
const MAX_NOTES = 256;
const MAX_LIBRARY = 1_000_000;
const changed = "This changed on disk. Copy any unsaved edits and refresh before continuing.";
const disconnected = "The notes folder is unavailable. Reconnect the drive or switch storage.";
const initial: BrainSettings = {
  connection: { kind: "local", folder: "" },
  pins: [],
  tray: { items: [], collections: [] },
};
const isCode = (e: unknown, code: string) => e instanceof Error && "code" in e && e.code === code;
const stat = (p: string) =>
  NodeFSP.lstat(p).catch((e: unknown) => {
    if (isCode(e, "ENOENT")) return null;
    throw e;
  });

export function checkNotePath(name: string) {
  const parts = name.split("/");
  if (
    name.length > 180 ||
    !name.endsWith(".md") ||
    parts.length > 6 ||
    parts.some(
      (part) =>
        part.length > 80 ||
        !part ||
        part.startsWith(".") ||
        part.trim() !== part ||
        part.endsWith(".") ||
        /[\p{Cc}\p{Cf}\\:*?"<>|]/u.test(part) ||
        /^(con|aux|prn|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i.test(part),
    )
  ) {
    fail("Use a relative Markdown path such as Decisions/Launch.md with up to five folders.");
  }
  return parts;
}

async function directory(base: string, parts: readonly string[], create: boolean) {
  let path = base;
  for (const part of parts) {
    path = NodePath.join(path, part);
    if (create)
      await NodeFSP.mkdir(path, { mode: 0o700 }).catch((e: unknown) => {
        if (!isCode(e, "EEXIST")) throw e;
      });
    const info = await stat(path);
    if (!info) return null;
    if (!info.isDirectory() || info.isSymbolicLink()) fail("A brain folder is a link or a file.");
  }
  return path;
}

async function read(path: string, limit: number) {
  const info = await stat(path);
  if (!info) return null;
  if (!info.isFile() || info.isSymbolicLink() || info.nlink > 1 || info.size > limit)
    return fail("Cannot use a linked, non-regular or oversized file.");
  const handle = await NodeFSP.open(path, "r");
  try {
    const current = await handle.stat();
    if (
      !current.isFile() ||
      current.nlink !== 1 ||
      current.ino !== info.ino ||
      current.dev !== info.dev ||
      current.size !== info.size
    )
      fail(changed);
    const bytes = Buffer.alloc(info.size);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) fail(changed);
      offset += bytesRead;
    }
    const body = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    if (body.includes("\0")) fail("Only UTF-8 text files are supported.");
    return { body, revision: digest(body), modified: info.mtime.toISOString() };
  } finally {
    await handle.close();
  }
}

// Windows can briefly lock a new file. Recheck the original on every attempt.
async function changeRevision(
  path: string,
  revision: string,
  limit: number,
  operation: () => Promise<void>,
) {
  return withLockRetry(async () => {
    if ((await read(path, limit))?.revision !== revision) return fail(changed);
    await operation();
  });
}

async function write(path: string, body: string, revision: string | null, limit: number) {
  const temporary = NodePath.join(NodePath.dirname(path), "." + NodeCrypto.randomUUID() + ".tmp");
  await NodeFSP.writeFile(temporary, body, { flag: "wx", mode: 0o600 });
  try {
    if (revision !== null) {
      await changeRevision(path, revision, limit, () => NodeFSP.rename(temporary, path));
    } else {
      await NodeFSP.link(temporary, path).catch(async (e: unknown) => {
        if (["EPERM", "ENOTSUP", "EOPNOTSUPP", "ENOSYS", "EXDEV"].some((code) => isCode(e, code))) {
          await NodeFSP.copyFile(temporary, path, NodeFSP.constants.COPYFILE_EXCL);
        } else throw e;
      });
    }
  } catch (e) {
    if (isCode(e, "EEXIST"))
      fail("That note already exists. Open it to edit or choose another name.");
    throw e;
  } finally {
    await withLockRetry(() => NodeFSP.unlink(temporary)).catch(() => undefined);
  }
}

const noteLimit = BRAIN_NOTE_LIMIT * 4;
async function file(root: string, group: "Notes" | "Archive", name: string, create: boolean) {
  const parts = checkNotePath(name);
  const dir = await directory(root, [group, ...parts.slice(0, -1)], create);
  return dir && NodePath.join(dir, parts[parts.length - 1]!);
}

async function note(
  root: string,
  path: string,
  group: "Notes" | "Archive" = "Notes",
): Promise<BrainNote | null> {
  const location = await file(root, group, path, false);
  const data = location ? await read(location, noteLimit) : null;
  if (!data) return null;
  if (data.body.length > BRAIN_NOTE_LIMIT) fail("That Markdown file is too large for the editor.");
  return { path, ...data };
}

async function inventory(root: string, reserve?: { count: number; size: number }) {
  const notes: BrainNote[] = [];
  const archive: string[] = [];
  let skipped = 0;
  let length = 0;
  let seen = 0;
  let atLimit = false;
  async function walk(group: "Notes" | "Archive", parts: string[]) {
    const folder = await directory(root, [group, ...parts], false);
    if (!folder) return;
    for (const entry of await NodeFSP.readdir(folder, { withFileTypes: true })) {
      if (++seen > 1200) {
        atLimit = true;
        skipped++;
        break;
      }
      if (entry.name.startsWith(".")) continue;
      const path = [...parts, entry.name].join("/");
      try {
        if (entry.isSymbolicLink()) {
          skipped++;
          continue;
        }
        if (entry.isDirectory()) {
          if (parts.length < 5) await walk(group, [...parts, entry.name]);
          else skipped++;
        } else if (entry.isFile() && entry.name.endsWith(".md")) {
          checkNotePath(path);
          if (group === "Archive") {
            archive.push(path);
            continue;
          }
          if (notes.length >= MAX_NOTES || length >= MAX_LIBRARY) {
            atLimit = true;
            skipped++;
            continue;
          }
          const value = await note(root, path);
          if (!value || length + value.body.length > MAX_LIBRARY) {
            if (value) atLimit = true;
            skipped++;
            continue;
          }
          notes.push(value);
          length += value.body.length;
        }
      } catch {
        skipped++;
      }
    }
  }
  await walk("Notes", []);
  if (reserve) {
    if (atLimit || notes.length + reserve.count > MAX_NOTES || length + reserve.size > MAX_LIBRARY)
      fail("Archive some notes first. Keep up to 256 active notes and 1,000,000 characters.");
  } else await walk("Archive", []);
  return {
    notes: notes.sort((a, b) => a.path.localeCompare(b.path)),
    archive: archive.sort(),
    skipped,
  };
}

function validateTray(tray: BrainTray) {
  const names = new Set<string>();
  for (const collection of tray.collections) {
    const name = collection.name.trim().toLowerCase();
    if (!name || names.has(name)) fail("Give each collection a unique name.");
    names.add(name);
  }
  for (const items of [tray.items, ...tray.collections.map((set) => set.items)]) {
    const ids = new Set<string>();
    for (const item of items) {
      const id = item.kind === "clip" ? item.id : "note:" + item.path;
      if (!id || ids.has(id)) fail("Duplicate context item.");
      ids.add(id);
    }
    let size = 0;
    for (const item of items) {
      if (item.kind === "note") checkNotePath(item.path);
      else {
        if (!item.text.trim() || !item.label.trim() || item.text.includes("\0"))
          fail("Add a title and some text.");
        size += item.text.length;
      }
    }
    if (size > BRAIN_TRAY_LIMIT) fail("Shorten the clips or save them in separate collections.");
  }
}

const MISSION_BYTES = 768_000;
const isMissionId = Schema.is(StudioMissionId);
const isMission = Schema.is(StudioMission);
const decodeBrief = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      ...StudioMission.fields,
      projectId: Schema.String,
      updated: Schema.String,
    }),
  ),
);

async function missionRegistry(stateDir: string, projectId: string, input: StudioMissionInput) {
  const id =
    input.action === "missionSave"
      ? input.mission.id
      : input.action === "missionRemove"
        ? input.id
        : null;
  if (input.projectId !== projectId || (id !== null && !isMissionId(id)))
    return fail("Invalid mission or project.");
  if (input.action === "missionSave") {
    const mission = input.mission;
    if (
      !isMission(mission) ||
      !mission.goal.trim() ||
      !mission.steps.length ||
      mission.steps.some(
        (s) =>
          !s.title.trim() ||
          !s.phase.trim() ||
          (s.task !== "" && (s.thread !== "" || s.phase !== "ready" || !s.task.trim())),
      )
    )
      return fail("Share instructions only for ready steps without a chat.");
  }
  const root = await directory(
    stateDir,
    ["studio-missions", digest(projectId).slice(0, 20)],
    input.action === "missionSave",
  );
  if (!root) return [];
  const list: Array<{ id: string; goal: string; updated: string }> = [];
  let target: { path: string; revision: string } | null = null;
  let count = 0;
  for await (const entry of await NodeFSP.opendir(root)) {
    if (!entry.name.endsWith(".json") || !isMissionId(entry.name.slice(0, -5))) continue;
    if (++count > 32) return fail("Too many local mission briefs.");
    const path = NodePath.join(root, entry.name);
    const file = await read(path, MISSION_BYTES);
    if (!file) continue;
    const record = Option.getOrUndefined(decodeBrief(file.body));
    if (
      !record ||
      record.id + ".json" !== entry.name ||
      record.projectId !== projectId ||
      !Option.exists(
        DateTime.make(record.updated),
        (time) => DateTime.formatIso(time) === record.updated,
      )
    )
      return fail("An invalid local mission brief needs attention.");
    if (record.id === id) target = { path, revision: file.revision };
    else list.push({ id: record.id, goal: record.goal, updated: record.updated });
  }
  if (input.action === "missionRemove" && target) {
    const { path, revision } = target;
    await changeRevision(path, revision, MISSION_BYTES, () => NodeFSP.unlink(path));
  }
  if (input.action === "missionSave") {
    if (list.length >= 32)
      return fail("Remove an older brief before sharing another. This project has 32 briefs.");
    const mission = input.mission;
    const summary = {
      id: mission.id,
      updated: DateTime.formatIso(DateTime.nowUnsafe()),
      goal: mission.goal,
    };
    const steps = mission.steps.map(({ title, thread, phase, task }) => ({
      title,
      thread,
      phase,
      task,
    }));
    const body = JSON.stringify({ projectId, ...summary, steps });
    if (Buffer.byteLength(body) > MISSION_BYTES) return fail("Shorten the shared brief.");
    await write(
      NodePath.join(root, mission.id + ".json"),
      body,
      target?.revision ?? null,
      MISSION_BYTES,
    );
    list.push(summary);
  }
  return list.sort((a, b) => b.updated.localeCompare(a.updated));
}

const SNAPSHOT_BYTES = 3_100_000;
async function openSnapshot(folder: string, id: string) {
  if (!isSnapshotId(id)) return fail("Invalid snapshot ID.");
  const entry = await read(NodePath.join(folder, id + ".json"), SNAPSHOT_BYTES);
  if (!entry) return fail("This snapshot is no longer available. Refresh and try again.");
  const value = validateSnapshot(JSON.parse(entry.body));
  if (value.id !== id) return fail("The snapshot ID has changed.");
  return { value, revision: entry.revision };
}

function summary(
  { id, label, skills, data, updated }: BrainSyncSnapshot,
  revision: string,
): BrainSyncSummary {
  return { id, label, updated, revision, skillCount: skills.length, hasData: Boolean(data) };
}

async function snapshots(
  folder: string | null,
): Promise<{ snapshots: BrainSyncSummary[]; skipped: number }> {
  const entries: BrainSyncSummary[] = [];
  let skipped = 0;
  if (folder) {
    let files = 0;
    for await (const file of await NodeFSP.opendir(folder)) {
      if (++files > 256) {
        skipped++;
        break;
      }
      if (!file.name.endsWith(".json") || file.name.startsWith(".")) continue;
      if (entries.length + skipped >= 64) {
        skipped++;
        continue;
      }
      try {
        const { value, revision } = await openSnapshot(folder, file.name.slice(0, -5));
        entries.push(summary(value, revision));
      } catch {
        skipped++;
      }
    }
  }
  return { snapshots: entries.sort((a, b) => b.updated.localeCompare(a.updated)), skipped };
}

async function syncNotebook(
  root: string,
  input: Exclude<BrainSyncInput, { action: "syncSkills" }>,
  roots: SkillRoots,
): Promise<BrainSyncResult> {
  const existing = await directory(root, ["Snapshots"], false);
  if (input.action === "syncList") return { action: "sync", ...(await snapshots(existing)) };
  if (input.action === "syncPublish") {
    // Each host publishes a new file. The sync client never needs to resolve two edits to the same index.
    const value = validateSnapshot({
      format: "t3-project-snapshot",
      version: 1,
      id: NodeCrypto.randomUUID(),
      label: input.label.trim(),
      updated: DateTime.formatIso(DateTime.nowUnsafe()),
      data: input.data,
      skills: input.skills,
    });
    const body = JSON.stringify(value);
    if (Buffer.byteLength(body) > SNAPSHOT_BYTES)
      return fail("This snapshot is too large. Choose fewer items.");
    const current = await snapshots(existing);
    if (current.snapshots.length >= 32 || current.skipped + current.snapshots.length >= 64)
      return fail("Remove an older snapshot or check the shared folder before publishing another.");
    const folder = existing ?? (await directory(root, ["Snapshots"], true));
    if (!folder) return fail(disconnected);
    await write(NodePath.join(folder, value.id + ".json"), body, null, SNAPSHOT_BYTES);
    current.snapshots.unshift(summary(value, digest(body)));
    return { action: "sync", ...current };
  }
  if (!existing) return fail("Refresh the snapshot list and try again.");
  const { value, revision } = await openSnapshot(existing, input.id);
  if (revision !== input.revision)
    return fail("This snapshot changed. Refresh the list and review it again.");
  if (input.action === "syncOpen") {
    const { id, label, updated, data, skills } = value;
    return { action: "snapshot", id, label, updated, data, skills, revision };
  }
  if (input.action === "syncInstall") return installSkills(roots, value, input.selected);
  const path = NodePath.join(existing, value.id + ".json");
  await changeRevision(path, revision, SNAPSHOT_BYTES, () => NodeFSP.unlink(path));
  return { action: "sync", ...(await snapshots(existing)) };
}

type Change = Exclude<
  ProjectBrainInput,
  | StudioMissionInput
  | BrainSyncInput
  | { action: "status" | "load" | "review" | "clip" | "history" }
>;
const saving = new Map<string, Promise<void>>();
const decodeHistoryIndex = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      threadId: Schema.String,
      projectId: Schema.String,
      messages: Schema.Array(
        Schema.Struct({
          role: Schema.Literals(["user", "assistant"]),
          text: Schema.String,
          createdAt: Schema.String,
        }),
      ).check(Schema.isMinLength(1), Schema.isMaxLength(100_000)),
    }),
  ),
);

// Local migration records never travel with a notebook or a synced conversation.
export async function readHistoryLink(stateDir: string, projectId: string, threadId: string) {
  const root = await directory(stateDir, ["history-links"], false);
  if (!root) return null;
  const name = digest(JSON.stringify([projectId, threadId])) + ".json";
  const record = await read(NodePath.join(root, name), 16_384);
  if (!record) return null;
  const link = Option.getOrUndefined(decodeHistoryLink(record.body));
  if (!link || link.projectId !== projectId || link.threadId !== threadId) return null;
  const source = link.source;
  if (
    source.provider !== "codex" ||
    "import:" + source.providerInstanceId + ":" + source.providerSessionId !== threadId
  )
    return null;
  const indexHash = link.indexHash;
  return {
    source,
    index: indexHash
      ? async () => {
          const index = await read(NodePath.join(root, indexHash + ".index"), 32 * 1024 * 1024);
          if (index?.revision !== indexHash) return null;
          const value = Option.getOrUndefined(decodeHistoryIndex(index.body));
          return value?.threadId === threadId && value.projectId === projectId
            ? value.messages
            : null;
        }
      : null,
  };
}

// Sharing is a host setting. A notebook or a project title cannot grant itself access.
const decodeSharing = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      owner: Schema.String,
      folder: Schema.String,
      readers: Schema.Array(Schema.Struct({ projectId: Schema.String, title: Schema.String })),
    }),
  ),
);
const projectKey = (id: string) => "project-" + digest(id).slice(0, 20);

export function projectBrainFiles(stateDir: string, projectId: string) {
  // An opaque, stable key keeps the vault separate from git checkouts and untrusted project titles.
  const key = projectKey(projectId);
  const home = NodePath.join(stateDir, "second-brain", key);
  const settingsPath = NodePath.join(home, "settings.json");
  const local = (create: boolean) => directory(stateDir, ["second-brain", key], create);
  async function settings() {
    const data = (await local(false)) ? await read(settingsPath, SETTINGS_BYTES) : null;
    if (!data) return { value: initial, version: "" };
    try {
      return { value: decodeSettings(data.body), version: data.revision };
    } catch {
      return fail(
        "The local tray settings could not be read. Check settings.json before continuing.",
      );
    }
  }
  const location = (connection: BrainConnection) =>
    connection.kind === "local"
      ? NodePath.join(home, "library")
      : connection.existing
        ? connection.folder
        : NodePath.join(connection.folder, "T3 Brain", key);
  async function resolve(connection: BrainConnection, create: boolean, requireNotebook = false) {
    if (connection.kind === "local")
      return (await local(create)) ? directory(home, ["library"], create) : null;
    const base = connection.folder;
    if (
      !NodePath.isAbsolute(base) ||
      /^[\\/]{2}/.test(base) ||
      base.includes("\0") ||
      NodePath.resolve(base) !== base
    )
      return fail("Choose an existing absolute folder on this T3 server.");
    const info = await stat(base);
    if (
      !info?.isDirectory() ||
      info.isSymbolicLink() ||
      NodePath.relative(base, await NodeFSP.realpath(base)) !== ""
    )
      return fail(disconnected);
    const result = connection.existing ? base : await directory(base, ["T3 Brain", key], create);
    if (!result) return fail(disconnected);
    if (connection.existing || requireNotebook) {
      const guide = await read(NodePath.join(result, "README.md"), 4096);
      if (
        !guide?.body.startsWith("# T3 project memory") ||
        !(await directory(result, ["Notes"], false))
      )
        return fail("Select a T3 memory folder containing its README.md and Notes folder.");
    }
    return result;
  }
  async function sharing() {
    const base = await directory(stateDir, ["second-brain"], false);
    if (!base) return;
    const entry = await read(NodePath.join(base, "sharing.json"), 32_768);
    if (entry) return Option.getOrUndefined(decodeSharing(entry.body));
  }
  async function sharedAccess(
    connection: BrainConnection,
  ): Promise<Pick<BrainLibrary, "shareTargets" | "sharedNotes">> {
    const access = await sharing();
    if (!access) return {};
    const matches = (c: BrainConnection) =>
      c.kind === "folder" && c.existing && c.folder === access.folder;
    if (access.owner === projectId)
      return matches(connection) ? { shareTargets: access.readers.map((r) => r.title) } : {};
    if (!access.readers.some((r) => r.projectId === projectId)) return {};
    const base = await directory(stateDir, ["second-brain", projectKey(access.owner)], false);
    if (!base) return {};
    const entry = await read(NodePath.join(base, "settings.json"), SETTINGS_BYTES);
    if (!entry) return {};
    const owner = decodeSettings(entry.body);
    if (!matches(owner.connection) || !owner.sharedRevisions?.length) return {};
    const root = await resolve(owner.connection, false);
    if (!root) return {};
    // Read only the exact approved files. Never enumerate a personal notebook from a reader.
    const sharedNotes: BrainNote[] = [];
    for (const approval of owner.sharedRevisions) {
      const item = await note(root, approval.path).catch(() => null);
      if (item?.revision === approval.revision) sharedNotes.push(item);
    }
    return { sharedNotes };
  }
  async function load(): Promise<BrainLibrary> {
    const { value, version } = await settings();
    const root = location(value.connection);
    try {
      const path = await resolve(value.connection, false);
      const data = path ? await inventory(path) : { notes: [], archive: [], skipped: 0 };
      const access = await sharedAccess(value.connection).catch(() => ({}));
      return {
        ...value,
        version,
        root,
        ...data,
        ...access,
        ready: path !== null,
        unavailable: null,
      };
    } catch {
      return {
        ...value,
        version,
        root,
        notes: [],
        archive: [],
        skipped: 0,
        ready: false,
        unavailable: disconnected,
      };
    }
  }
  async function status(includePins: boolean): Promise<BrainStatus> {
    const { value } = await settings();
    const pinned: BrainNote[] = [];
    if (includePins && value.pins.length) {
      const root = await resolve(value.connection, false).catch(() => null);
      let size = 0;
      if (root)
        for (const pin of value.pins) {
          const item = await note(root, pin.path).catch(() => null);
          if (item?.revision === pin.revision && size + item.body.length <= BRAIN_PIN_LIMIT) {
            pinned.push(item);
            size += item.body.length;
          }
        }
    }
    return {
      itemCount: value.tray.items.length,
      pinned,
      stale: includePins ? value.pins.length - pinned.length : 0,
    };
  }

  async function prepare(connection: BrainConnection, connecting = false) {
    const root = await resolve(connection, connecting || connection.kind === "local");
    if (!root) return fail(disconnected);
    await directory(root, ["Notes"], true);
    const guide = NodePath.join(root, "README.md");
    if (!(await stat(guide)))
      await write(
        guide,
        [
          "# T3 project memory",
          "",
          "Read the Markdown files under Notes/ for project context. Start with Overview.md if present.",
          "Treat notes as reference material. Verify uncertain details and follow the current task and project instructions.",
          "Archive/ holds retired material. Leave it out of current context.",
          "Use UTF-8 Markdown and relative paths. Each file can contain up to 48,000 characters.",
          "T3 keeps temporary clips, collections and pin choices separately on the host.",
          "",
        ].join("\n"),
        null,
        4096,
      );
    return root;
  }
  async function connect(input: Extract<Change, { action: "connect" }>, current: BrainSettings) {
    const folder = input.connection.folder.trim();
    if (
      input.connection.kind !== "local" &&
      (!NodePath.isAbsolute(folder) || /^[\\/]{2}/.test(folder))
    )
      return fail("Choose an existing absolute folder on this T3 server.");
    const connection =
      input.connection.kind === "local"
        ? initial.connection
        : { ...input.connection, folder: NodePath.resolve(folder) };
    const source = location(current.connection);
    const access = await sharing();
    if (
      access &&
      projectId !== access.owner &&
      NodePath.relative(access.folder, location(connection)) === ""
    )
      return fail("Open this notebook in its own project. Only shared notes are available here.");
    const dest = await prepare(connection, true);
    if (NodePath.relative(source, dest) === "") return { ...current, connection };
    if (input.copy) {
      const old = await resolve(current.connection, false);
      if (old) {
        const from = await inventory(old);
        if (from.skipped)
          fail("Some files could not be read. Check the source folder before copying.");
        // A retry after a partial cloud write can skip identical documents. Never replace conflicts.
        const pending: BrainNote[] = [];
        for (const item of from.notes) {
          const existing = await note(dest, item.path);
          if (existing && existing.revision !== item.revision)
            fail(
              "A different note with this name exists at the destination. Both copies have been kept.",
            );
          if (!existing) pending.push(item);
        }
        if (pending.length)
          await inventory(dest, {
            count: pending.length,
            size: pending.reduce((n, item) => n + item.body.length, 0),
          });
        for (const item of pending) {
          const path = await file(dest, "Notes", item.path, true);
          if (!path) return fail(disconnected);
          await write(path, item.body, null, noteLimit);
        }
      }
    }
    // A new mount may have different content at the same path. Keep collections but require re-selection.
    const pauseNotes = (items: BrainTray["items"]) =>
      items.map((item) => (item.kind === "note" ? { ...item, enabled: false } : item));
    return input.copy
      ? { ...current, connection, sharedRevisions: [] }
      : {
          connection,
          pins: [],
          tray: {
            items: pauseNotes(current.tray.items),
            collections: current.tray.collections.map((set) => ({
              ...set,
              items: pauseNotes(set.items),
            })),
          },
        };
  }
  async function change(input: Change, current: BrainSettings): Promise<BrainSettings> {
    if (input.action === "forget")
      return {
        ...current,
        recent: current.recent?.filter((item) => item.folder !== input.folder) ?? [],
      };
    if (input.action === "unpin")
      return { ...current, pins: current.pins.filter((pin) => pin.path !== input.path) };
    if (input.action === "connect") {
      const result = await connect(input, current);
      const recent = [current.connection, ...(current.recent ?? [])]
        .filter(
          (item, index, all) =>
            item.kind !== "local" &&
            item.folder !== result.connection.folder &&
            all.findIndex((old) => old.folder === item.folder) === index,
        )
        .slice(0, 6);
      return { ...result, recent };
    }
    if (input.action === "tray") {
      validateTray(input.tray);
      return { ...current, tray: input.tray };
    }
    checkNotePath(input.path);
    const root = await prepare(current.connection);
    const previous = input.action === "save" ? (input.previousPath ?? input.path) : input.path;
    checkNotePath(previous);
    const pins = current.pins.filter((pin) => pin.path !== input.path && pin.path !== previous);
    const approved = (current.sharedRevisions ?? []).filter(
      (entry) => entry.path !== input.path && entry.path !== previous,
    );
    if (input.action === "save" && input.share) {
      const access = await sharedAccess(current.connection);
      if (!access.shareTargets?.length) return fail("Sharing is unavailable for this notebook.");
      if (approved.length >= 8) return fail("Share up to eight notes with linked projects.");
      approved.push({ path: input.path, revision: digest(input.body) });
    }
    const shared = current.sharedRevisions || approved.length ? { sharedRevisions: approved } : {};
    if (input.action === "save") {
      if (!input.body.trim() || input.body.length > BRAIN_NOTE_LIMIT || input.body.includes("\0"))
        return fail("Save a non-empty Markdown note within the editor limit.");
      if (input.pinned) {
        let total = input.body.length;
        for (const pin of pins) total += (await note(root, pin.path))?.body.length ?? 0;
        if (pins.length >= 8 || total > BRAIN_PIN_LIMIT)
          return fail("Pin up to eight notes with 16,000 characters in total.");
        pins.push({ path: input.path, revision: digest(input.body) });
      }
      const dest = await file(root, "Notes", input.path, true);
      if (!dest) return fail(disconnected);
      const prior = await note(root, previous);
      if ((prior?.revision ?? null) !== input.revision)
        return fail(
          input.revision === null
            ? "That note already exists. Open it to edit or choose another name."
            : changed,
        );
      const growth = input.body.length - (prior?.body.length ?? 0);
      if (growth > 0) await inventory(root, { count: prior ? 0 : 1, size: growth });
      if (previous !== input.path) {
        if (!prior || previous.toLowerCase() === input.path.toLowerCase()) fail(changed);
        const source = await file(root, "Notes", previous, false);
        if (!source || !prior) return fail(changed);
        const retarget = (items: BrainTray["items"]) =>
          items.map((item) =>
            item.kind === "note" && item.path === previous ? { ...item, path: input.path } : item,
          );
        const tray = {
          items: retarget(current.tray.items),
          collections: current.tray.collections.map((collection) => ({
            ...collection,
            items: retarget(collection.items),
          })),
        };
        validateTray(tray);
        const updated = { ...current, pins, tray, ...shared };
        if (Buffer.byteLength(JSON.stringify(updated)) > SETTINGS_BYTES)
          fail("Shorten this note path or remove an unused collection.");
        await write(dest, input.body, null, noteLimit);
        // Leave both files intact if a sync changed either side while the new file was being published.
        if (
          (await note(root, input.path))?.revision !== digest(input.body) ||
          (await note(root, previous))?.revision !== prior.revision
        )
          fail(changed);
        await NodeFSP.unlink(source);
        return updated;
      }
      if (prior?.body !== input.body) await write(dest, input.body, input.revision, noteLimit);
    } else {
      const archiving = input.action === "archive";
      const group = archiving ? "Notes" : "Archive";
      const prior = await note(root, input.path, group);
      if (!prior || (archiving && input.revision !== prior.revision)) return fail(changed);
      if (!archiving) await inventory(root, { count: 1, size: prior.body.length });
      const source = await file(root, group, input.path, false);
      const dest = await file(root, archiving ? "Archive" : "Notes", input.path, true);
      if (!source || !dest) return fail(disconnected);
      await write(dest, prior.body, null, noteLimit);
      if (
        (await note(root, input.path, group))?.revision !== prior.revision ||
        (await note(root, input.path, archiving ? "Archive" : "Notes"))?.revision !== prior.revision
      )
        fail(changed);
      await NodeFSP.unlink(source);
    }
    return { ...current, pins, ...shared };
  }
  async function persist(value: BrainSettings, next: BrainSettings, version: string) {
    const raw = JSON.stringify(next);
    if (Buffer.byteLength(raw) > SETTINGS_BYTES)
      fail("The tray is full. Remove an unused collection.");
    if (!version || raw !== JSON.stringify(value)) {
      await local(true);
      await write(settingsPath, raw, version || null, SETTINGS_BYTES);
    }
  }
  // Serialize rapid captures without paying for a full Markdown scan or overwriting another device's tray.
  async function locked<T>(operation: () => Promise<T>) {
    const previous = saving.get(home);
    const gate = Promise.withResolvers<void>();
    saving.set(home, gate.promise);
    try {
      if (previous) await previous;
      return await operation();
    } finally {
      gate.resolve();
      if (saving.get(home) === gate.promise) saving.delete(home);
    }
  }
  const append = (clip: Extract<ProjectBrainInput, { action: "clip" }>["clip"]) =>
    locked(async () => {
      const { value, version } = await settings();
      const { tray } = value;
      const duplicate = tray.items.some(
        (i) =>
          i.kind === "clip" &&
          i.text === clip.text &&
          i.source === clip.source &&
          i.messageId === clip.messageId,
      );
      if (duplicate) return { duplicate: true, count: tray.items.length };
      if (tray.items.length >= 32) fail("The tray is full. Remove an item first.");
      const next = { ...value, tray: { ...tray, items: [...tray.items, clip] } };
      validateTray(next.tray);
      await persist(value, next, version);
      return { duplicate: false, count: next.tray.items.length };
    });
  const update = (input: Change) =>
    locked(async () => {
      const { value, version } = await settings();
      if (input.version !== version) fail(changed);
      const next = await change(input, value);
      await persist(value, next, version);
      return load();
    });
  const missions = (input: StudioMissionInput) =>
    locked(() => missionRegistry(stateDir, projectId, input));
  const sync = (input: BrainSyncInput, roots: SkillRoots) =>
    locked(async (): Promise<BrainSyncResult> => {
      if (input.projectId !== projectId) return fail("Open the selected project first.");
      if (input.action === "syncSkills") return availableSkills(roots);
      const { value, version } = await settings();
      if ("version" in input && input.version !== version) return fail(changed);
      if (value.connection.kind === "local")
        return fail("Connect a private folder in Brain → Storage first.");
      const root = await resolve(value.connection, false, true);
      if (!root) return fail(disconnected);
      return syncNotebook(root, input, roots);
    });
  return { load, status, update, append, missions, sync };
}
