import * as Schema from "effect/Schema";
import {
  CommunitySource,
  CommunitySummary,
  DashboardAddon,
  type CommunityListing,
} from "@t3tools/contracts";
import {
  GALLERY_API,
  PUBLIC_API,
  creatorIdFromKey,
  issueListing,
  listingId,
  publicRisk,
  type GalleryLink,
  type Channel,
} from "./community.logic.ts";

const errorCodes = Schema.Literals([
  "unavailable",
  "rate",
  "missing",
  "changed",
  "invalid",
  "storage",
  "duplicate",
  "denied",
  "full",
  "private",
]);
export class CommunityError extends Schema.TaggedError<CommunityError>()("CommunityError", {
  code: errorCodes,
}) {}
export const isCommunityError = Schema.is(CommunityError);
const failure = (code: typeof errorCodes.Type) => new CommunityError({ code });
const decode = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown));
export const PAGE_SIZE = 20;

type HostedWrite = { key: string; body: unknown };
async function data(
  path: string,
  bytes: number,
  signal?: AbortSignal,
  hosted?: true | HostedWrite,
) {
  const write = hosted && hosted !== true ? hosted : null;
  const timeout = AbortSignal.timeout(15_000);
  const response = await fetch((hosted ? PUBLIC_API : GALLERY_API + "/issues") + path, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: write
      ? { Authorization: "Bearer " + write.key, "Content-Type": "application/json" }
      : { Accept: hosted ? "application/json" : "application/vnd.github+json" },
    ...(write ? { method: "POST", body: JSON.stringify(write.body) } : {}),
    credentials: "omit",
    referrerPolicy: "no-referrer",
    mode: "cors",
    redirect: "error",
    cache: "no-store",
  });
  const cancel = () => void response.body?.cancel().catch(() => undefined);
  if (!response.ok || !response.body) {
    cancel();
    if (
      response.status === 429 ||
      (response.status === 403 &&
        (response.headers.get("x-ratelimit-remaining") === "0" ||
          response.headers.has("retry-after")))
    )
      throw failure("rate");
    if (hosted && response.status === 403) throw failure("denied");
    if (hosted && response.status === 409) throw failure(write ? "duplicate" : "changed");
    if (hosted && response.status === 507) throw failure("full");
    if (hosted && (response.status === 413 || response.status === 422)) throw failure("private");
    if (response.status === 404 || response.status === 410)
      throw failure(
        path.startsWith("/") || path.startsWith("?number=") || write ? "missing" : "unavailable",
      );
    throw failure("unavailable");
  }
  if (Number(response.headers.get("content-length")) > bytes) {
    cancel();
    throw failure("invalid");
  }
  const reader = response.body.getReader();
  const utf8 = new TextDecoder("utf-8", { fatal: true });
  let body = "";
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > bytes) throw failure("invalid");
      body += utf8.decode(value, { stream: true });
    }
    body += utf8.decode();
    return { json: decode(body), link: response.headers.get("link") };
  } catch {
    throw failure("invalid");
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
export type PublicPage = { entries: readonly CommunitySummary[]; more: boolean };
export function includesInstructions(item: CommunitySummary): item is CommunityListing {
  return "content" in item.addon;
}
export async function fetchCommunity(
  page: number,
  signal?: AbortSignal,
  channel: Channel = "github",
): Promise<PublicPage> {
  if (!Number.isSafeInteger(page) || page < 1) throw failure("invalid");
  if (channel === "gallery") {
    if (page !== 1) throw failure("invalid");
    const { json } = await data("?index=1", 4000000, signal, true);
    try {
      const index = decodeIndex(json, { onExcessProperty: "error" });
      const numbers = new Set<number>();
      for (const row of index.entries) {
        if (numbers.has(row.source.number) || !validSummary(row)) throw failure("invalid");
        numbers.add(row.source.number);
      }
      return index;
    } catch {
      throw failure("invalid");
    }
  }
  const { json, link } = await data(
    "?state=open&sort=created&direction=desc&per_page=" + PAGE_SIZE + "&page=" + page,
    6_000_000,
    signal,
  );
  if (!Array.isArray(json) || json.length > PAGE_SIZE) throw failure("invalid");
  const entries = json.map(issueListing).filter((e) => e !== null);
  // Pagination links are only a hint. Never fetch a URL supplied by a listing or a header.
  return { entries, more: link !== null ? /rel="next"/.test(link) : json.length === PAGE_SIZE };
}

export async function resolveListing(
  link: GalleryLink,
  signal?: AbortSignal,
): Promise<CommunityListing> {
  if (!Number.isSafeInteger(link.number) || link.number < 1) throw failure("invalid");
  const listing =
    link.channel === "gallery"
      ? decodeHosted((await data("?number=" + link.number, 400000, signal, true)).json)
      : issueListing((await data("/" + link.number, 400000, signal)).json);
  if (!listing || listing.source.number !== link.number) throw failure("missing");
  if (link.id && listing.source.id !== link.id) throw failure("changed");
  return listing;
}
export function mergePages(
  previous: readonly CommunitySummary[],
  next: readonly CommunitySummary[],
) {
  const records = new Map(previous.map((item) => [item.source.number, item]));
  for (const item of next) records.set(item.source.number, item);
  return [...records.values()];
}
const decodeIndex = Schema.decodeUnknownSync(
  Schema.Struct({
    entries: Schema.Array(CommunitySummary).check(Schema.isMaxLength(750)),
    more: Schema.Literal(false),
  }),
);
function validSummary({ source, addon }: CommunitySummary) {
  const expected =
    source.publisherId === 1
      ? "gallery"
      : "maker-" + (source.publisherId - 2).toString(16).padStart(12, "0");
  return (
    source.channel === "gallery" &&
    source.publisher === expected &&
    source.publisherId <= 0x1000000000001 &&
    addon.name === addon.name.trim() &&
    addon.description === addon.description.trim()
  );
}
const decodePublic = Schema.decodeUnknownSync(
  Schema.Struct({ addon: DashboardAddon, source: CommunitySource }),
);
function decodeHosted(raw: unknown): CommunityListing {
  try {
    const { addon, source } = decodePublic(raw, { onExcessProperty: "error" });
    if (
      !validSummary({ source, addon }) ||
      publicRisk(addon, "gallery") ||
      listingId(source.number, source.publisherId, addon, "gallery") !== source.id
    )
      throw failure("invalid");
    return { source, addon };
  } catch {
    throw failure("invalid");
  }
}
export async function publishCommunity(addon: DashboardAddon, key: string, signal?: AbortSignal) {
  if (publicRisk(addon, "gallery") || !/^[a-f0-9]{64}$/.test(key)) throw failure("invalid");
  const { kind, name, description, content } = addon;
  const result = await data("", 400000, signal, {
    key,
    body: { action: "publish", confirm: true, addon: { kind, name, description, content } },
  });
  const entry = decodeHosted(result.json);
  if (
    entry.source.publisherId !== creatorIdFromKey(key) ||
    entry.source.id !== listingId(entry.source.number, entry.source.publisherId, addon, "gallery")
  )
    throw failure("changed");
  return entry;
}
const isAccepted = Schema.is(Schema.Struct({ ok: Schema.Literal(true) }));
export async function manageCommunity(
  source: CommunitySource,
  action: "report" | "unlist",
  key: string,
) {
  if (source.channel !== "gallery" || !/^[a-f0-9]{64}$/.test(key)) throw failure("invalid");
  const result = await data("", 1024, undefined, {
    key,
    body: { action, number: source.number, id: source.id },
  });
  if (!isAccepted(result.json)) throw failure("invalid");
}
