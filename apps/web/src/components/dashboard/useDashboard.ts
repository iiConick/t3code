import type { Section } from "../studio/studioRoute";
import { useRef, useState } from "react";
import { useGT } from "gt-react";
import { useNavigate } from "@tanstack/react-router";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { AuthOrchestrationOperateScope, type ThreadId } from "@t3tools/contracts";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { useProjects, useVisibleThreadShells } from "../../state/entities";
import { useEnvironment, useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { useEnvironmentScope, useEnvironmentSessionId } from "../../state/session";
import { buildThreadRouteParams } from "../../threadRoutes";
import { toastManager } from "../ui/toast";
import { installedId, useCatalog, type Entry } from "./catalog";
import { updateBoard, attach, detach, type Board } from "./dashboard.logic";
import type { useDashboardState } from "./dashboardState";
import { useSharedAddons } from "./useSharedAddons";
import type { DashboardFile } from "./portableLayout";

export type Personal = ReturnType<typeof useDashboardState>;
export type Panel =
  | { mode: "boards" | "new" | "choose-public" | "new-public" }
  | { mode: "transfer"; file: DashboardFile; importing: boolean }
  | { mode: "public"; entry: Entry }
  | { mode: "inspect" | "edit" | "publish" | "unlist" | "forget"; entry: Entry };
export const projectKey = (project: EnvironmentProject) =>
  JSON.stringify([project.environmentId, project.id]);
export function useTargets(saved: Board, studioProject?: string) {
  const board = studioProject ? { ...saved, project: studioProject } : saved;
  const projects = useProjects().filter((p) => !p.archivedAt);
  const primary = usePrimaryEnvironmentId();
  const project =
    board.project === null
      ? (projects.find((p) => p.environmentId === primary && !p.isScratch) ??
        projects.find((p) => !p.isScratch) ??
        projects[0])
      : projects.find((p) => projectKey(p) === board.project);
  const env = project?.environmentId ?? (board.project === null ? primary : null);
  return { projects, project, env };
}

export function useProjectChat(project: EnvironmentProject | undefined) {
  const navigate = useNavigate();
  const canChat =
    useEnvironmentScope(project?.environmentId ?? null, AuthOrchestrationOperateScope) && !!project;
  const threads = useVisibleThreadShells()
    .filter(
      (t) =>
        project &&
        t.environmentId === project.environmentId &&
        t.projectId === project.id &&
        !t.archivedAt,
    )
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  function openThread(id: ThreadId) {
    if (!project) return;
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(project.environmentId, id)),
    });
  }
  return { canChat, threads, openThread };
}

export function useDashboard(
  personal: Personal,
  targets: ReturnType<typeof useTargets>,
  gallery: boolean,
  studio?: Section,
  surface?: string,
) {
  const gt = useGT();
  const { board, state, save } = personal;
  const { project, env, projects } = targets;
  const { environments } = useEnvironments();
  const host = useEnvironment(env);
  const sessionId = useEnvironmentSessionId(env);
  const connecting =
    !!env &&
    !sessionId &&
    (!host ||
      host.connection.phase === "available" ||
      host.connection.phase === "connecting" ||
      host.connection.phase === "connected");
  const navigate = useNavigate();
  const newThread = useNewThreadHandler();
  const { canChat, threads, openThread } = useProjectChat(project);
  const [panel, show] = useState<Panel | null>(null);
  const [editing, customize] = useState(false);
  const catalog = useCatalog(state.library);
  const sharing = useSharedAddons(
    env,
    gallery || panel?.mode === "publish" || panel?.mode === "unlist",
  );
  const title = board.name || gt`My dashboard`;
  const hostName = host?.label ?? env ?? gt`Server unavailable`;
  function label(p: EnvironmentProject) {
    const hostLabel = environments.find((e) => e.environmentId === p.environmentId)?.label;
    return environments.length > 1 && hostLabel ? p.title + " · " + hostLabel : p.title;
  }
  function change(edit: (b: Board) => Board) {
    return save((s) => updateBoard(s, board.id, edit));
  }
  function select(p: EnvironmentProject) {
    if (studio) {
      void navigate({
        to: "/dashboard",
        search: { view: studio, studioProject: projectKey(p), ...(surface ? { surface } : {}) },
      });
      return true;
    }
    return change((b) => ({ ...b, project: projectKey(p) }));
  }
  // Return to the first addition even on a long board. The grid mounts only after routing.
  const addedAt = useRef<number | null>(null);
  function revealAddedCards(grid: HTMLDivElement | null) {
    if (!grid || addedAt.current === null) return;
    const first = grid.children.item(addedAt.current);
    addedAt.current = null;
    if (first instanceof HTMLElement) {
      first.focus({ preventScroll: true });
      first.scrollIntoView({ block: "nearest" });
    }
  }
  function visit(view: Section | "dashboard" | "gallery" | "community", firstNewCard?: number) {
    addedAt.current = firstNewCard ?? null;
    void navigate({
      to: "/dashboard",
      search:
        view === "dashboard"
          ? {}
          : {
              view,
              ...(studio && project && view !== "gallery" && view !== "community"
                ? { studioProject: projectKey(project) }
                : {}),
            },
    });
  }
  function draft(prompt?: string) {
    if (!project || !canChat) return false;
    const error = () => toastManager.add({ type: "error", title: gt`Couldn’t start a new thread` });
    void newThread(
      scopeProjectRef(project.environmentId, project.id),
      prompt === undefined ? {} : { prompt },
    ).then((opened) => {
      if (!opened) error();
    }, error);
    return true;
  }
  function current(entry: Entry) {
    const id = installedId(entry, state.library);
    return board.cards.some((card) => card.id === id);
  }
  function add(item: Entry) {
    if (current(item)) return true;
    if (item.origin === "community" || item.origin === "file")
      return personal.saveCopy(item.addon, item.origin === "file" ? "import" : "server");
    return personal.hasRoom() && change((b) => attach(b, item.id));
  }
  function remove(item: Entry) {
    const id = installedId(item, state.library);
    return id ? change((b) => detach(b, id)) : false;
  }
  return {
    ...personal,
    projects,
    project,
    env,
    threads,
    gallery,
    catalog,
    title,
    panel,
    show,
    editing,
    customize,
    sharing,
    hostName,
    connecting,
    canChat,
    label,
    change,
    select,
    visit,
    revealAddedCards,
    openThread,
    draft,
    current,
    add,
    remove,
  };
}
export type Space = ReturnType<typeof useDashboard>;
