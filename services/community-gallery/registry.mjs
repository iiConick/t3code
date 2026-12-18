import * as NodeCrypto from "node:crypto";
import { collection } from "./collection.mjs";
import {
  exact,
  validateAddon,
  packageOf,
  PAGE_SIZE,
  MAX_RECORDS,
  versionMaterial,
} from "./public/package.js";

export class Problem extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
const fail = (code, status) => {
  throw new Problem(code, status);
};
const hash = (text) => NodeCrypto.createHash("sha256").update(text).digest("hex");
const digest = (addon) => hash(JSON.stringify(packageOf(addon)));
const guard = (state, text) =>
  NodeCrypto.createHmac("sha256", state.salt).update(text).digest("hex");
const validNumber = (n) => Number.isSafeInteger(n) && n > 0;
const publisherId = (key) => parseInt(hash("t3-gallery-creator:v1:" + key).slice(0, 12), 16) + 2;
export const MAX_STATE_BYTES = 3_500_000;

function record(addon, number, creator, owner, createdAt) {
  const publisher =
    creator === 1 ? "gallery" : "maker-" + (creator - 2).toString(16).padStart(12, "0");
  const id = hash(versionMaterial(number, creator, addon));
  return {
    addon: packageOf(addon).addon,
    source: { channel: "gallery", number, id, publisher, publisherId: creator, createdAt },
    owner,
    contentId: digest(addon),
    reports: [],
  };
}
export function emptyRegistry() {
  const rows = collection
    .map((addon, i) => record(addon, i + 1, 1, null, "2026-12-17T22:00:00.000Z"))
    .reverse();
  return {
    version: 1,
    salt: NodeCrypto.randomBytes(32).toString("hex"),
    next: rows.length + 1,
    rows,
    budget: { day: "", events: [] },
    blocked: [],
    banned: [],
  };
}
// Always build the response from an allowlist. Neither ownership checks, reports,
// rate-limit identifiers nor the store's address belong in a public document.
export function visible({ addon, source }) {
  const { number, id, publisher, publisherId, createdAt } = source;
  return {
    addon: packageOf(addon).addon,
    source: { channel: "gallery", number, id, publisher, publisherId, createdAt },
  };
}
export function read(state, query) {
  const keys = Array.from(query.keys());
  if (keys.length === 1 && query.get("starter") === "1") {
    // This download is an explicit first-party collection. Never include new posts,
    // board metadata or withdrawn entries, even if a post copies a starter's name.
    const cards = state.rows
      .filter(
        (row) =>
          row.source.publisherId === 1 &&
          row.owner === null &&
          row.source.number >= 1 &&
          row.source.number <= collection.length,
      )
      .map((row) => ({ addon: visible(row).addon, wide: false }));
    if (!cards.length) fail("missing", 404);
    return {
      format: "t3-dashboard",
      version: 1,
      name: "Community starters",
      theme: "engineering",
      cards,
    };
  }
  // A bounded index keeps searches and creator filters local across all pages.
  // The full instructions are retrieved separately, pinned to the selected version.
  if (keys.length === 1 && query.get("index") === "1") {
    const entries = state.rows.map((row) => {
      const {
        source,
        addon: { kind, name, description },
      } = visible(row);
      return { source, addon: { kind, name, description } };
    });
    return { entries, more: false };
  }
  if (keys.length > 1 || keys.some((k) => !["page", "number"].includes(k))) fail("invalid");
  const value = query.get("number") ?? query.get("page") ?? "1";
  if (!/^[1-9][0-9]{0,13}$/.test(value)) fail("invalid");
  const n = Number(value);
  if (query.has("number")) {
    const row = state.rows.find((r) => r.source.number === n);
    if (!row) fail("missing", 404);
    return visible(row);
  }
  const start = (n - 1) * PAGE_SIZE;
  return {
    entries: state.rows.slice(start, start + PAGE_SIZE).map(visible),
    more: state.rows.length > start + PAGE_SIZE,
  };
}

