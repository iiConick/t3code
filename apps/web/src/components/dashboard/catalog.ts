import type {
  DashboardAddon,
  SharedAddon,
  CommunitySource,
  CommunitySummary,
} from "@t3tools/contracts";
import { useGT } from "gt-react";
import {
  ActivityIcon,
  AudioWaveformIcon,
  BookOpenTextIcon,
  BugIcon,
  SlidersHorizontalIcon,
  BracesIcon,
  BriefcaseBusinessIcon,
  ClipboardCheckIcon,
  CodeXmlIcon,
  FlaskConicalIcon,
  FoldersIcon,
  FileSearchIcon,
  ListChecksIcon,
  MessagesSquareIcon,
  NotebookPenIcon,
  PanelsTopLeftIcon,
  RocketIcon,
  RouteIcon,
  BookMarkedIcon,
  WaypointsIcon,
  type LucideIcon,
} from "lucide-react";
import type { LibraryItem } from "./dashboard.logic";
import { sameAddon } from "./dashboard.logic";

const blue = "bg-sky-500/10 text-sky-700 dark:text-sky-300";
const indigo = "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300";
const green = "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
const orange = "bg-amber-500/12 text-amber-800 dark:text-amber-300";
const rose = "bg-rose-500/10 text-rose-700 dark:text-rose-300";
const violet = "bg-violet-500/10 text-violet-700 dark:text-violet-300";

type EntryStyle = { id: string; name: string; description: string; Icon: LucideIcon; tone: string };
export type Widget = EntryStyle & {
  id: import("./dashboard.logic").WidgetId;
  origin: "widget";
  addon?: undefined;
  shared?: undefined;
};
export type Portable = EntryStyle & {
  origin: LibraryItem["origin"] | "starter" | "community" | "file";
  addon: DashboardAddon;
  shared?: SharedAddon;
  source?: CommunitySource | undefined;
};
export type Entry = Widget | Portable;
export function portable(id: string, origin: Portable["origin"], addon: DashboardAddon): Portable {
  const checklist = addon.kind === "checklist";
  return {
    id,
    origin,
    name: addon.name,
    description: addon.description,
    addon,
    Icon: checklist ? ListChecksIcon : origin === "studio" ? BracesIcon : BookMarkedIcon,
    tone: checklist ? green : violet,
  };
}
// The six built-ins have fixed listing numbers and match the public site's artwork.
// Content supplied by a creator never chooses an icon or style.
const starterBadges = [
  { Icon: BookOpenTextIcon, tone: violet },
  { Icon: RocketIcon, tone: rose },
  { Icon: CodeXmlIcon, tone: green },
  { Icon: NotebookPenIcon, tone: blue },
  { Icon: BugIcon, tone: orange },
  { Icon: SlidersHorizontalIcon, tone: violet },
];
export function communityBadge({ source, addon }: CommunitySummary) {
  const starter =
    source.channel === "gallery" && source.publisherId === 1
      ? starterBadges[source.number - 1]
      : undefined;
  return (
    starter ??
    (addon.kind === "checklist"
      ? { Icon: ListChecksIcon, tone: green }
      : { Icon: BookMarkedIcon, tone: violet })
  );
}
export function communityEntry(shared: SharedAddon): Portable {
  return { ...portable("shared:" + shared.id, "community", shared.addon), shared };
}
export function isLocal(item: Entry): item is Portable & { origin: LibraryItem["origin"] } {
  return (
    item.origin === "custom" ||
    item.origin === "import" ||
    item.origin === "server" ||
    item.origin === "studio"
  );
}
export function installedId(entry: Entry, library: readonly LibraryItem[]) {
  if (entry.origin !== "community" && entry.origin !== "file") return entry.id;
  return library.find((i) => sameAddon(i.addon, entry.addon))?.id;
}

function recipe(
  key: string,
  Icon: LucideIcon,
  tone: string,
  name: string,
  description: string,
  content: string,
  kind: DashboardAddon["kind"] = "skill",
): Portable {
  return {
    ...portable("starter:" + key, "starter", { name, description, content, kind }),
    Icon,
    tone,
  };
}

