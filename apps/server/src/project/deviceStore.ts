// oxlint-disable effecttsgo/node-builtin-import -- AES-GCM, private file modes, no-follow checks and exclusive publication require Node's filesystem and crypto APIs.
import { withLockRetry } from "./fileLockRetry.ts";
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeZlib from "node:zlib";
import * as NodeUtil from "node:util";
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";
import { DeviceSyncError } from "@t3tools/contracts";

export type Head = { kind: string; key: string; hash: string; device: string; stamp: string };
export type DeviceIO = {
  device: string;
  space: string;
  stateDir: string;
  list: (kind: string) => readonly Head[];
  read: (head: Head) => Promise<unknown>;
  put: (kind: string, key: string, body: unknown, parents: readonly Head[]) => Promise<Head>;
  local: Record<string, string>;
  skip: (reason: string) => void;
};
const pack = NodeUtil.promisify(NodeZlib.gzip);
const unpack = NodeUtil.promisify(NodeZlib.gunzip);
const digest = (value: string | Buffer) =>
  NodeCrypto.createHash("sha256").update(value).digest("hex");
const bad = (detail: string): never => {
  throw new DeviceSyncError({ detail });
};
const invalid =
  "The sync files changed or haven’t arrived yet. Wait for the folder to finish syncing and retry.";
const uuid = Schema.String.check(Schema.isUUID());
const id = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9-]{1,100}$/));
const hex = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/));
const counter = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const clock = Schema.Record(uuid, counter);
const row = Schema.Struct({
  kind: id,
  key: id,
  hash: hex,
  device: uuid,
  stamp: Schema.String,
  vector: clock,
});
type Row = typeof row.Type;
const indexSchema = Schema.Struct({
  device: uuid,
  counter,
  rows: Schema.Array(row).check(Schema.isMaxLength(30000)),
});
type Index = typeof indexSchema.Type;
const configSchema = Schema.Struct({
  space: uuid,
  device: uuid,
  folder: Schema.String,
  secret: Schema.String.check(Schema.isPattern(/^[\w-]{43}$/)),
  profile: Schema.String,
  enabled: Schema.Boolean,
  skills: Schema.Boolean,
  dashboards: Schema.Boolean,
});
export type Binding = typeof configSchema.Type;
const stateSchema = Schema.Struct({
  local: Schema.Record(Schema.String, Schema.String),
  index: indexSchema,
  others: Schema.Array(indexSchema).check(Schema.isMaxLength(15)),
  last: Schema.String,
  warnings: Schema.Array(Schema.String),
});
type State = typeof stateSchema.Type;
const maxBody = 32 * 1024 * 1024;
const maxState = 96 * 1024 * 1024;
const missing = (e: unknown) => e instanceof Error && "code" in e && e.code === "ENOENT";
const stat = (path: string) =>
  NodeFSP.lstat(path, { bigint: true }).catch((error: unknown) => {
    if (missing(error)) return null;
    throw error;
  });
const localFolder = (dir: string) => NodePath.join(dir, "device-sync-v1");
const bindingFile = (dir: string) => NodePath.join(localFolder(dir), "connection.json");
const ledgerFile = (dir: string, config: Binding) =>
  NodePath.join(localFolder(dir), config.space + ".state");
const isId = Schema.is(id);
const issue =
  "Choose a real private folder outside the app profile. Links and shared profile databases are not supported.";
