import * as Schema from "effect/Schema";
import { useEffect, useSyncExternalStore } from "react";
import {
  useLocalStorage,
  readLocalStorageValue,
  writeLocalStorageValue,
} from "../../hooks/useLocalStorage";
import {
  nextCheck,
  publicTopic,
  fetchPublicFeed,
  PublicFeed,
  type FeedKind,
  type PublicTopic,
} from "./publicBrief.logic";
import snapshot from "./publicBriefSeed.json";

const seed = Schema.decodeSync(
  Schema.Struct({
    pulse: PublicFeed,
    patch: PublicFeed,
    discover: PublicFeed,
  }),
)(snapshot);

const Timing = Schema.Struct({
  minutes: Schema.Int.check(Schema.isBetween({ minimum: 15, maximum: 10080 })),
  clock: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^(?:[01]\d|2[0-3]):[0-5]\d$/))),
  weekdays: Schema.optionalKey(
    Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 6 }))),
  ),
  paused: Schema.optionalKey(Schema.Boolean),
  hidden: Schema.optionalKey(Schema.Boolean),
  research: Schema.optionalKey(Schema.Boolean),
});
export type Timing = typeof Timing.Type;
const PublicWatch = Schema.Struct({
  topic: Schema.String,
  kind: Schema.Literals(["pulse", "patch", "discover"]),
  timing: Timing,
});
export type PublicWatch = typeof PublicWatch.Type;

const BriefSettings = Schema.Struct({
  topic: Schema.optionalKey(Schema.String),
  pulse: Schema.optionalKey(Timing),
  patch: Schema.optionalKey(Timing),
  discover: Schema.optionalKey(Timing),
  watches: Schema.optionalKey(Schema.Array(PublicWatch)),
});

export const defaultTiming = (kind: FeedKind): Timing => ({ minutes: kind === "patch" ? 360 : 60 });

export function useBriefBoard(storageKey: string, topic: string | null, initiallyHidden = false) {
  const [settings, update] = useLocalStorage(
    "aimax:brief-settings:" + storageKey,
    initiallyHidden
      ? {
          pulse: { minutes: 60, hidden: true },
          patch: { minutes: 360, hidden: true },
          discover: { minutes: 60, hidden: true },
        }
      : {},
    BriefSettings,
  );
  const auto = publicTopic(topic);
  const focus = settings.topic ? publicTopic(settings.topic) : auto;
  const watches = settings.watches ?? [];
  const watch = (kind: FeedKind) =>
    watches.find((item) => item.topic === focus && item.kind === kind);
  const timing = (kind: FeedKind) => watch(kind)?.timing ?? settings[kind] ?? defaultTiming(kind);
  const setWatch = (value: PublicWatch) => {
    update((previous) => {
      const rest = (previous.watches ?? []).filter(
        (item) => item.topic !== value.topic || item.kind !== value.kind,
      );
      const index = (previous.watches ?? []).findIndex(
        (w) => w.topic === value.topic && w.kind === value.kind,
      );
      rest.splice(Math.max(0, index), 0, value);
      return { ...previous, watches: rest };
    });
  };
  function change(kind: FeedKind, value: Timing) {
    const pinned = watch(kind);
    if (pinned) setWatch({ ...pinned, timing: value });
    else update((s) => ({ ...s, [kind]: value }));
  }
  function restore() {
    update((s) => ({
      ...s,
      watches: (s.watches ?? []).map((w) => ({ ...w, timing: { ...w.timing, hidden: false } })),
      pulse: { ...(s.pulse ?? defaultTiming("pulse")), hidden: false },
      patch: { ...(s.patch ?? defaultTiming("patch")), hidden: false },
      discover: { ...(s.discover ?? defaultTiming("discover")), hidden: false },
    }));
  }
  function forget(watch: PublicWatch) {
    update((s) => ({
      ...s,
      watches: (s.watches ?? []).filter((w) => w.topic !== watch.topic || w.kind !== watch.kind),
      ...(watch.topic === focus
        ? { [watch.kind]: { ...defaultTiming(watch.kind), hidden: true } }
        : {}),
    }));
  }
  return {
    settings,
    update,
    focus,
    auto,
    timing,
    change,
    watches,
    setWatch,
    restore,
    forget,
    watch,
  };
}

