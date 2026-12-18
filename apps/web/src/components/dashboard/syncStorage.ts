import * as Schema from "effect/Schema";
import { getLocalStorageItem, writeLocalStorageValue } from "../../hooks/useLocalStorage";
import { emptyBook, validBook } from "../studio/missions.logic";
import { studioKey } from "../studio/studio";
import { DashboardState, initialDashboard } from "./dashboard.logic";
import { mergeSnapshot, type SyncSnapshot } from "./sync.logic";

export function syncKeys(profile: string, projectKey: string) {
  return { profile, book: studioKey(JSON.stringify([profile, projectKey]), "book") };
}

type Keys = ReturnType<typeof syncKeys>;
const validDashboard = Schema.is(DashboardState);
function read(key: string) {
  return getLocalStorageItem(key, Schema.Unknown);
}

function current(keys: Keys) {
  const dashboard = read(keys.profile);
  const workflows = read(keys.book);
  if (
    (dashboard !== null && !validDashboard(dashboard)) ||
    (workflows !== null && !validBook(workflows))
  )
    throw new Error(
      "This profile contains unreadable data. Resolve the local issue before syncing.",
    );
  return { dashboard, workflows };
}
export function loadSync(keys: Keys) {
  const { dashboard, workflows } = current(keys);
  return { state: dashboard ?? initialDashboard, book: workflows ?? emptyBook };
}

const matches = (key: string, value: unknown) =>
  JSON.stringify(read(key)) === JSON.stringify(value);
function write(key: string, value: unknown) {
  writeLocalStorageValue(key, value, null, Schema.Unknown);
  return matches(key, value);
}

export function applySync(keys: Keys, snapshot: SyncSnapshot) {
  const { dashboard, workflows } = current(keys);
  const state = dashboard ?? initialDashboard;
  const book = workflows ?? emptyBook;
  const result = mergeSnapshot(state, book, snapshot);
  const writes = [
    ...(result.state === state
      ? []
      : [{ key: keys.profile, before: dashboard, after: result.state }]),
    ...(result.book === book ? [] : [{ key: keys.book, before: workflows, after: result.book }]),
  ];
  // localStorage has no transaction across keys. Never undo a newer edit from another tab.
  const completed: typeof writes = [];
  try {
    for (const change of writes) {
      if (!matches(change.key, change.before))
        throw new Error("Local data changed. Review the merge again.");
      if (!write(change.key, change.after))
        throw new Error("Couldn’t save the import. Check local storage or select fewer items.");
      completed.push(change);
    }
  } catch (cause) {
    for (const change of completed.reverse()) {
      if (!matches(change.key, change.after) || !write(change.key, change.before))
        throw new Error(
          "The import was only partly saved. Review the local dashboard and workflows.",
          { cause },
        );
    }
    throw cause;
  }
  return result;
}
