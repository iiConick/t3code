// oxlint-disable-next-line effecttsgo/node-builtin-import -- Hashes must match the device store's canonical JSON digests.
import * as NodeCrypto from "node:crypto";
import * as Schema from "effect/Schema";
import {
  BOARD_LIMIT,
  LIBRARY_LIMIT,
  DashboardState,
  DeviceDashboardItem,
  WidgetId,
  defaultDashboardWidgets,
  type Board,
  type LibraryItem,
} from "@t3tools/contracts";
import type { DeviceIO, Head } from "./deviceStore.ts";

type Item = DeviceDashboardItem;
type Pending = { key: string; value: Item; parents: readonly Head[] };
const removed = { kind: "removed" } as const;
const digest = (value: unknown) =>
  NodeCrypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const missing = digest(removed);
const defaultHome = digest({
  kind: "board",
  name: "",
  theme: "default",
  cards: defaultDashboardWidgets.map((id) => ({ id, wide: id === "recent" })),
});
const dashboard = Schema.decodeUnknownSync(DashboardState);
const validDashboard = Schema.is(DashboardState);
const sameDashboard = Schema.toEquivalence(DashboardState);
const decode = Schema.decodeUnknownSync(DeviceDashboardItem);
const widget = Schema.is(WidgetId);
const sizeLimit = 1_500_000;
const invalid = "A dashboard or add-on could not be read. Sync left this profile unchanged.";
const capacity =
  "Dashboard sync paused. Free space for up to 12 layouts and 80 add-ons, then retry.";
const conflict = "Two edits to a dashboard or add-on were kept as separate copies.";
const incomplete =
  "Some dashboard cards have not arrived. Let the folder finish syncing and retry.";

function item(key: string, body: unknown): Item {
  if (
    !/^[ba]-[a-zA-Z0-9][a-zA-Z0-9-]{0,95}$/u.test(key) ||
    (key.startsWith("a-") && widget(key.slice(2)))
  )
    throw new Error(invalid);
  const value = decode(body, { onExcessProperty: "error" });
  if (
    (value.kind === "addon" && !key.startsWith("a-")) ||
    (value.kind === "board" && !key.startsWith("b-"))
  )
    throw new Error(invalid);
  return value;
}

function project(state: DashboardState | null) {
  const items = new Map<string, Item>();
  if (!state) return items;
  for (const { id, addon } of state.library) {
    const key = "a-" + id;
    items.set(
      key,
      item(key, {
        kind: "addon",
        addon: {
          kind: addon.kind,
          name: addon.name,
          description: addon.description,
          content: addon.content,
        },
      }),
    );
  }
  for (const board of state.boards) {
    const key = "b-" + board.id;
    items.set(
      key,
      item(key, {
        kind: "board",
        name: board.name,
        theme: board.theme ?? "default",
        cards: board.cards.map(({ id, wide }) => ({ id, wide })),
      }),
    );
  }
  return items;
}

function conflictCopy(key: string, value: Item) {
  const hash = digest([key, value]);
  const name = (original: string, limit: number) => {
    const suffix = " (conflict " + hash.slice(0, 5) + ")";
    return (
      original
        .slice(0, limit - suffix.length)
        .replace(/[\uD800-\uDBFF]$/u, "")
        .trimEnd() + suffix
    );
  };
  const copy =
    value.kind === "board"
      ? { ...value, name: name(value.name || "Dashboard", 50) }
      : value.kind === "addon"
        ? { ...value, addon: { ...value.addon, name: name(value.addon.name, 64) } }
        : value;
  return { key: key.slice(0, 2) + "copy-" + hash, value: copy };
}

function resolve(
  key: string,
  local: Item | undefined,
  prior: string | undefined,
  peers: Map<string, Item>,
  hasProfile: boolean,
) {
  const hash = digest(local ?? removed);
  const [seen, offered] = prior?.split(":") ?? [];
  // Returning a layout is not an acknowledgement. An open editor can reject a stale
  // response, so an unchanged input must receive the same update again.
  const changed = hasProfile && (seen ? hash !== seen && hash !== offered : !!local);
  if (changed) {
    if (seen) peers.delete(seen);
    peers.set(hash, local ?? removed);
  }
  if (!peers.size && local) peers.set(hash, local);
  const deleted = peers.has(missing);
  if (peers.size > 1) peers.delete(missing);
  if (!seen && key === "b-home" && peers.size > 1) peers.delete(defaultHome);
  const candidates = Array.from(peers.keys()).sort();
  const winner = peers.get(candidates[0]!) ?? removed;
  const copies = candidates.slice(1).map((id) => conflictCopy(key, peers.get(id)!));
  return { winner, copies, kept: deleted && winner.kind !== "removed" };
}

function reconcileChecks(
  board: Board,
  original: Map<string, Item>,
  items: Map<string, Item>,
  warn: () => void,
): Board {
  const steps = (text: string) =>
    text
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .filter(Boolean);
  const progress = board.progress.map((entry) => {
    const key = "a-" + entry.id;
    const old = original.get(key);
    const next = items.get(key);
    if (
      old?.kind !== "addon" ||
      old.addon.kind !== "checklist" ||
      next?.kind !== "addon" ||
      (next.addon.kind === "checklist" && old.addon.content === next.addon.content)
    )
      return entry;
    const before = steps(old.addon.content);
    const after = next.addon.kind === "checklist" ? steps(next.addon.content) : [];
    const done: number[] = [];
    for (const i of entry.done) {
      const label = before[i];
      const at = after.findIndex((step, index) => step === label && !done.includes(index));
      if (at < 0) warn();
      else done.push(at);
    }
    return { ...entry, done };
  });
  return { ...board, progress };
}