async function directory(path: string, create = false) {
  if (create)
    await NodeFSP.mkdir(path, { mode: 0o700 }).catch((error: unknown) => {
      if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
    });
  const info = await stat(path);
  if (!info?.isDirectory() || info.isSymbolicLink()) return bad(issue);
  return NodeFSP.realpath(path);
}
async function read(path: string, limit: number, scope: "local" | "workspace" = "local") {
  const info = await stat(path);
  if (!info) return null;
  // Google Drive for desktop reports zero links for streamed files on Windows.
  // Only authenticated workspace records may use that representation. Profile files stay strict.
  const streamed =
    scope === "workspace" &&
    NodePath.sep === "\\" &&
    info.nlink === 0n &&
    info.dev !== 0n &&
    info.ino !== 0n;
  if (!info.isFile() || (!streamed && info.nlink !== 1n) || info.size > limit) return bad(invalid);
  const matches = (entry: typeof info | null) =>
    entry?.isFile() &&
    entry.nlink === info.nlink &&
    entry.dev === info.dev &&
    entry.ino === info.ino &&
    entry.size === info.size;
  const handle = await NodeFSP.open(path, "r");
  try {
    if (!matches(await handle.stat({ bigint: true }))) return bad(invalid);
    const data = Buffer.alloc(Number(info.size));
    let offset = 0;
    while (offset < data.length) {
      const { bytesRead } = await handle.read(data, offset, data.length - offset, offset);
      if (!bytesRead) return bad(invalid);
      offset += bytesRead;
    }
    if (streamed && !matches(await stat(path))) return bad(invalid);
    return data;
  } finally {
    await handle.close();
  }
}
async function write(path: string, bytes: Buffer, exclusive = false) {
  // Exclusive markers cannot overwrite an existing pairing. Some cloud drives lack hard links.
  if (exclusive) {
    const fd = await NodeFSP.open(path, "wx", 0o600);
    try {
      await fd.writeFile(bytes);
      await fd.sync();
    } finally {
      await fd.close();
    }
    return;
  }
  // Publish mutable records by rename so readers never see a partial manifest.
  const temp = path + "." + NodeCrypto.randomUUID() + ".part";
  const fd = await NodeFSP.open(temp, "wx", 0o600);
  try {
    try {
      await fd.writeFile(bytes);
      await fd.sync();
    } finally {
      await fd.close();
    }
    await withLockRetry(() => NodeFSP.rename(temp, path));
  } finally {
    await NodeFSP.unlink(temp).catch((error: unknown) => {
      if (!missing(error)) throw error;
    });
  }
}
function key(config: Binding) {
  return Buffer.from(config.secret, "base64url");
}
const proof = (config: Binding, context: string) =>
  NodeCrypto.createHmac("sha256", key(config))
    .update(config.space + "|" + context)
    .digest("hex");
async function seal(config: Binding, context: string, plaintext: Buffer) {
  const nonce = NodeCrypto.randomBytes(12);
  const cipher = NodeCrypto.createCipheriv("aes-256-gcm", key(config), nonce);
  cipher.setAAD(Buffer.from(config.space + "|" + context));
  const payload = await pack(plaintext, { level: 3 });
  return Buffer.concat([nonce, cipher.update(payload), cipher.final(), cipher.getAuthTag()]);
}
async function open(config: Binding, context: string, bytes: Buffer | null, limit = maxBody) {
  if (!bytes || bytes.length < 28) return bad(invalid);
  try {
    const cipher = NodeCrypto.createDecipheriv("aes-256-gcm", key(config), bytes.subarray(0, 12));
    cipher.setAAD(Buffer.from(config.space + "|" + context));
    cipher.setAuthTag(bytes.subarray(-16));
    const data = Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]);
    return await unpack(data, { maxOutputLength: limit });
  } catch {
    return bad(invalid);
  }
}
function parse<T>(data: Buffer, valid: (a: unknown) => a is T) {
  let value: unknown;
  try {
    value = JSON.parse(data.toString("utf8"));
  } catch {
    return bad(invalid);
  }
  if (!valid(value)) return bad(invalid);
  return value;
}
export async function binding(dir: string) {
  if (!(await stat(localFolder(dir)))) return null;
  await directory(localFolder(dir));
  const data = await read(bindingFile(dir), 16000);
  return data ? parse(data, Schema.is(configSchema)) : null;
}
export async function saveBinding(dir: string, value: Binding) {
  await directory(localFolder(dir), true);
  if (!Schema.is(configSchema)(value)) return bad(invalid);
  await write(bindingFile(dir), Buffer.from(JSON.stringify(value)));
}
const marker = "workspace.iiconick";
function inside(a: string, b: string) {
  const rel = NodePath.relative(a, b);
  return (
    rel === "" ||
    (!NodePath.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + NodePath.sep))
  );
}
const markerSchema = Schema.Struct({ version: Schema.Literal(1), space: uuid, proof: hex });
async function markerAt(folder: string) {
  const data = await read(NodePath.join(folder, marker), 1024, "workspace");
  return data ? parse(data, Schema.is(markerSchema)) : null;
}
export async function connect(
  dir: string,
  input: {
    folder: string;
    code: string;
    profile: string;
    skills: boolean;
    dashboards: boolean;
    mode: "create" | "join";
  },
) {
  if (await binding(dir)) return bad("Disconnect this device before joining another workspace.");
  if (!NodePath.isAbsolute(input.folder) || input.folder.includes("\0")) return bad(issue);
  const base = await directory(input.folder);
  const local = await NodeFSP.realpath(dir);
  const named = NodePath.join(base, "iiConick Sync");
  const root = input.mode === "join" && (await markerAt(base)) ? base : named;
  if (inside(local, root) || inside(root, local)) return bad(issue);
  const folder = await directory(root, input.mode === "create");
  if (inside(local, folder) || inside(folder, local)) return bad(issue);
  const found = await markerAt(folder);
  if (input.mode === "create" && (found || (await NodeFSP.readdir(folder)).length))
    return bad(
      "This folder already contains data. Choose Join with a sync key or select a different folder.",
    );
  if (input.mode === "join" && !found)
    return bad("No sync workspace found. Choose the same folder after it finishes syncing.");
  const secret =
    input.mode === "create" ? NodeCrypto.randomBytes(32).toString("base64url") : input.code.trim();
  if (
    !/^[\w-]{43}$/.test(secret) ||
    Buffer.from(secret, "base64url").toString("base64url") !== secret
  )
    return bad("Check the sync key and try again.");
  const space = found?.space ?? NodeCrypto.randomUUID();
  await directory(localFolder(dir), true);
  const identityPath = NodePath.join(localFolder(dir), space + ".id");
  const saved = await read(identityPath, 80);
  const device = saved ? saved.toString("utf8") : NodeCrypto.randomUUID();
  if (!Schema.is(uuid)(device)) return bad(invalid);
  const config: Binding = {
    space,
    device,
    folder,
    secret,
    enabled: true,
    profile: input.profile,
    skills: input.skills,
    dashboards: input.dashboards,
  };
  if (found && found.proof !== proof(config, "marker"))
    return bad("The sync key doesn’t match this folder.");
  if (!found)
    await write(
      NodePath.join(folder, marker),
      Buffer.from(JSON.stringify({ version: 1, space, proof: proof(config, "marker") })),
      true,
    );
  if (!saved) await write(identityPath, Buffer.from(device), true);
  await saveBinding(dir, config);
  return config;
}
export async function unlinkDevice(dir: string) {
  if (await binding(dir)) await NodeFSP.unlink(bindingFile(dir));
}
const tag = (row: Pick<Head, "kind" | "key">) => row.kind + ":" + row.key;
function headFile(device: string) {
  return "device-" + device + ".idx";
}
function checkIndex(index: Index, device: string) {
  if (index.device !== device) return bad(invalid);
  const keys = new Set<string>();
  for (const item of index.rows) {
    const n = item.vector[device] ?? 0;
    if (
      item.device !== device ||
      !n ||
      n > index.counter ||
      item.stamp !== device + ":" + n ||
      keys.has(tag(item)) ||
      Object.keys(item.vector).length > 16
    )
      return bad(invalid);
    keys.add(tag(item));
  }
  return index;
}
export async function readState(dir: string, config: Binding): Promise<State> {
  const file = await read(ledgerFile(dir, config), maxState + 65536);
  if (!file)
    return {
      local: {},
      index: { device: config.device, rows: [], counter: 0 },
      others: [],
      warnings: [],
      last: "",
    };
  return parse(
    await open(config, "ledger:" + config.device, file, maxState),
    Schema.is(stateSchema),
  );
}

