// oxlint-disable effecttsgo/node-builtin-import -- Only native filesystem APIs expose file identity, exclusive creation and symlink checks on synced folders.
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as Schema from "effect/Schema";
import {
  BRAIN_NOTE_LIMIT,
  BRAIN_PIN_LIMIT,
  BRAIN_TRAY_LIMIT,
  BrainSettings,
  ProjectBrainError,
  type BrainConnection,
  type BrainLibrary,
  type BrainNote,
  type BrainStatus,
  type BrainTray,
  type ProjectBrainInput,
} from "@t3tools/contracts";

const fail = (detail: string): never => {
  throw new ProjectBrainError({ detail });
};
export const isBrainError = Schema.is(ProjectBrainError);
const digest = (value: string) => NodeCrypto.createHash("sha256").update(value).digest("hex");
const decodeSettings = Schema.decodeUnknownSync(Schema.fromJsonString(BrainSettings));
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
    if (current.ino !== info.ino || current.dev !== info.dev || current.size !== info.size)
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

async function write(path: string, body: string, revision: string | null, limit: number) {
  const temporary = NodePath.join(NodePath.dirname(path), "." + NodeCrypto.randomUUID() + ".tmp");
  await NodeFSP.writeFile(temporary, body, { flag: "wx", mode: 0o600 });
  try {
    if (revision !== null) {
      if ((await read(path, limit))?.revision !== revision) fail(changed);
      await NodeFSP.rename(temporary, path);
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
    await NodeFSP.unlink(temporary).catch(() => undefined);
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

type Change = Exclude<ProjectBrainInput, { action: "status" | "load" | "review" | "clip" }>;
const saving = new Map<string, Promise<void>>();
export function projectBrainFiles(stateDir: string, projectId: string) {
  // An opaque, stable key keeps the vault separate from git checkouts and untrusted project titles.
  const key = "project-" + digest(projectId).slice(0, 20);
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
  async function resolve(connection: BrainConnection, create: boolean) {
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
    if (connection.existing) {
      const guide = await read(NodePath.join(base, "README.md"), 4096);
      if (
        !guide?.body.startsWith("# T3 project memory") ||
        !(await directory(base, ["Notes"], false))
      )
        return fail("Select a T3 memory folder containing its README.md and Notes folder.");
      return base;
    }
    const result = await directory(base, ["T3 Brain", key], create);
    if (!result) return fail(disconnected);
    return result;
  }
  async function load(): Promise<BrainLibrary> {
    const { value, version } = await settings();
    const root = location(value.connection);
    try {
      const path = await resolve(value.connection, false);
      const data = path ? await inventory(path) : { notes: [], archive: [], skipped: 0 };
      return { ...value, version, root, ...data, ready: path !== null, unavailable: null };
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
      ? { ...current, connection }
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
        const updated = { ...current, pins, tray };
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
    return { ...current, pins };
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
  return { load, status, update, append };
}
