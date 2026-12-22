import { lazy, Suspense, useRef, useState, type ReactNode } from "react";
import * as Schema from "effect/Schema";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useSearch } from "@tanstack/react-router";
import { useGT } from "gt-react";
import {
  OrbitIcon,
  LightbulbIcon,
  XIcon,
  CheckIcon,
  GlobeIcon,
  LayoutDashboardIcon,
  PanelsTopLeftIcon,
  PlusIcon,
  PuzzleIcon,
  Settings2Icon,
  SlidersHorizontalIcon,
  EllipsisIcon,
} from "lucide-react";
import { useAtomValue } from "@effect/atom-react";
import {
  deriveProviderInstanceEntries,
  isProviderInstancePickerReady,
} from "../../providerInstances";
import { useEnvironment, useEnvironmentProviders } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { Atom } from "effect/reactivity";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { useScratchProject } from "../../hooks/useScratchProject";
import { isElectron } from "../../env";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { BoardPicker } from "./DashboardPickers";
import { BoardMark } from "./boardPresets";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { useDashboardState } from "./dashboardState";
import { projectKey, useDashboard, useTargets, type Personal, type Space } from "./useDashboard";
import { DashboardBoard } from "./DashboardBoard";
import { DashboardSettings } from "./DashboardSettings";
import { DashboardTransfer } from "./DashboardTransfer";
import { AddonGallery } from "./AddonGallery";
import { CommunityGallery } from "./CommunityGallery";
import { PublishDirect } from "./PublishDirect";
import { ChoosePublicAddon } from "./CommunityActions";
import { AddonDetails } from "./AddonDetails";
import { AddonEditor } from "./AddonEditor";
import { ProjectTools } from "./DashboardTools";
import { AgentWidgets, PublicWidgets } from "./AgentWidgets";
import { DashboardComposer } from "./DashboardComposer";
import type { WidgetDraft } from "./WidgetMaker";
import { useStudio } from "../studio/studio";

import { isSection, type Section } from "../studio/studioRoute";
const StudioPage = lazy(() => import("../studio/StudioPage"));
export function Dashboard() {
  const { view, studioProject, surface } = useSearch({ from: "/_chat/dashboard" });
  const personal = useDashboardState();
  const targets = useTargets(personal.board, studioProject);
  const key = JSON.stringify([personal.key, personal.board.id]);
  return (
    <DashboardSession
      key={key}
      personal={personal}
      targets={targets}
      studio={isSection(view) ? view : undefined}
      surface={surface}
      gallery={view === "gallery"}
      community={view === "community"}
    />
  );
}