export function checkInput(body) {
  if (
    body?.action === "publish" &&
    exact(body, ["action", "addon", "confirm"]) &&
    body.confirm === true
  ) {
    const problem = validateAddon(body.addon);
    if (problem) fail(problem, 422);
    return;
  }
  if (
    (body?.action === "unlist" || body?.action === "report") &&
    validNumber(body.number) &&
    /^[a-f0-9]{64}$/.test(body.id) &&
    typeof body.id === "string" &&
    exact(body, ["action", "number", "id"])
  )
    return;
  fail("invalid");
}

function consume(state, network, owner, action, day) {
  if (state.budget.day !== day) state.budget = { day, events: [] };
  const events = state.budget.events;
  const group = events.filter((e) => e.action === action);
  const limit = action === "publish" ? 6 : 12;
  if (
    group.length >= limit * 20 ||
    group.filter((e) => e.network === network || e.owner === owner).length >= limit
  )
    fail("rate", 429);
  events.push({ network, owner, action });
}

export function write(state, body, key, ip, now = new Date()) {
  checkInput(body);
  if (!/^[a-f0-9]{64}$/.test(key) || typeof key !== "string") fail("owner", 403);
  const owner = guard(state, "owner:" + key);
  const day = now.toISOString().slice(0, 10);
  const network = guard(state, "network:" + day + ":" + ip);
  if (body.action === "publish") {
    const fingerprint = digest(body.addon);
    if (state.blocked.includes(fingerprint) || state.banned.includes(owner)) fail("blocked", 403);
    const match = state.rows.find((r) => r.contentId === fingerprint);
    if (match) {
      if (match.owner !== owner) fail("duplicate", 409);
      return { dirty: false, payload: visible(match) };
    }
    if (state.rows.length >= MAX_RECORDS) fail("full", 507);
    if (state.rows.filter((r) => r.owner === owner).length >= 24) fail("creator_limit", 429);
    consume(state, network, owner, "publish", day);
    const row = record(body.addon, state.next++, publisherId(key), owner, now.toISOString());
    state.rows.unshift(row);
    // Leave room for reports and moderation even when new posts hit the storage limit.
    if (Buffer.byteLength(JSON.stringify(state)) > MAX_STATE_BYTES - 400_000) fail("full", 507);
    return { dirty: true, payload: visible(row) };
  }
  const index = state.rows.findIndex((r) => r.source.number === body.number);
  if (index === -1) fail("missing", 404);
  const current = state.rows[index];
  if (current.source.id !== body.id) fail("changed", 409);
  if (body.action === "unlist") {
    if (owner !== current.owner) fail("owner", 403);
    state.rows.splice(index, 1);
    return { dirty: true, payload: { ok: true } };
  }
  if (current.reports.length >= 6 || current.reports.some((r) => r === owner))
    return { dirty: false, payload: { ok: true } };
  consume(state, network, owner, "report", day);
  current.reports.push(owner);
  return { dirty: true, payload: { ok: true } };
}

// Only the project owner CLI imports this function. HTTP clients have no admin action.
export function moderate(state, number, ban = false) {
  const row = state.rows.find((r) => r.source.number === number);
  if (!row) fail("missing", 404);
  if (!state.blocked.includes(row.contentId)) state.blocked.push(row.contentId);
  if (ban && row.owner && !state.banned.includes(row.owner)) state.banned.push(row.owner);
  state.rows = state.rows.filter((r) => r !== row && !(ban && row.owner && row.owner === r.owner));
  return { dirty: true, payload: { ok: true } };
}

export async function snapshot(db) {
  const copy = await db.load();
  if (copy === null) return { etag: null, state: emptyRegistry() };
  const { state, etag } = copy;
  if (
    !etag ||
    state?.version !== 1 ||
    !Array.isArray(state.rows) ||
    !validNumber(state.next) ||
    !Array.isArray(state.blocked) ||
    !Array.isArray(state.banned) ||
    typeof state.salt !== "string" ||
    state.salt.length !== 64
  )
    fail("storage", 503);
  return copy;
}
export async function commit(db, change) {
  for (let i = 0; i < 4; i++) {
    const { state, etag } = await snapshot(db);
    const { dirty, payload } = change(state);
    if (!dirty) return payload;
    const data = JSON.stringify(state);
    if (Buffer.byteLength(data) > MAX_STATE_BYTES) fail("full", 507);
    if (await db.save(data, etag)) return payload;
  }
  fail("busy", 503);
}
