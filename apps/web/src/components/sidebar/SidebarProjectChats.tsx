import {
  scopedProjectKey,
  scopedThreadKey,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  PROJECT_FOLDER_PREVIEW_COUNT,
  resolveOlderSettledScopes,
} from "@t3tools/client-runtime/state/thread-list";
import {
  resolveThreadActivityTimestamp,
  sortPinnedThreadsByOrderKey,
} from "@t3tools/client-runtime/state/thread-sort";
import {
  unloadedOlderSettledCount,
  type OlderSettledScope,
} from "@t3tools/client-runtime/state/threads";
import * as Schema from "effect/Schema";
import { part, plural, useGT } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import { Fragment, useState, type ComponentProps, type ReactNode } from "react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { cn } from "../../lib/utils";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { useOlderSettledShelf, useOlderSettledShelfGrowth } from "../../state/olderSettledShelf";
import { resolveProjectExpanded, useUiStateStore } from "../../uiStateStore";
import { groupSidebarThreadsByProject, sidebarFolderExpansionKeys } from "../Sidebar.logic";
import {
  ProjectChatSectionHeader,
  SidebarProjectFolderHeader,
  sidebarFolderRowId,
} from "./SidebarProjectFolderHeader";

const RECENT_PAGE_SIZE = 15;
const EMPTY_THREADS: readonly EnvironmentThreadShell[] = [];
const REVEAL_ROW_CLASS_NAME =
  "flex h-8 w-full cursor-pointer items-center gap-1 rounded-md px-(--sidebar-row-content-inset) text-left text-xs text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

function useChatSection(section: "pinned" | "projects" | "recents") {
  const [expanded, setExpanded] = useLocalStorage(
    `t3code:sidebar:${section}-expanded`,
    section === "recents",
    Schema.Boolean,
  );
  return { expanded, onToggle: () => setExpanded((value) => !value) };
}

// A pin or a change of settlement state shouldn't bump a conversation in either list.
function sortProjectChats(threads: readonly EnvironmentThreadShell[]) {
  return threads
    .map((thread) => ({
      thread,
      time: Date.parse(resolveThreadActivityTimestamp(thread) ?? thread.createdAt) || 0,
    }))
    .sort(
      (a, b) =>
        b.time - a.time ||
        a.thread.id.localeCompare(b.thread.id) ||
        a.thread.environmentId.localeCompare(b.thread.environmentId),
    )
    .map((entry) => entry.thread);
}

function chatPreview(
  chats: readonly EnvironmentThreadShell[],
  count: number,
  selected: EnvironmentThreadShell | undefined,
  section: "folder" | "recents",
) {
  if (chats.length <= count) return { rows: chats, hidden: EMPTY_THREADS };
  const active = selected ? chats.indexOf(selected, count) : -1;
  // Count the selected chat toward the page size so Show more always adds the promised rows.
  const end = section === "recents" && active !== -1 ? count - 1 : count;
  const rows = chats.slice(0, end);
  const hidden = chats.slice(end);
  if (active !== -1) rows.push(...hidden.splice(active - end, 1));
  return { rows, hidden };
}

