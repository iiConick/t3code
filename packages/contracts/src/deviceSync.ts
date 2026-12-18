import * as Schema from "effect/Schema";
const profile = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/));
export const DeviceSyncInput = Schema.Union([
  Schema.Struct({
    profile,
    action: Schema.Literals(["status", "key", "pause", "resume", "disconnect"]),
  }),
  Schema.Struct({
    profile,
    action: Schema.Literal("configure"),
    mode: Schema.Literals(["create", "join"]),
    folder: Schema.String.check(Schema.isMaxLength(4096)),
    code: Schema.String.check(Schema.isMaxLength(64)),
    skills: Schema.Boolean,
    dashboards: Schema.Boolean,
  }),
  Schema.Struct({
    profile,
    action: Schema.Literal("run"),
    dashboard: Schema.String.check(Schema.isMaxLength(1_500_000)),
  }),
]);
export type DeviceSyncInput = typeof DeviceSyncInput.Type;
export const DeviceSyncResult = Schema.Struct({
  status: Schema.Literals(["off", "active", "paused", "other"]),
  folder: Schema.String,
  skills: Schema.Boolean,
  dashboards: Schema.Boolean,
  last: Schema.String,
  devices: Schema.Int,
  shared: Schema.Int,
  received: Schema.Int,
  warnings: Schema.Array(Schema.String),
  dashboard: Schema.optional(Schema.String),
  code: Schema.optional(Schema.String),
});
export type DeviceSyncResult = typeof DeviceSyncResult.Type;
export class DeviceSyncError extends Schema.TaggedError<DeviceSyncError>()("DeviceSyncError", {
  detail: Schema.String,
}) {
  override get message() {
    return this.detail;
  }
}