// These are editable, portable examples. Their text stays identical across languages so
// that switching locale never changes a prompt, a checked step, or an exported file.
export const starters: readonly Portable[] = [
  recipe(
    "review",
    FileSearchIcon,
    indigo,
    "Review a change",
    "Find regressions in a diff and pair each finding with a small test.",
    "Review the current change against its intended behavior. Start with the diff and follow the affected callers and tests. Leave the working tree untouched. Prioritize concrete correctness, data loss and accessibility regressions. For each finding, cite the file and line, give a plausible input that triggers it, and propose the smallest test that would catch it. Separate verified findings from questions. If you find none, say what you checked and what remains untested.",
  ),
  recipe(
    "paper",
    BookOpenTextIcon,
    blue,
    "Paper digest",
    "Turn a research paper into claims, evidence and a replication plan.",
    "Read the paper I provide. If it is missing, ask for the paper first. State the question in one sentence. For each main claim, cite the page, table or figure, identify the baseline, and quote the actual metric and split. Distinguish author claims from your interpretation. Explain one assumption and one potential confound, then design a low-cost replication with a clear success criterion. Flag missing details rather than filling them in.",
  ),
  recipe(
    "launch",
    RocketIcon,
    green,
    "Launch checklist",
    "Track the last checks before a release.",
    "Verify the main user journey\nRun regression tests\nCheck a clean installation\nPrepare release notes\nConfirm the rollback plan",
    "checklist",
  ),
  recipe(
    "experiment",
    FlaskConicalIcon,
    violet,
    "Experiment audit",
    "Check ML evaluation for leakage, imbalance and unreliable comparisons.",
    "Audit the experimental design and code I provide. Trace how samples, labels, groups and timestamps move from raw input to train, validation and test splits. Check duplicate examples, any preprocessing fit on held-out data, class balance, seed controls, metric choice and how hyperparameters were selected. Cite evidence for each risk. Suggest a minimal ablation or sanity test for the two biggest uncertainties. Do not run training or change files.",
  ),
  recipe(
    "plan",
    WaypointsIcon,
    orange,
    "Agent planner",
    "Divide a project into parallel tasks with clear owners and checks.",
    "Read the goal and project context. Identify the critical path and split independent work into as few agent assignments as practical. For each assignment specify inputs, exclusive file ownership, dependencies, acceptance tests and a handoff format. Keep integration and final review separate. Call out conflicts and what can be done sequentially. Return the proposed plan for approval before launching agents or editing files.",
  ),
  recipe(
    "interview",
    BriefcaseBusinessIcon,
    rose,
    "Interview practice",
    "Rehearse an AI engineering interview one question at a time.",
    "Act as an AI engineering interviewer. Ask which role and domain I am targeting, then present a realistic design problem. Let me clarify constraints before you give hints. Ask one question per turn. Probe data quality, offline and online evaluation, privacy, reliability, latency and cost. After my solution, give a concise rubric with specific evidence from my answers and one exercise for the weakest area.",
  ),
  recipe(
    "handoff",
    RouteIcon,
    blue,
    "Project handoff",
    "Create a short, evidence-backed update for the next work session.",
    "Prepare a handoff from the context available here. Include the goal, decisions with reasons, files touched, verification commands and outcomes, unresolved risks and the most useful next step. Distinguish confirmed results from assumptions. Keep it under 350 words, omit private details and secrets, and leave all files unchanged.",
  ),
  recipe(
    "ui",
    PanelsTopLeftIcon,
    indigo,
    "Interface review",
    "Check an interface for interaction, layout and accessibility gaps.",
    "Walk through the primary task using the interface or screenshots I provide. Check narrow screens, keyboard navigation, focus order, loading, empty and error states, long content and recovery after mistakes. For each observed issue give the affected step, user impact, a targeted fix and a way to verify it. Label any checks you could not perform. Prioritize the three most consequential improvements.",
  ),
  recipe(
    "audio",
    AudioWaveformIcon,
    rose,
    "Audio QA",
    "Check playback and export across devices and sessions.",
    "Verify play, pause and seek\nTest import and export\nListen for clipping and dropouts\nCheck device changes\nReopen a saved session",
    "checklist",
  ),
  recipe(
    "reproduce",
    ClipboardCheckIcon,
    orange,
    "Reproducibility",
    "Keep a record of what a research run needs.",
    "Record the dataset version and split\nSave the code revision\nRecord the environment and seed\nCheck the baseline\nReport uncertainty and failure cases",
    "checklist",
  ),
  recipe(
    "debug",
    CodeXmlIcon,
    green,
    "Debug a failure",
    "Narrow a failing test to a reproducible cause before editing.",
    "Use the reported behavior to identify the smallest reproducible example. Inspect relevant tests and surrounding code. Form two plausible hypotheses and choose a discriminating check. Run safe, focused tests when possible. Explain the root cause with evidence, propose a minimal fix and a regression test, and wait for approval before editing files.",
  ),
];

export function useCatalog(library: readonly LibraryItem[]) {
  const gt = useGT();
  const widgets: Widget[] = [
    {
      id: "recent",
      origin: "widget",
      name: gt`Recent chats`,
      description: gt`Pick up a conversation in the selected project.`,
      Icon: MessagesSquareIcon,
      tone: blue,
    },
    {
      id: "tools",
      origin: "widget",
      name: gt`Project tools`,
      description: gt`Open Second Brain, the context tray and your skills.`,
      Icon: FoldersIcon,
      tone: violet,
    },
    {
      id: "scratch",
      origin: "widget",
      name: gt`Scratchpad`,
      description: gt`Keep a private note on this dashboard.`,
      Icon: NotebookPenIcon,
      tone: orange,
    },
    {
      id: "attention",
      origin: "widget",
      name: gt`Needs attention`,
      description: gt`See chats waiting for an answer or approval.`,
      Icon: ActivityIcon,
      tone: rose,
    },
    {
      id: "projects",
      origin: "widget",
      name: gt`Projects`,
      description: gt`Switch the project for this dashboard.`,
      Icon: BracesIcon,
      tone: green,
    },
  ];
  const local = library.map((item) => ({
    ...portable(item.id, item.origin, item.addon),
    source: item.source,
  }));
  const all: Entry[] = [...local, ...starters, ...widgets];
  const entries = new Map(all.map((item) => [item.id, item]));
  return { widgets, local, entries };
}