type Result = {
  feed: PublicFeed;
  observedAt: number;
  refreshing: boolean;
  failures: number;
  retryAt: number;
  primed: boolean;
};

function createFeed(topic: PublicTopic, kind: FeedKind) {
  const key = "aimax:brief:v1:" + topic + ":" + kind;
  const initial = readLocalStorageValue(key, null, Schema.NullOr(PublicFeed));
  const valid =
    initial?.topic === topic &&
    initial.items.length &&
    initial.checked > 0 &&
    initial.checked <= Date.now() + 60000;
  const cached = valid ? initial : null;
  let state: Result = {
    observedAt: Date.now(),
    feed: cached ?? seed[kind],
    refreshing: false,
    failures: 0,
    retryAt: 0,
    primed: !cached,
  };
  const listeners = new Set<() => void>();
  function publish(next: Result) {
    state = next;
    for (const listener of listeners) listener();
  }
  async function refresh() {
    if (state.refreshing) return;
    publish({ ...state, observedAt: Date.now(), refreshing: true });
    try {
      const result = await fetchPublicFeed(topic, kind);
      const feed =
        kind === "pulse" && !state.primed
          ? { ...result, previousCheck: state.feed.checked }
          : result;
      writeLocalStorageValue(key, feed, null, Schema.NullOr(PublicFeed));
      publish({
        feed,
        observedAt: Date.now(),
        refreshing: false,
        failures: 0,
        retryAt: 0,
        primed: false,
      });
    } catch {
      const wait = Math.min(15 * 60000, 30000 * 2 ** state.failures);
      publish({
        ...state,
        refreshing: false,
        failures: state.failures + 1,
        retryAt: Date.now() + wait,
      });
    }
  }
  return {
    refresh,
    read: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

// Dashboard and the new-thread view often mount within the same request. Retain only the
// most recent public result per fixed topic and card, with no user or project data.
const feeds = new Map<string, ReturnType<typeof createFeed>>();
function feedFor(topic: PublicTopic, kind: FeedKind) {
  const key = topic + ":" + kind;
  const found = feeds.get(key);
  if (found) return found;
  const feed = createFeed(topic, kind);
  feeds.set(key, feed);
  return feed;
}

export function usePublicFeed(
  topic: PublicTopic,
  kind: FeedKind,
  timing: Timing,
  background = false,
) {
  const entry = feedFor(topic, kind);
  const state = useSyncExternalStore(entry.subscribe, entry.read, entry.read);
  const dueAt = state.retryAt || (state.primed ? 0 : nextCheck(state.feed.checked, timing));
  const running = !timing.paused && !timing.hidden;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- synchronize feed timers with window visibility and network recovery.
  useEffect(() => {
    if (!running || state.refreshing) return;
    let timer: number;
    const check = () => {
      window.clearTimeout(timer);
      if (!background && document.visibilityState === "hidden") return;
      const remaining = dueAt - Date.now();
      if (remaining > 0) timer = window.setTimeout(check, remaining);
      else void entry.refresh();
    };
    const reconnect = () => {
      if (state.failures > 0 && (background || document.visibilityState !== "hidden"))
        void entry.refresh();
      else check();
    };
    timer = window.setTimeout(check, 0);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", reconnect);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", reconnect);
    };
  }, [entry, dueAt, running, state.refreshing, state.failures, background]);
  return { ...state, timing, topic, dueAt, refresh: entry.refresh };
}
export type FeedStatus = ReturnType<typeof usePublicFeed>;