function restore(
  state: DashboardState | null,
  items: Map<string, Item>,
  original: Map<string, Item>,
  warn: () => void,
) {
  const boards: Board[] = [];
  const library: LibraryItem[] = [];
  for (const [key, value] of items) {
    const id = key.slice(2);
    const unchanged = digest(original.get(key) ?? removed) === digest(value);
    if (value.kind === "addon") {
      const previous = state?.library.find((entry) => entry.id === id);
      library.push(previous && unchanged ? previous : { id, origin: "import", addon: value.addon });
    } else if (value.kind === "board") {
      const previous = state?.boards.find((entry) => entry.id === id);
      boards.push(
        previous && unchanged
          ? previous
          : {
              id,
              name: value.name,
              theme: value.theme,
              cards: value.cards,
              project: previous?.project ?? null,
              memo: previous?.memo ?? "",
              progress: previous?.progress ?? [],
            },
      );
    }
  }
  const current = state?.current;
  return {
    boards: boards.map((board) => reconcileChecks(board, original, items, warn)),
    library,
    current:
      current && boards.some((board) => board.id === current) ? current : (boards[0]?.id ?? ""),
    landing: state?.landing ?? false,
  };
}

export async function syncDeviceDashboards(io: DeviceIO, raw: string): Promise<string> {
  const skip = (message: string) => {
    io.skip(message);
    return raw;
  };
  let state: DashboardState | null;
  let original: Map<string, Item>;
  try {
    if (raw.length > sizeLimit) return skip(capacity);
    state = raw === "" ? null : dashboard(JSON.parse(raw), { onExcessProperty: "error" });
    original = project(state);
  } catch {
    return skip(invalid);
  }
  const groups = new Map<string, Head[]>();
  for (const head of io.list("board")) {
    const list = groups.get(head.key) ?? [];
    list.push(head);
    groups.set(head.key, list);
  }
  const online = Array.from(groups)
    .filter(([, heads]) => heads.some((h) => h.hash !== missing))
    .map(([key]) => key)
    .sort();
  const keys = new Set([
    ...original.keys(),
    ...(online.includes("b-home") ? ["b-home"] : []),
    ...online,
  ]);
  if (!keys.size) return raw;
  if (keys.size > 2 * (BOARD_LIMIT + LIBRARY_LIMIT)) return skip(capacity);
  const items = new Map<string, Item>();
  const pending: Pending[] = [];
  const copies: Pending[] = [];
  let kept = false;
  let conflicts = false;
  for (const key of keys) {
    const local = original.get(key);
    const hash = digest(local ?? removed);
    const parents = groups.get(key) ?? [];
    const peers = new Map<string, Item>();
    try {
      for (const head of parents) {
        if (peers.has(head.hash)) continue;
        const value = head.hash === hash ? (local ?? removed) : item(key, await io.read(head));
        if (digest(value) !== head.hash) return skip(invalid);
        peers.set(head.hash, value);
      }
    } catch {
      return skip(invalid);
    }
    const {
      winner,
      copies: extra,
      kept: rescued,
    } = resolve(key, local, io.local["board:" + key], peers, !!state);
    items.set(key, winner);
    kept ||= rescued;
    if (extra.length) conflicts = true;
    for (const copy of extra) {
      if (groups.has(copy.key) || keys.has(copy.key) || items.has(copy.key)) continue;
      items.set(copy.key, copy.value);
      copies.push({ ...copy, parents: [] });
    }
    // Two offline devices may have published identical layouts independently. They
    // already agree. The next actual edit supersedes both heads in one write.
    const winningHash = digest(winner);
    if (!parents.length || parents.some((head) => head.hash !== winningHash))
      pending.push({ key, value: winner, parents });
  }
  const activeCards = new Set(
    Array.from(items.values()).flatMap((v) =>
      v.kind === "board" ? v.cards.map((card) => card.id) : [],
    ),
  );
  for (const board of state?.boards ?? []) {
    const key = "b-" + board.id;
    if (
      items.get(key)?.kind === "removed" &&
      (board.memo || board.progress.length || board.project)
    ) {
      kept = true;
      items.set(key, original.get(key)!);
    }
  }
  for (const row of items.values()) {
    if (row.kind !== "board") continue;
    for (const card of row.cards) {
      if (widget(card.id) || card.id.startsWith("starter:")) continue;
      const key = "a-" + card.id;
      if (items.get(key)?.kind === "addon") continue;
      const old = original.get(key);
      if (!old) return skip(incomplete);
      kept = true;
      items.set(key, old);
      if (activeCards.has(card.id)) {
        const queued = pending.find((p) => p.key === key);
        if (queued) queued.value = old;
        else pending.push({ key, value: old, parents: groups.get(key) ?? [] });
      }
    }
  }
  let changedChecklist = false;
  const next = restore(state, items, original, () => {
    changedChecklist = true;
  });
  if (!next.boards.length) return skip(incomplete);
  const outgoing = JSON.stringify(next);
  if (!validDashboard(next) || outgoing.length > sizeLimit) return skip(capacity);
  // Keep the losing version durable before superseding any of its parents.
  for (const change of [...copies, ...pending]) {
    await io.put("board", change.key, change.value, change.parents);
  }
  for (const [key, value] of items) {
    const name = "board:" + key;
    const seen = digest(original.get(key) ?? removed);
    const offered = digest(value);
    if (offered === missing && seen === missing) delete io.local[name];
    else io.local[name] = seen === offered ? seen : seen + ":" + offered;
  }
  if (changedChecklist)
    io.skip("A checklist changed. Follow up on completed steps that were removed or renamed.");
  if (conflicts) io.skip(conflict);
  if (kept)
    io.skip("Kept an edited or locally used dashboard item after a deletion on another device.");
  return state && sameDashboard(state, next) ? raw : outgoing;
}
