import { useAtomValue } from "@effect/atom-react";
import { managedRelaySessionAtom } from "@t3tools/client-runtime/relay";
import { useGT } from "gt-react";
import * as Schema from "effect/Schema";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { getLocalStorageItem, useLocalStorage } from "../../hooks/useLocalStorage";
import { toastManager } from "../ui/toast";
import { randomUUID } from "../../lib/utils";
import {
  DashboardState,
  initialDashboard,
  activeBoard,
  profileKey,
  type Change,
  type LibraryItem,
  sameAddon,
  install,
  CARD_LIMIT,
  LIBRARY_LIMIT,
} from "./dashboard.logic";

const valid = Schema.is(DashboardState);
const sameState = Schema.toEquivalence(DashboardState);
export function useDashboardState() {
  const host = usePrimaryEnvironmentId();
  const accountId = useAtomValue(managedRelaySessionAtom)?.accountId ?? null;
  return useLocalDashboard(profileKey(host, accountId));
}

export function useLocalDashboard(key: string) {
  const gt = useGT();
  const [state, setState] = useLocalStorage(key, initialDashboard, DashboardState);
  const board = activeBoard(state);
  function save(change: Change) {
    try {
      const current = getLocalStorageItem(key, DashboardState) ?? initialDashboard;
      const next = change(current);
      if (valid(next) && JSON.stringify(next).length <= 1_500_000) {
        setState(next);
        const saved = getLocalStorageItem(key, DashboardState);
        if (saved && sameState(saved, next)) return true;
      }
    } catch {
      /* A disabled or full browser store must never be reported as a successful installation. */
    }
    toastManager.add({
      type: "error",
      title: gt`Couldn’t save the dashboard. Check local storage or remove unused add-ons.`,
    });
    return false;
  }
  function hasRoom() {
    if (board.cards.length < CARD_LIMIT) return true;
    toastManager.add({ type: "warning", title: gt`This dashboard is full. Remove a card first.` });
    return false;
  }
  function saveCopy(
    addon: LibraryItem["addon"],
    origin: LibraryItem["origin"],
    source?: LibraryItem["source"],
  ) {
    const existing = state.library.find((i) => sameAddon(i.addon, addon));
    if (existing && board.cards.some((card) => card.id === existing.id)) return true;
    if (!hasRoom()) return false;
    if (!existing && state.library.length >= LIBRARY_LIMIT) {
      toastManager.add({
        type: "warning",
        title: gt`Your library is full. Remove an add-on first.`,
      });
      return false;
    }
    const id = randomUUID();
    return save((s) => install(s, board.id, { id, addon, origin, ...(source ? { source } : {}) }));
  }
  return { key, state, board, save, saveCopy, hasRoom };
}
