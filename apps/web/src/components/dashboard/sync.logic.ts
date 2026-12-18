import * as Schema from "effect/Schema";
import { PortableSyncData, SYNC_DATA_BYTES } from "@t3tools/contracts";
import { randomUUID } from "../../lib/utils";
import {
  makePlan,
  step,
  validBook,
  validSteps,
  type Book,
  type Plan,
} from "../studio/missions.logic";
import {
  BOARD_LIMIT,
  LIBRARY_LIMIT,
  DashboardState,
  portableFields,
  sameAddon,
  type Board,
} from "./dashboard.logic";
import { installLayout, layoutSnapshot, planLayout, type DashboardFile } from "./portableLayout";

export type SyncSnapshot = PortableSyncData;
type Workflow = SyncSnapshot["workflows"][number];
const empty: SyncSnapshot = { version: 1, boards: [], addons: [], workflows: [] };
const decode = Schema.decodeUnknownSync(PortableSyncData);
const validDashboard = Schema.is(DashboardState);

function portableWorkflow(template: Plan): Workflow {
  if (!validSteps(template.steps))
    throw new Error("Review the workflow dependencies before syncing.");
  return {
    goal: template.goal,
    steps: template.steps.map((task) => ({
      title: task.title,
      brief: task.brief,
      isolated: task.isolated,
      after: task.after
        .map((id) => template.steps.findIndex((item) => item.id === id))
        .sort((a, b) => a - b),
    })),
  };
}

const boardName = (board: Board) => board.name.trim() || "My dashboard";

export function makeSnapshot(state: DashboardState, book: Book): SyncSnapshot {
  return {
    version: 1,
    boards: state.boards
      .map((board) => layoutSnapshot(board, state.library, boardName(board)))
      .filter((board) => board.cards.length > 0),
    addons: state.library.map((item) => portableFields(item.addon)),
    workflows: book.templates.filter((t) => t.kind === "workflows").map(portableWorkflow),
  };
}

function validate(value: unknown) {
  try {
    return decode(value, { onExcessProperty: "error" });
  } catch (cause) {
    throw new Error("Invalid dashboard or workflow data. Check names, sizes and dependencies.", {
      cause,
    });
  }
}

function checkSize(raw: string) {
  if (raw.length > SYNC_DATA_BYTES || new TextEncoder().encode(raw).length > SYNC_DATA_BYTES)
    throw new Error("Select fewer dashboards, add-ons or workflows to stay within 1 MB.");
}

export function serializeSnapshot(snapshot: SyncSnapshot) {
  const clean = validate(snapshot);
  if (!clean.boards.length && !clean.addons.length && !clean.workflows.length) return "";
  const raw = JSON.stringify(clean);
  checkSize(raw);
  return raw;
}

export function parseSnapshot(raw: string): SyncSnapshot {
  if (raw === "") return empty;
  checkSize(raw);
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (cause) {
    throw new Error("Unreadable dashboard or workflow data.", { cause });
  }
  return validate(value);
}

function sameLayout(a: DashboardFile, b: DashboardFile) {
  return (
    a.theme === b.theme &&
    a.cards.length === b.cards.length &&
    a.cards.every((card, index) => {
      const other = b.cards[index]!;
      return (
        card.wide === other.wide &&
        ("widget" in card
          ? "widget" in other && card.widget === other.widget
          : "addon" in other && sameAddon(card.addon, other.addon))
      );
    })
  );
}

// Reuse a numbered copy on later pulls, even if an earlier conflict has been removed.
function copyName(name: string, index: number) {
  const suffix = " (" + index + ")";
  let base = name.slice(0, 50 - suffix.length);
  if (/[\uD800-\uDBFF]$/u.test(base)) base = base.slice(0, -1);
  return base.trimEnd() + suffix;
}

function targetName(state: DashboardState, layout: DashboardFile) {
  const options = [
    layout.name,
    ...Array.from({ length: BOARD_LIMIT }, (_, i) => copyName(layout.name, i + 2)),
  ];
  const names = new Set(state.boards.map((board) => boardName(board).toLowerCase()));
  for (const board of state.boards) {
    const name = boardName(board);
    if (
      (options.some((option) => option.toLowerCase() === name.toLowerCase()) ||
        options.some(
          (_, i) => i > 0 && copyName(name, i + 1).toLowerCase() === layout.name.toLowerCase(),
        )) &&
      sameLayout(layout, layoutSnapshot(board, state.library, name))
    )
      return null;
  }
  return options.find((name) => !names.has(name.toLowerCase()))!;
}

function localWorkflow(w: Workflow) {
  const tasks = w.steps.map((t, i) =>
    step(
      String(i + 1),
      t.title,
      t.brief,
      t.after.map((j) => String(j + 1)),
      t.isolated,
    ),
  );
  if (!validSteps(tasks)) throw new Error("Workflow steps must reference earlier steps.");
  return makePlan("workflows", w.goal, tasks, "", "");
}

export function mergeSnapshot(state: DashboardState, book: Book, snapshot: SyncSnapshot) {
  const incoming = parseSnapshot(serializeSnapshot(snapshot));
  const library = [...state.library];
  for (const addon of incoming.addons) {
    if (library.some((item) => sameAddon(item.addon, addon))) continue;
    library.push({ id: randomUUID(), origin: "import", addon: portableFields(addon) });
  }
  let next = library.length === state.library.length ? state : { ...state, library };
  const renamed: string[] = [];
  for (const file of incoming.boards) {
    const layout = {
      ...file,
      name: file.name.trim(),
      cards: planLayout(file, []).map(({ card }) => card),
    };
    const name = targetName(next, layout);
    if (!name) continue;
    if (name !== layout.name) renamed.push(layout.name + " → " + name);
    next = {
      ...installLayout(next, { ...layout, name }, null, randomUUID),
      current: state.current,
    };
  }
  if (next.boards.length > BOARD_LIMIT)
    throw new Error(
      "Remove a dashboard or select fewer layouts. This device supports 12 dashboards.",
    );
  if (next.library.length > LIBRARY_LIMIT)
    throw new Error("Select fewer add-ons or layouts. This device supports 80 saved add-ons.");
  const templates = [...book.templates];
  const seen = new Set(
    templates.filter((t) => t.kind === "workflows").map((t) => JSON.stringify(portableWorkflow(t))),
  );
  for (const workflow of incoming.workflows) {
    const template = localWorkflow(workflow);
    const key = JSON.stringify(portableWorkflow(template));
    if (seen.has(key)) continue;
    seen.add(key);
    templates.push(template);
  }
  const merged = templates.length === book.templates.length ? book : { ...book, templates };
  if (
    !validDashboard(next) ||
    !validBook(merged) ||
    JSON.stringify(next).length > 1_500_000 ||
    JSON.stringify(merged).length > 1_500_000
  )
    throw new Error("The merged data would exceed local storage limits. Select fewer items.");
  return {
    state: next,
    book: merged,
    renamed,
    added: {
      boards: next.boards.length - state.boards.length,
      addons: next.library.length - state.library.length,
      workflows: templates.length - book.templates.length,
    },
  };
}
