import { expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";
import {
  removeLocalStorageItem,
  setLocalStorageItem,
  subscribeLocalStorageKey,
} from "../../hooks/useLocalStorage";
import { emptyBook, makePlan, step } from "../studio/missions.logic";
import { initialDashboard, profileKey } from "./dashboard.logic";
import { makeSnapshot } from "./sync.logic";
import { applySync, loadSync, syncKeys } from "./syncStorage";

it("reverts a dashboard on a conflicting second write, preserves the other tab’s data and notifies the correct project on retry", () => {
  const keys = syncKeys(profileKey("sync-browser", "alice"), "project-a");
  const other = syncKeys(keys.profile, "project-b");
  const clear = () => {
    for (const key of [keys.profile, keys.book, other.book]) removeLocalStorageItem(key);
  };
  clear();
  const plan = makePlan("workflows", "Remote goal", [step("1", "First", "Prepare")], "", "");
  const local = { plans: [{ ...plan, goal: "Private goal" }], templates: [] };
  const snapshot = makeSnapshot(
    { ...initialDashboard, boards: [{ ...initialDashboard.boards[0]!, name: "Another layout" }] },
    { plans: [], templates: [plan] },
  );
  const stop = subscribeLocalStorageKey(keys.profile, () =>
    setLocalStorageItem(keys.book, local, Schema.Unknown),
  );
  const changed: string[] = [];
  const finish = subscribeLocalStorageKey(keys.book, () => changed.push("selected"));
  const untouched = subscribeLocalStorageKey(other.book, () => changed.push("other"));
  try {
    expect(() => applySync(keys, snapshot)).toThrow(/changed/);
    expect(loadSync(keys)).toEqual({ state: initialDashboard, book: local });
    stop();
    expect(applySync(keys, snapshot).added).toEqual({ boards: 1, addons: 0, workflows: 1 });
    expect(changed).toEqual(["selected"]);
    expect(loadSync(keys).book.plans).toEqual(local.plans);
    expect(loadSync(other).book).toEqual(emptyBook);
    expect(loadSync(other).state.boards).toHaveLength(2);
    expect(applySync(keys, snapshot).added).toEqual({ boards: 0, addons: 0, workflows: 0 });
    expect(changed).toEqual(["selected"]);
  } finally {
    stop();
    finish();
    untouched();
    clear();
  }
});