type DashboardProps = {
  personal: Personal;
  targets: ReturnType<typeof useTargets>;
  gallery: boolean;
  community?: boolean;
  studio?: Section | undefined;
  surface?: string | undefined;
};
export function DashboardSession(props: DashboardProps) {
  const home = useHome();
  return (
    <DashboardContent
      {...props}
      key={JSON.stringify([props.targets.env, props.targets.project?.id])}
      home={home}
    />
  );
}
function DashboardContent({
  personal,
  targets,
  gallery,
  community = false,
  studio,
  surface,
  home,
}: DashboardProps & { home: Home }) {
  const space = useDashboard(personal, targets, gallery, studio, surface);
  const [revision, refreshCommunity] = useState(0);
  const { panel, project } = space;
  const gt = useGT();
  const tabs = [
    { id: "dashboard", label: gt`Dashboard`, Icon: LayoutDashboardIcon },
    { id: "missions", label: gt`Studio`, Icon: OrbitIcon },
    { id: "gallery", label: gt`Add-ons`, Icon: PuzzleIcon },
    { id: "community", label: gt`Community`, Icon: GlobeIcon },
  ] as const;
  const activeView = studio
    ? "missions"
    : community
      ? "community"
      : gallery
        ? "gallery"
        : "dashboard";
  const content = (
    <SidebarInset
      {...workspaceAreaProps("dashboard", 1, gt`Dashboard`)}
      role="main"
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader electron={isElectron} className="border-b">
        <nav
          aria-label={gt`Dashboard`}
          className="@container flex min-w-0 flex-1 items-center gap-1 [-webkit-app-region:no-drag]"
        >
          {tabs.map(({ id, label, Icon }) => {
            const active = id === activeView;
            return (
              <button
                type="button"
                key={id}
                aria-label={label}
                aria-current={active ? "page" : undefined}
                onClick={() => space.visit(id)}
                className={cn(
                  "inline-flex h-7 min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  active
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className={active ? "truncate" : "hidden truncate @md:inline"}>{label}</span>
              </button>
            );
          })}
        </nav>
      </WorkspacePageHeader>
      {activeView === "dashboard" ? (
        project ? (
          <ProjectHome space={space} project={project} home={home} />
        ) : (
          <WelcomeHome space={space} home={home} />
        )
      ) : (
        <DashboardScroll key={activeView}>
          {studio ? (
            <Suspense fallback={<p role="status">{gt`Opening Studio…`}</p>}>
              <StudioPage space={space} section={studio} surface={surface} />
            </Suspense>
          ) : community ? (
            <CommunityGallery key={revision} space={space} />
          ) : (
            <AddonGallery space={space} />
          )}
        </DashboardScroll>
      )}
      {panel?.mode === "boards" ? <DashboardSettings space={space} /> : null}
      {panel?.mode === "transfer" ? (
        <DashboardTransfer space={space} file={panel.file} importing={panel.importing} />
      ) : null}
      {panel?.mode === "choose-public" ? <ChoosePublicAddon space={space} /> : null}
      {panel?.mode === "new" || panel?.mode === "new-public" || panel?.mode === "edit" ? (
        <AddonEditor
          space={space}
          forCommunity={panel.mode === "new-public"}
          initial={panel.mode === "edit" ? panel.entry : null}
        />
      ) : null}
      {panel?.mode === "public" && panel.entry.addon ? (
        <PublishDirect
          key={panel.entry.id}
          space={space}
          item={panel.entry}
          onPublished={() => refreshCommunity((n) => n + 1)}
        />
      ) : null}
      {panel && "entry" in panel && panel.mode !== "edit" && panel.mode !== "public" ? (
        <AddonDetails
          key={panel.mode + panel.entry.id}
          space={space}
          item={panel.entry}
          mode={panel.mode}
        />
      ) : null}
    </SidebarInset>
  );
  return project ? (
    <ProjectTools
      project={project}
      space={space}
      insert={(text) => {
        if (!home.composer.current) return space.draft(text);
        home.composer.current(text);
        return true;
      }}
    >
      {content}
    </ProjectTools>
  ) : (
    content
  );
}

function DashboardScroll({ children }: { children: ReactNode }) {
  return (
    <div className="@container scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="mx-auto w-full max-w-[1180px] space-y-5 px-4 py-4 @2xl:px-7 @2xl:py-5">
        {children}
      </div>
    </div>
  );
}

function useHome() {
  const [message] = useState(() => Atom.make(""));
  const composer = useRef<((prompt: string) => void) | null>(null);
  const [widget, setWidget] = useState<{ forProject: string; draft: WidgetDraft } | null>(null);
  const ask = (prompt: string) => composer.current?.(prompt);
  const edit = (project: NonNullable<Space["project"]>, draft: WidgetDraft | null) =>
    setWidget(draft ? { forProject: projectKey(project), draft } : null);
  return { message, composer, ask, widget, edit };
}
type Home = ReturnType<typeof useHome>;

function WelcomeHome({ space, home }: { space: Space; home: Home }) {
  const scratch = useScratchProject();
  const target = scratch.scratchEnvironmentId(space.env);
  const [opening, setOpening] = useState(false);
  const canCreate = useAtomValue(serverEnvironment.upsertScheduledTask.permissionAtom(target));
  const providers = useEnvironmentProviders();
  const available =
    target &&
    deriveProviderInstanceEntries(providers.get(target) ?? []).some(isProviderInstancePickerReady);
  const env = useEnvironment(target);
  const supported = env?.serverConfig?.environment.capabilities.scheduledTaskWidgets;
  const newThread = useNewThreadHandler();
  const [draft, edit] = useState<WidgetDraft | null>(null);
  async function start(prompt?: string, widget?: WidgetDraft) {
    if (!target || opening) return false;
    setOpening(true);
    try {
      const project = await scratch.openScratchProject(target);
      if (!project) return false;
      if (widget) {
        home.edit(project, widget);
        return space.select(project);
      }
      return !!(await newThread(scopeProjectRef(project.environmentId, project.id), {
        prompt: prompt ?? "",
      }));
    } finally {
      setOpening(false);
    }
  }
  return (
    <>
      <DashboardScroll>
        <BoardToolbar space={space} addWidget={() => edit({})} />
        <PublicWidgets
          space={space}
          draft={draft}
          edit={edit}
          ask={home.ask}
          onAgent={
            target && available && supported && canCreate
              ? async (widget) => {
                  await start(undefined, widget);
                }
              : undefined
          }
        />
        <DashboardBoard space={space} />
      </DashboardScroll>
      <DashboardComposer
        space={space}
        message={home.message}
        composer={home.composer}
        start={target && !opening ? start : undefined}
      />
    </>
  );
}

function ProjectHome({
  space,
  project,
  home,
}: {
  space: Space;
  project: NonNullable<Space["project"]>;
  home: Home;
}) {
  const studio = useStudio(space, project);
  const env = useEnvironment(project.environmentId);
  const supported = env?.serverConfig?.environment.capabilities.scheduledTaskWidgets;
  const draft = home.widget?.forProject === projectKey(project) ? home.widget.draft : null;
  const edit = (draft: WidgetDraft | null) => home.edit(project, draft);
  return (
    <>
      <DashboardScroll>
        <BoardToolbar space={space} addWidget={() => edit({})} />
        {supported ? (
          <AgentWidgets space={space} studio={studio} draft={draft} edit={edit} ask={home.ask} />
        ) : (
          <PublicWidgets space={space} draft={draft} edit={edit} ask={home.ask} />
        )}
        <DashboardBoard space={space} />
      </DashboardScroll>
      <DashboardComposer
        space={space}
        studio={studio}
        message={home.message}
        composer={home.composer}
      />
    </>
  );
}

function BoardToolbar({ space, addWidget }: { space: Space; addWidget: () => void }) {
  const gt = useGT();
  const { editing, customize, show } = space;
  const [hideIntro, setHideIntro] = useLocalStorage(
    "aimax.dashboard.hide-intro.v1",
    false,
    Schema.Boolean,
  );
  return (
    <div className="space-y-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 @md:flex-nowrap">
        <div className="flex min-w-0 items-center gap-1">
          <div className="mr-1.5 hidden @md:block">
            <BoardMark theme={space.board.theme} />
          </div>
          <h1
            className="truncate text-base font-semibold tracking-tight @md:text-lg @lg:text-2xl"
            dir="auto"
          >
            {space.title}
          </h1>
          <BoardPicker space={space} compact />
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {editing ? (
            <Button size="sm" onClick={() => customize(false)}>
              <CheckIcon />
              {gt`Done`}
            </Button>
          ) : (
            <Button size="sm" onClick={addWidget}>
              <PlusIcon />
              {gt`Add widget`}
            </Button>
          )}
          <Menu>
            <MenuTrigger
              render={
                <Button
                  variant="ghost-muted"
                  size="icon-sm"
                  title={gt`Dashboard options`}
                  aria-label={gt`Dashboard options`}
                />
              }
            >
              <EllipsisIcon />
            </MenuTrigger>
            <MenuPopup align="end">
              {!editing ? (
                <MenuItem onClick={() => customize(true)}>
                  <SlidersHorizontalIcon />
                  {gt`Customize`}
                </MenuItem>
              ) : null}
              {hideIntro ? (
                <MenuItem onClick={() => setHideIntro(false)}>
                  <LightbulbIcon />
                  {gt`Show dashboard tip`}
                </MenuItem>
              ) : null}
              <MenuItem onClick={() => show({ mode: "boards" })}>
                <Settings2Icon />
                {gt`Manage dashboards`}
              </MenuItem>
              <MenuItem onClick={() => space.visit("gallery")}>
                <PuzzleIcon />
                {gt`Browse add-ons`}
              </MenuItem>
            </MenuPopup>
          </Menu>
        </div>
      </div>
      {!editing && !hideIntro ? (
        <div className="flex items-center gap-2 text-xs leading-5 text-muted-foreground">
          <LightbulbIcon className="size-4 shrink-0 text-info-foreground" aria-hidden />
          <p>{gt`Ask about a finding to start a chat, or choose Add widget to follow a topic on your schedule.`}</p>
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label={gt`Dismiss dashboard tip`}
            onClick={() => setHideIntro(true)}
          >
            <XIcon />
          </Button>
        </div>
      ) : null}
      {editing ? (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <PanelsTopLeftIcon className="mt-0.5 size-4 shrink-0" />
          {gt`Drag cards or use the arrows. Changes save on this device.`}
        </p>
      ) : null}
    </div>
  );
}
