import * as Schema from "effect/Schema";
import { DashboardAddon } from "./addonGallery.ts";

// Keep the verified source with a local installation. The digest binds the public
// catalog, listing, author and text. It is never exported as part of an add-on.
export const CommunityId = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));
export const CommunityNumber = Schema.Int.check(
  Schema.isGreaterThan(0),
  Schema.isLessThanOrEqualTo(Number.MAX_SAFE_INTEGER),
);
export const CommunityPublisher = Schema.String.check(
  Schema.isPattern(/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/),
);
export const CommunitySource = Schema.Struct({
  channel: Schema.optional(Schema.Literal("gallery")),
  id: CommunityId,
  number: CommunityNumber,
  publisher: CommunityPublisher,
  publisherId: CommunityNumber,
  createdAt: Schema.String.check(
    Schema.isMaxLength(32),
    Schema.makeFilter((s) => Number.isFinite(Date.parse(s))),
  ),
});
export type CommunitySource = typeof CommunitySource.Type;
// Browsing is independent of review. Only a verified listing includes installable text.
export const CommunitySummary = Schema.Struct({
  source: CommunitySource,
  addon: Schema.Struct({
    kind: DashboardAddon.fields.kind,
    name: DashboardAddon.fields.name,
    description: DashboardAddon.fields.description,
  }),
});
export type CommunitySummary = typeof CommunitySummary.Type;
export interface CommunityListing {
  readonly source: CommunitySource;
  readonly addon: DashboardAddon;
}
