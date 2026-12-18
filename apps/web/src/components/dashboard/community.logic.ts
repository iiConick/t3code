import * as Schema from "effect/Schema";
import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex } from "@noble/hashes/utils";
import {
  AddonPackage,
  CommunityId,
  CommunityNumber,
  CommunityPublisher,
  CommunitySource,
  type DashboardAddon,
  type CommunityListing,
} from "@t3tools/contracts";
import { validAddon, portableFields } from "./dashboard.logic.ts";

const GALLERY_REPO = "iiConick/t3-community-gallery";
export const GALLERY_WEB = "https://github.com/" + GALLERY_REPO;
export const GALLERY_API = "https://api.github.com/repos/" + GALLERY_REPO;
const COMMUNITY_LIMIT = 64000;
const prefix = "<!-- t3-community:v1 -->";
const fence = String.fromCharCode(96).repeat(3);
const decode = Schema.decodeUnknownSync(Schema.fromJsonString(AddonPackage));
const validId = Schema.is(CommunityId);
const validNumber = Schema.is(CommunityNumber);
const validSource = Schema.is(CommunitySource);
const issue = Schema.Struct({
  number: CommunityNumber,
  state: Schema.Literal("open"),
  repository_url: Schema.Literal(GALLERY_API),
  user: Schema.Struct({
    login: CommunityPublisher,
    id: CommunityNumber,
    type: Schema.Literal("User"),
  }),
  created_at: Schema.String,
  labels: Schema.Array(Schema.Struct({ name: Schema.String })),
  body: Schema.String,
});
const isIssue = Schema.is(issue);
const hidden = new Set([
  "blocked",
  "hidden",
  "unlisted",
  "invalid",
  "spam",
  "removed",
  "quarantined",
  "duplicate",
  "wontfix",
]);

