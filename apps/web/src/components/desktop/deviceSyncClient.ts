import * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";
import { DashboardState, type DeviceSyncInput, type DeviceSyncResult } from "@t3tools/contracts";
import {
  getLocalStorageItem,
  writeLocalStorageValue,
  subscribeLocalStorageKey,
} from "../../hooks/useLocalStorage";

type Strip<T> = T extends unknown ? Omit<T, "profile"> : never;
type Command = Strip<DeviceSyncInput>;
type Snapshot = { info: DeviceSyncResult | null; busy: boolean; error: string };
type Exchange = (input: DeviceSyncInput) => Promise<DeviceSyncResult>;
type SyncMessages = { failed: string; changed: string; storage: string };
const initial: Snapshot = { info: null, busy: false, error: "" };
let current = initial;
let execute: ((cmd: Command) => Promise<string | undefined>) | null = null;
const listeners = new Set<() => void>();
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
function publish(next: Snapshot) {
  current = next;
  for (const notify of listeners) notify();
}
export const useSyncStatus = () => useSyncExternalStore(subscribe, () => current);
export function syncCommand(command: Command) {
  return execute?.(command) ?? Promise.resolve(undefined);
}
function serialized(key: string) {
  const value = getLocalStorageItem(key, DashboardState);
  return value === null ? "" : JSON.stringify(value);
}
const decode = Schema.decodeUnknownSync(Schema.fromJsonString(DashboardState));
async function hash(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, "0")).join("");
}

// A single owner lives for the primary desktop connection, independent of dashboard navigation.
export function attachDesktopSync(key: string, exchange: Exchange, labels: SyncMessages) {
  const profile = hash(key);
  let stopped = false;
  let timer: number | undefined;
  let applying = false;
  let pending = false;
  const schedule = (ms: number) => {
    window.clearTimeout(timer);
    if (!stopped)
      timer = window.setTimeout(
        () => void run(current.info ? { action: "run", dashboard: "" } : { action: "status" }),
        ms,
      );
  };
  function changed() {
    if (stopped || applying || current.info?.status !== "active") return;
    if (current.busy) pending = true;
    else schedule(1250);
  }
  async function run(command: Command): Promise<string | undefined> {
    if (stopped || current.busy) return;
    window.clearTimeout(timer);
    pending = false;
    publish({ ...current, busy: true, error: "" });
    try {
      const identity = await profile;
      if (stopped) return;
      const include = command.action === "run" && current.info?.dashboards;
      const before = include ? serialized(key) : "";
      const reply = await exchange(
        command.action === "run"
          ? { action: "run", profile: identity, dashboard: before }
          : { ...command, profile: identity },
      );
      if (stopped) return;
      const { code, dashboard, ...info } = reply;
      if (dashboard !== undefined && include) {
        // Never overwrite edits made in this tab or another desktop window while the RPC ran.
        if (before !== serialized(key)) {
          pending = true;
          publish({ info, error: labels.changed, busy: false });
          return;
        }
        const value = decode(dashboard);
        applying = true;
        try {
          writeLocalStorageValue(key, value, value, DashboardState);
        } finally {
          applying = false;
        }
        if (serialized(key) !== JSON.stringify(value)) throw new Error(labels.storage);
        pending = true;
      }
      publish({ info, error: "", busy: false });
      return code;
    } catch (e) {
      if (!stopped)
        publish({ ...current, busy: false, error: e instanceof Error ? e.message : labels.failed });
    } finally {
      if (!stopped) {
        if (!current.info || current.info.status === "active")
          schedule(
            current.error
              ? 30000
              : pending ||
                  command.action === "configure" ||
                  command.action === "resume" ||
                  command.action === "status"
                ? 1000
                : 20000,
          );
      }
    }
  }
  execute = run;
  publish(initial);
  const unsubscribe = subscribeLocalStorageKey(key, changed);
  window.addEventListener("focus", changed);
  window.addEventListener("online", changed);
  void run({ action: "status" });
  return () => {
    stopped = true;
    window.clearTimeout(timer);
    window.removeEventListener("focus", changed);
    window.removeEventListener("online", changed);
    unsubscribe();
    if (execute === run) {
      execute = null;
      publish(initial);
    }
  };
}
