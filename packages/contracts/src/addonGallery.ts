import * as Schema from "effect/Schema";

const usable = (s: string) =>
  Boolean(s.trim()) &&
  !/[\p{Cs}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(s);
const text = (limit: number) =>
  Schema.String.check(Schema.isMaxLength(limit), Schema.makeFilter(usable));
export const ADDON_TEXT_LIMIT = 48_000;
export const ADDON_PACK_LIMIT = 256_000;

// The portable format is only text. A peer cannot supply scripts, renderers, network
// endpoints, local paths, publication identities or actions to run at import time.
export const DashboardAddon = Schema.Struct({
  kind: Schema.Literals(["skill", "checklist"]),
  name: text(64).check(Schema.makeFilter((name) => !/[\r\n\t]/.test(name))),
  description: text(1024),
  content: text(ADDON_TEXT_LIMIT),
}).check(
  Schema.makeFilter((entry) => {
    if (entry.kind === "skill") return true;
    const steps = entry.content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    return steps.length > 0 && steps.length <= 32 && steps.every((step) => step.length <= 240);
  }),
);
export type DashboardAddon = typeof DashboardAddon.Type;

export const AddonPackage = Schema.Struct({
  format: Schema.Literal("t3-addon"),
  version: Schema.Literal(1),
  addon: DashboardAddon,
});
export type AddonPackage = typeof AddonPackage.Type;

export const AddonGalleryInput = Schema.Union([
  Schema.Struct({ action: Schema.Literal("list") }),
  Schema.Struct({ action: Schema.Literal("publish"), addon: DashboardAddon }),
  Schema.Struct({ action: Schema.Literal("unlist"), id: text(64) }),
]);
export type AddonGalleryInput = typeof AddonGalleryInput.Type;

export const SharedAddon = Schema.Struct({
  id: text(64),
  addon: DashboardAddon,
  canUnlist: Schema.Boolean,
});
export type SharedAddon = typeof SharedAddon.Type;
export const AddonGalleryResult = Schema.Struct({ entries: Schema.Array(SharedAddon) });
export type AddonGalleryResult = typeof AddonGalleryResult.Type;

export class AddonGalleryError extends Schema.TaggedError<AddonGalleryError>()(
  "AddonGalleryError",
  { detail: Schema.String },
) {
  override get message() {
    return this.detail;
  }
}
