// oxlint-disable effecttsgo/node-builtin-import -- Verify file identity and use an exclusive, same-directory staging file for shared writes.
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import {
  AddonGalleryError,
  DashboardAddon,
  type AddonGalleryInput,
  type AddonGalleryResult,
} from "@t3tools/contracts";
import { ServerConfig } from "../config.ts";

const MAX_ENTRIES = 120;
const MAX_BYTES = 1_000_000;
const Entry = Schema.Struct({
  id: Schema.String,
  owner: Schema.String,
  addon: DashboardAddon,
});
type Entry = typeof Entry.Type;
const decode = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Array(Entry).check(Schema.isMaxLength(MAX_ENTRIES))),
);
const failure = (detail: string) => new AddonGalleryError({ detail });
const valid = Schema.is(DashboardAddon);
const hash = (s: string) => NodeCrypto.createHash("sha256").update(s).digest("hex");
const pending = new Map<string, Promise<void>>();

async function read(file: string) {
  const stat = await NodeFSP.lstat(file).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  });
  if (!stat) return null;
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink > 1 || stat.size > MAX_BYTES)
    throw failure("Check the gallery file and its permissions.");
  const fd = await NodeFSP.open(file, "r");
  try {
    const current = await fd.stat();
    if (current.dev !== stat.dev || current.ino !== stat.ino || current.size !== stat.size)
      throw failure("The gallery changed. Refresh and retry.");
    const bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const part = await fd.read(bytes, offset, bytes.length - offset, offset);
      if (!part.bytesRead) throw failure("The gallery changed. Refresh and retry.");
      offset += part.bytesRead;
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } finally {
    await fd.close();
  }
}

async function save(file: string, previous: string | null, entries: readonly Entry[]) {
  const text = JSON.stringify(entries);
  if (entries.length > MAX_ENTRIES || Buffer.byteLength(text) > MAX_BYTES)
    throw failure("This server gallery is full. Unlist an old add-on first.");
  const staged = file + "." + NodeCrypto.randomUUID() + ".tmp";
  await NodeFSP.writeFile(staged, text, { flag: "wx", mode: 0o600 });
  try {
    if ((await read(file)) !== previous) throw failure("The gallery changed. Refresh and retry.");
    await NodeFSP.rename(staged, file);
  } finally {
    await NodeFSP.unlink(staged).catch(() => undefined);
  }
}

// Publications are immutable snapshots. No host path, session token, private
// draft, task progress or executable entry point is part of the public data.
export async function galleryRequest(
  stateDir: string,
  publisher: string,
  moderate: boolean,
  input: AddonGalleryInput,
): Promise<AddonGalleryResult> {
  const file = NodePath.join(stateDir, "addon-gallery.json");
  const owner = hash(publisher);
  const canUnlist = (entry: Entry) => entry.owner === owner || moderate;
  const previous = pending.get(file);
  const lock = Promise.withResolvers<void>();
  pending.set(file, lock.promise);
  try {
    if (previous) await previous;
    const raw = await read(file);
    let entries: readonly Entry[] = raw === null ? [] : decode(raw);
    if (input.action === "publish") {
      const addon = {
        kind: input.addon.kind,
        name: input.addon.name.trim(),
        description: input.addon.description.trim(),
        content: input.addon.content,
      };
      if (!valid(addon)) throw failure("Check the add-on name, description and content.");
      if (
        entries.some(
          (entry) =>
            entry.addon.kind === addon.kind &&
            entry.addon.name.toLowerCase() === addon.name.toLowerCase(),
        )
      )
        throw failure("This name is already listed. Choose a different name.");
      entries = [{ id: NodeCrypto.randomUUID(), owner, addon }, ...entries];
      await save(file, raw, entries);
    } else if (input.action === "unlist") {
      const target = entries.find((entry) => entry.id === input.id);
      if (!target || !canUnlist(target))
        throw failure("Only the publisher or a server administrator can unlist this add-on.");
      entries = entries.filter((entry) => entry.id !== input.id);
      await save(file, raw, entries);
    }
    return {
      entries: entries.map((entry) => ({
        id: entry.id,
        addon: entry.addon,
        canUnlist: canUnlist(entry),
      })),
    };
  } finally {
    lock.resolve();
    if (pending.get(file) === lock.promise) pending.delete(file);
  }
}

const knownError = Schema.is(AddonGalleryError);
export const make = Effect.fn("AddonGallery.make")(function* (
  sessionId: string,
  moderate: boolean,
) {
  const { stateDir } = yield* ServerConfig;
  return Effect.fn("AddonGallery.run")(function* (input: AddonGalleryInput) {
    return yield* Effect.tryPromise({
      try: () => galleryRequest(stateDir, sessionId, moderate, input),
      catch: (cause) =>
        knownError(cause)
          ? cause
          : failure("Cannot access this server’s gallery. Check the gallery file and permissions."),
    });
  });
});