// Handle strict copies only. A GitHub display name, avatar, HTML, URL, or the
// issue title never becomes part of the trusted catalog or a link target.
export function creatorIdFromKey(key: string) {
  const digest = sha256(new TextEncoder().encode("t3-gallery-creator:v1:" + key));
  return Number.parseInt(bytesToHex(digest).slice(0, 12), 16) + 2;
}
export function listingId(
  number: number,
  publisherId: number,
  addon: DashboardAddon,
  channel: Channel = "github",
) {
  const text = JSON.stringify([
    channel === "gallery" ? "t3-community-gallery:v1" : GALLERY_REPO,
    number,
    publisherId,
    addon.kind,
    addon.name,
    addon.description,
    addon.content,
  ]);
  return bytesToHex(sha256(new TextEncoder().encode(text)));
}
export function normalizedAddon(addon: DashboardAddon): DashboardAddon {
  return {
    kind: addon.kind,
    name: addon.name.trim(),
    description: addon.description.trim(),
    content: addon.content,
  };
}
export function communityBody(addon: DashboardAddon) {
  const data: AddonPackage = {
    format: "t3-addon",
    version: 1,
    addon: portableFields(normalizedAddon(addon)),
  };
  return [prefix, fence + "json", JSON.stringify(data, null, 2), fence].join("\n");
}
export function publicRisk(addon: DashboardAddon, channel: Channel = "github") {
  const value = [addon.name, addon.description, addon.content].join("\n");
  if (
    /(?:-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|\b(?:gh[pousr]_|github_pat_|sk-(?:proj-|ant-)?|xox[baprs]-)[a-zA-Z0-9_-]{16,}|\bAKIA[A-Z0-9]{16}\b|(?:\b[a-z][\w+.-]{0,31}:\/\/)[^/\s:@]+:[^/\s@]+@|\bBearer\s+[\w.+/-]{16,}|\b(?:api[_ -]?key|access[_ -]?token|client[_ -]?secret|password)["']?\s*[:=]\s*["']?[A-Za-z0-9_+./=-]{10,})/i.test(
      value,
    )
  )
    return "secret";
  if (
    /(?:[A-Z]:[\\/]Users[\\/]|(?:^|[\s("'`=])\/(?:home|Users)\/)[^/\\<>\r\n]+(?:[\\/]|$)/im.test(
      value,
    )
  )
    return "path";
  if (
    !validAddon(normalizedAddon(addon)) ||
    (channel === "github" && communityBody(addon).length > COMMUNITY_LIMIT)
  )
    return "size";
  return null;
}
export function issueListing(raw: unknown): CommunityListing | null {
  if (
    !isIssue(raw) ||
    "pull_request" in raw ||
    raw.labels.some((l) => hidden.has(l.name.toLowerCase())) ||
    raw.body.length > COMMUNITY_LIMIT + 512
  )
    return null;
  const text = raw.body.trim().replaceAll("\r\n", "\n");
  const start = prefix + "\n" + fence + "json\n";
  const end = "\n" + fence;
  if (!text.startsWith(start) || !text.endsWith(end)) return null;
  try {
    const { addon } = decode(text.slice(start.length, -end.length), { onExcessProperty: "error" });
    if (publicRisk(addon)) return null;
    const source = {
      id: listingId(raw.number, raw.user.id, addon),
      number: raw.number,
      publisher: raw.user.login,
      publisherId: raw.user.id,
      createdAt: raw.created_at,
    };
    return validSource(source) ? { addon, source } : null;
  } catch {
    return null;
  }
}

export function issueUrl(n: number) {
  if (!validNumber(n)) throw new Error("Invalid issue.");
  return GALLERY_WEB + "/issues/" + n;
}
export const PUBLIC_SITE = "https://t3-community-gallery.vercel.app";
export const PUBLIC_API = PUBLIC_SITE + "/api/gallery";
export type Channel = "gallery" | "github";
export function pinnedLink(source: CommunitySource) {
  if (!validSource(source)) throw new Error("Invalid listing.");
  const base =
    source.channel === "gallery"
      ? PUBLIC_SITE + "/add-ons/" + source.number
      : issueUrl(source.number);
  return base + "#t3-addon-" + source.id;
}
export type GalleryLink = { number: number; id?: string; channel?: "gallery" | undefined };
export function galleryLink(text: string, channel: Channel = "github"): GalleryLink | null {
  const value = text.trim();
  const base = GALLERY_WEB + "/issues/";
  const local = PUBLIC_SITE + "/add-ons/";
  const hosted = value.startsWith(local) || (value.startsWith("#") && channel === "gallery");
  const remaining = value.startsWith(local)
    ? value.slice(local.length)
    : value.toLowerCase().startsWith(base.toLowerCase())
      ? value.slice(base.length)
      : value.startsWith("#")
        ? value.slice(1)
        : "";
  const match = /^([1-9][0-9]{0,14})\/?(?:#t3-addon-([0-9a-f]{64}))?$/.exec(remaining);
  if (!match || !validNumber(Number(match[1]))) return null;
  return {
    number: Number(match[1]),
    ...(match[2] && validId(match[2]) ? { id: match[2] } : {}),
    ...(hosted ? { channel: "gallery" as const } : {}),
  };
}

export function publicDraft(addon: DashboardAddon) {
  const item = normalizedAddon(addon);
  const body = communityBody(item);
  // Avoid mention notifications and generated issue references in the title.
  const title =
    "[" +
    (item.kind === "skill" ? "Skill" : "Checklist") +
    "] " +
    item.name.replaceAll("@", "＠").replaceAll("#", "＃");
  const base = GALLERY_WEB + "/issues/new?" + new URLSearchParams({ title });
  const full = base + "&" + new URLSearchParams({ body });
  // Keep the fallback below common desktop URL limits. Larger posts use
  // a clipboard handoff, with the same final review on GitHub.
  return { body, base, href: full.length <= 1950 ? full : base, paste: full.length > 1950 };
}