function newer(a: Row, b: Row) {
  return (a.vector[b.device] ?? 0) >= (b.vector[b.device] ?? 0) && a.stamp !== b.stamp;
}

export async function startPass(dir: string, config: Binding) {
  const folder = await directory(config.folder);
  const mark = await markerAt(folder);
  if (
    folder !== config.folder ||
    !mark ||
    mark.space !== config.space ||
    mark.proof !== proof(config, "marker")
  )
    return bad("The workspace or key has changed. Reconnect to the original private folder.");
  const previous = await readState(dir, config);
  let mine = checkIndex(previous.index, config.device);
  const peers = new Map(previous.others.map((v) => [v.device, v]));
  const names = (await NodeFSP.readdir(folder)).filter((n) =>
    /^device-[a-f0-9-]{36}\.idx$/.test(n),
  );
  if (names.length > 16) return bad("This sync folder has too many devices.");
  let published = 0;
  for (const name of names) {
    const device = name.slice(7, -4);
    if (!Schema.is(uuid)(device)) return bad(invalid);
    const bytes = await open(
      config,
      name,
      await read(NodePath.join(folder, name), maxBody + 65536, "workspace"),
    );
    const incoming = checkIndex(parse(bytes, Schema.is(indexSchema)), device);
    const known = device === config.device ? mine : peers.get(device);
    if (
      known &&
      known.counter === incoming.counter &&
      JSON.stringify(known) !== JSON.stringify(incoming)
    )
      return bad(
        "Conflicting device identities. Pause sync and check the workspace before reconnecting.",
      );
    if (device === config.device) {
      published = incoming.counter;
      if (incoming.counter > mine.counter) mine = incoming;
    } else if (!known || known.counter < incoming.counter) peers.set(device, incoming);
  }
  if (peers.size > 15) return bad("This sync folder has too many devices.");
  const own = new Map(mine.rows.map((v) => [tag(v), v]));
  const all = new Map<string, Row[]>();
  for (const entry of [mine, ...peers.values()]) {
    for (const row of entry.rows) {
      const key = tag(row);
      const existing = all.get(key) ?? [];
      if (existing.some((v) => newer(v, row))) continue;
      all.set(key, [...existing.filter((v) => !newer(row, v)), row]);
    }
  }
  const local = previous.local;
  const warnings = new Set<string>();
  const skip = (reason: string) => {
    if (warnings.size < 12) warnings.add(reason.slice(0, 260));
  };
  const blob = (hash: string) => NodePath.join(folder, proof(config, "blob:" + hash) + ".blob");
  let counter = mine.counter;
  let received = 0;
  const io: DeviceIO = {
    device: config.device,
    space: config.space,
    stateDir: dir,
    local,
    skip,
    list(kind) {
      return Array.from(all.values()).flatMap((rows) => (rows[0]?.kind === kind ? rows : []));
    },
    async read(head) {
      if (!Schema.is(hex)(head.hash)) return bad(invalid);
      const raw = await open(
        config,
        "body:" + head.hash,
        await read(blob(head.hash), maxBody + 65536, "workspace"),
      );
      if (digest(raw) !== head.hash) return bad(invalid);
      if (head.device !== config.device) received++;
      return JSON.parse(raw.toString("utf8"));
    },
    async put(kind, key, body, parents) {
      if (!isId(kind) || !isId(key)) return bad("Unsupported sync identifier.");
      const k = tag({ kind, key });
      if (!own.has(k) && own.size >= 30000)
        return bad("The device reached the workspace record limit.");
      const raw = Buffer.from(JSON.stringify(body));
      if (raw.length > maxBody) return bad("An item exceeded the 32 MB sync limit.");
      const hash = digest(raw);
      const current = all.get(k) ?? [];
      const origin = current.find((h) => h.device === config.device);
      const vector: Record<string, number> = {};
      if (origin && !parents.some((p) => p.stamp === origin.stamp))
        return bad("An edit happened while syncing. Retry to compare the latest versions.");
      for (const parent of parents) {
        const row = current.find((v) => v.stamp === parent.stamp && v.hash === parent.hash);
        if (!row) return bad("The sync version changed. Try again.");
        for (const [who, n] of Object.entries(row.vector))
          vector[who] = Math.max(n, vector[who] ?? 0);
      }
      const path = blob(hash);
      const existing = await read(path, maxBody + 65536, "workspace");
      if (!existing) await write(path, await seal(config, "body:" + hash, raw));
      else if (!(await open(config, "body:" + hash, existing)).equals(raw)) return bad(invalid);
      counter++;
      vector[config.device] = counter;
      const row: Row = {
        kind,
        key,
        device: config.device,
        stamp: config.device + ":" + counter,
        hash,
        vector,
      };
      own.set(k, row);
      all.set(k, [...current.filter((v) => !newer(row, v)), row]);
      return row;
    },
  };
  async function finish() {
    const index: Index = { device: config.device, counter, rows: Array.from(own.values()) };
    const data: State = {
      index,
      local,
      others: [...peers.values()],
      warnings: [...warnings],
      last: DateTime.formatIso(DateTime.nowUnsafe()),
    };
    const body = Buffer.from(JSON.stringify(data));
    const manifest = Buffer.from(JSON.stringify(index));
    if (body.length > maxState || manifest.length > maxBody)
      return bad("Sync metadata is too large. Pause sync and check this workspace.");
    // Publish the durable local journal before the per-device head. A failed upload
    // can then be retried even if the original local content changes in the meantime.
    const current = await binding(dir);
    if (!current?.enabled || current.space !== config.space || current.profile !== config.profile)
      return bad("Sync was stopped.");
    const ledger = await seal(config, "ledger:" + config.device, body);
    await write(ledgerFile(dir, config), ledger);
    const name = headFile(config.device);
    if (published !== counter || !names.includes(name)) {
      if ((await markerAt(folder))?.proof !== proof(config, "marker")) return bad(invalid);
      await write(NodePath.join(folder, name), await seal(config, name, manifest));
    }
    return {
      shared: counter - mine.counter,
      received,
      devices: peers.size + 1,
      last: data.last,
      warnings: data.warnings,
    };
  }
  return { io, finish };
}