export function useProjectChats(input: {
  groups: readonly SidebarProjectSnapshot[] | null;
  threads: readonly EnvironmentThreadShell[];
  scopeKey: string | null;
  keepEmpty: (group: SidebarProjectSnapshot) => boolean;
  environments: ReturnType<typeof useOlderSettledShelf>["environments"];
  activeKey: string | null;
}) {
  const pinned = useChatSection("pinned");
  const projects = useChatSection("projects");
  const recents = useChatSection("recents");
  const expandedById = useUiStateStore((s) => s.projectExpandedById);
  const setExpanded = useUiStateStore((s) => s.setProjectExpanded);
  const [showAllKeys, setShowAllKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [recentPage, setRecentPage] = useState({ scope: input.scopeKey, count: RECENT_PAGE_SIZE });
  if (input.groups === null) return null;

  const chats = sortProjectChats(input.threads);
  const selected =
    input.activeKey === null
      ? undefined
      : chats.find(
          (thread) =>
            scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === input.activeKey,
        );
  const pins = sortPinnedThreadsByOrderKey(chats.filter((thread) => thread.pinnedAt != null));
  const pinnedRows = pinned.expanded ? pins : EMPTY_THREADS;
  const grouped = groupSidebarThreadsByProject(
    input.groups,
    chats,
    (group) =>
      input.keepEmpty(group) ||
      group.memberProjectRefs.some(
        (ref) =>
          (input.environments.get(ref.environmentId)?.older?.counts.get(ref.projectId) ?? 0) > 0,
      ),
  );
  const folders = (projects.expanded ? grouped : []).map(({ group, threads }) => {
    const members = pinned.expanded ? threads.filter((thread) => thread.pinnedAt == null) : threads;
    const collapsed = !resolveProjectExpanded(expandedById, sidebarFolderExpansionKeys(group));
    if (collapsed) return { group, collapsed: true as const, rows: EMPTY_THREADS, hidden: members };
    const scopes = resolveOlderSettledScopes({
      environmentIds: [...new Set(group.memberProjectRefs.map((ref) => ref.environmentId))],
      projectRefs: group.memberProjectRefs,
    });
    const unloaded = unloadedOlderSettledCount({
      olderSettled: (id) => input.environments.get(id)?.older ?? null,
      scopes,
      threads,
    });
    const preview = chatPreview(members, PROJECT_FOLDER_PREVIEW_COUNT, selected, "folder");
    const showAll = showAllKeys.has(group.projectKey);
    return {
      group,
      collapsed: false as const,
      showAll,
      scopes,
      rows: showAll ? members : preview.rows,
      hidden: showAll ? EMPTY_THREADS : preview.hidden,
      totalCount: members.length + unloaded,
      moreCount: preview.hidden.length + unloaded,
    };
  });

  // A chat has only one keyboard shortcut and drag id. An open folder owns its
  // older chats too, so they stay behind Show more when its preview is full.
  const openProjects = new Set(
    folders.flatMap(({ collapsed, group }) =>
      collapsed ? [] : group.memberProjectRefs.map(scopedProjectKey),
    ),
  );
  const recent = chats.filter(
    (thread) =>
      (openProjects.size === 0 || !openProjects.has(scopedProjectKey(thread))) &&
      (thread.pinnedAt == null || (!pinned.expanded && thread === selected)),
  );
  const count = recentPage.scope === input.scopeKey ? recentPage.count : RECENT_PAGE_SIZE;
  const preview = recents.expanded
    ? chatPreview(recent, count, selected, "recents")
    : { rows: EMPTY_THREADS, hidden: recent };
  const more = Math.min(preview.hidden.length, RECENT_PAGE_SIZE);

  return {
    pinned: {
      ...pinned,
      shown: pins.length > 0,
      rows: pinnedRows,
      hidden: pinned.expanded ? EMPTY_THREADS : pins,
    },
    projects: { ...projects, shown: grouped.length > 0, folders },
    recents: {
      ...recents,
      ...preview,
      shown: recent.length > 0,
      canPage: recents.expanded && recent.length > RECENT_PAGE_SIZE,
      more,
      changePage: () =>
        setRecentPage({
          scope: input.scopeKey,
          count: more ? count + RECENT_PAGE_SIZE : RECENT_PAGE_SIZE,
        }),
    },
    orderedThreads: [...pinnedRows, ...folders.flatMap((folder) => folder.rows), ...preview.rows],
    layoutKey: [
      pinned.expanded,
      projects.expanded,
      recents.expanded,
      count,
      ...folders.map(
        (folder) => `${folder.group.projectKey}:${folder.collapsed}:${folder.showAll}`,
      ),
    ].join("\n"),
    toggleFolder: (group: SidebarProjectSnapshot) => {
      const keys = sidebarFolderExpansionKeys(group);
      setExpanded(keys, !resolveProjectExpanded(expandedById, keys));
    },
    toggleFolderHistory: (key: string) =>
      setShowAllKeys((current) => {
        const next = new Set(current);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
  };
}

// Mount the paged history only for projects the user explicitly expanded with Show more.
// Keep it mounted after the last page arrives so those rows remain in the thread registry.
function ProjectChatHistory({
  scopes,
  threads,
  totalCount,
  folderRow,
}: {
  readonly scopes: ReadonlyArray<OlderSettledScope>;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly totalCount: number;
  readonly folderRow: string;
}) {
  const gt = useGT();
  const history = useOlderSettledShelf({
    scopes,
    expanded: true,
    visibleCount: totalCount > threads.length ? totalCount : 0,
  });
  const failed = useOlderSettledShelfGrowth(history, threads.filter(history.isListed));
  if (totalCount <= threads.length) return null;
  return (
    <li className="list-none">
      <button
        type="button"
        data-sidebar-row={`${folderRow}:history`}
        data-sidebar-parent={folderRow}
        disabled={!failed}
        onClick={history.retry}
        className={cn(REVEAL_ROW_CLASS_NAME, "ps-9")}
      >
        {failed ? gt`Could not load older threads. Retry` : gt`Loading`}
      </button>
    </li>
  );
}

function ChatListMore({
  parent,
  count,
  onClick,
}: {
  parent: string;
  count: number;
  onClick: () => void;
}) {
  const gt = useGT();
  return (
    <li className="list-none">
      <button
        type="button"
        data-sidebar-row={`${parent}:more`}
        data-sidebar-parent={parent}
        onClick={onClick}
        className={cn(REVEAL_ROW_CLASS_NAME, parent.startsWith("folder:") && "ps-9")}
      >
        {count > 0
          ? gt`${plural({ count }, { one: part`Show ${{ count }} more`, other: part`Show ${{ count }} more` })}`
          : gt`Show less`}
        <ChevronDownIcon
          aria-hidden
          className={cn("size-3 shrink-0", count === 0 && "rotate-180")}
        />
      </button>
    </li>
  );
}

export function SidebarProjectChats({
  list,
  onAddProject,
  renderThread,
  ...actions
}: {
  list: NonNullable<ReturnType<typeof useProjectChats>>;
  onAddProject: () => void;
  renderThread: (thread: EnvironmentThreadShell, parent: string) => ReactNode;
} & Pick<
  ComponentProps<typeof SidebarProjectFolderHeader>,
  "onDragProject" | "draggedProject" | "onDropProject" | "onContextMenu" | "onNewThread"
>) {
  const gt = useGT();
  const { pinned, projects, recents } = list;
  return (
    <>
      {pinned.shown ? (
        <ProjectChatSectionHeader
          section="pinned"
          label={gt({ context: "sidebar section" })`Pinned`}
          expanded={pinned.expanded}
          onToggle={pinned.onToggle}
          hiddenThreads={pinned.hidden}
        />
      ) : null}
      {pinned.rows.map((thread) => renderThread(thread, "shelf:pinned"))}
      {projects.shown ? (
        <ProjectChatSectionHeader
          section="projects"
          label={gt`Projects`}
          expanded={projects.expanded}
          onToggle={projects.onToggle}
          onAddProject={onAddProject}
        />
      ) : null}
      {projects.folders.map((folder) => {
        const folderRow = sidebarFolderRowId(folder.group.projectKey);
        return (
          <Fragment key={folderRow}>
            <SidebarProjectFolderHeader
              {...actions}
              group={folder.group}
              collapsed={folder.collapsed}
              hiddenThreads={folder.hidden}
              onToggle={list.toggleFolder}
            />
            {folder.rows.map((thread) => renderThread(thread, folderRow))}
            {folder.showAll ? (
              <ProjectChatHistory
                scopes={folder.scopes}
                threads={folder.rows}
                totalCount={folder.totalCount}
                folderRow={folderRow}
              />
            ) : null}
            {!folder.collapsed && folder.moreCount > 0 ? (
              <ChatListMore
                parent={folderRow}
                count={folder.showAll ? 0 : folder.moreCount}
                onClick={() => list.toggleFolderHistory(folder.group.projectKey)}
              />
            ) : null}
          </Fragment>
        );
      })}
      {recents.shown ? (
        <ProjectChatSectionHeader
          section="recents"
          label={gt({ context: "sidebar section for recent conversations" })`Recents`}
          expanded={recents.expanded}
          onToggle={recents.onToggle}
          hiddenThreads={recents.hidden}
        />
      ) : null}
      {recents.rows.map((thread) => renderThread(thread, "shelf:recents"))}
      {recents.canPage ? (
        <ChatListMore parent="shelf:recents" count={recents.more} onClick={recents.changePage} />
      ) : null}
    </>
  );
}
