import * as Effect from "effect/Effect";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";
import * as Schema from "effect/Schema";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { DeviceSyncError, type DeviceSyncInput, type DeviceSyncResult } from "@t3tools/contracts";
import { ServerConfig } from "../config.ts";
import { makeDeviceChats, type DeviceProject } from "./deviceChats.ts";
import { syncDeviceSkills } from "./deviceSkills.ts";
import { syncDeviceDashboards } from "./deviceDashboards.ts";
import * as Store from "./deviceStore.ts";

const lock = Semaphore.makeUnsafe(1);
const error = (detail: string) => new DeviceSyncError({ detail });
const isSyncError = Schema.is(DeviceSyncError);
const operationError = (cause: unknown) =>
  isSyncError(cause)
    ? cause
    : error(
        "The sync folder or a local item is unavailable. Check folder permissions and let the cloud app finish syncing before retrying.",
      );
const attempt = <T>(fn: () => Promise<T>) => Effect.tryPromise({ try: fn, catch: operationError });
const initial: DeviceSyncResult = {
  status: "off",
  folder: "",
  skills: false,
  dashboards: false,
  last: "",
  devices: 0,
  received: 0,
  shared: 0,
  warnings: [],
};

export function createDeviceHandler<E>(
  subject: string,
  dir: string,
  personal: string,
  chats: (io: Store.DeviceIO) => Effect.Effect<readonly DeviceProject[], E>,
) {
  const handle = Effect.fn("DeviceSync.handle")(function* (
    input: DeviceSyncInput,
  ): Effect.fn.Return<DeviceSyncResult, DeviceSyncError> {
    // Even fully scoped network clients cannot enable replication or retrieve a pairing key.
    if (subject !== "desktop-bootstrap")
      return yield* error("Open this computer’s local desktop app to manage automatic sync.");
    const config = yield* attempt(() => Store.binding(dir));
    if (input.action === "configure") {
      const created = yield* attempt(() => Store.connect(dir, input));
      return {
        ...initial,
        status: "active",
        folder: created.folder,
        devices: 1,
        skills: created.skills,
        dashboards: created.dashboards,
        ...(input.mode === "create" ? { code: created.secret } : {}),
      };
    }
    if (!config) return initial;
    if (config.profile !== input.profile) {
      if (input.action === "status") return { ...initial, status: "other" };
      return yield* error("Switch back to the desktop profile that enabled sync.");
    }
    if (input.action === "disconnect") {
      yield* attempt(() => Store.unlinkDevice(dir));
      return initial;
    }
    const enabled =
      input.action === "pause" ? false : input.action === "resume" ? true : config.enabled;
    if (enabled !== config.enabled)
      yield* attempt(() => Store.saveBinding(dir, { ...config, enabled }));
    const status: DeviceSyncResult = {
      ...initial,
      status: enabled ? "active" : "paused",
      skills: config.skills,
      dashboards: config.dashboards,
      folder: config.folder,
    };
    if (input.action !== "run" || !enabled) {
      const data = yield* attempt(() => Store.readState(dir, config));
      return {
        ...status,
        devices: data.others.length + 1,
        last: data.last,
        warnings: data.warnings,
        ...(input.action === "key" ? { code: config.secret } : {}),
      };
    }
    const { io, finish } = yield* attempt(() => Store.startPass(dir, config));
    const projects = yield* chats(io).pipe(Effect.mapError(operationError));
    if (config.skills) yield* attempt(() => syncDeviceSkills(io, projects, personal));
    let dashboard: string | undefined;
    if (config.dashboards) {
      const updated = yield* attempt(() => syncDeviceDashboards(io, input.dashboard));
      if (updated !== input.dashboard) dashboard = updated;
    }
    return {
      ...status,
      ...(yield* attempt(finish)),
      ...(dashboard !== undefined ? { dashboard } : {}),
    };
  });
  // Only one client can commit a pass, including across multiple windows and reconnects.
  return (input: DeviceSyncInput) => lock.withPermits(1)(Effect.uninterruptible(handle(input)));
}
export const make = Effect.fn("DeviceSync.make")(function* (subject: string) {
  const { stateDir } = yield* ServerConfig;
  const home = yield* HostProcess.HomeDirectory;
  const path = yield* Path.Path;
  const chats = yield* makeDeviceChats;
  return createDeviceHandler(subject, stateDir, path.join(home, ".codex"), chats);
});
