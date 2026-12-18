import { lazy, Suspense, useState } from "react";
import { useSearch } from "@tanstack/react-router";
import { useGT } from "gt-react";
import {
  OrbitIcon,
  CheckIcon,
  GlobeIcon,
  LayoutDashboardIcon,
  PanelsTopLeftIcon,
  PlusIcon,
  PuzzleIcon,
  Settings2Icon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { isElectron } from "../../env";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { BoardPicker, ProjectPicker } from "./DashboardPickers";
import { BoardMark } from "./boardPresets";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { useDashboardState } from "./dashboardState";
import { useDashboard, useTargets, type Personal, type Space } from "./useDashboard";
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

import { isSection, type Section } from "../studio/studioRoute";
const StudioPage = lazy(() => import("../studio/StudioPage"));
export function Dashboard() {
  const { view, studioProject, surface } = useSearch({ from: "/_chat/dashboard" });
  const personal = useDashboardState();
  const targets = useTargets(personal.board, studioProject);
  const key = JSON.stringify([personal.key, personal.board.id, targets.env, targets.project?.id]);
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

export function DashboardSession({
  personal,
  targets,
  gallery,
  community = false,
  studio,
  surface,
}: {
  personal: Personal;
  targets: ReturnType<typeof useTargets>;
  gallery: boolean;
  community?: boolean;
  studio?: Section | undefined;
  surface?: string | undefined;
}) {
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
      <div
        key={activeView}
        className="@container scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        <div className="mx-auto w-full max-w-[1180px] space-y-5 px-4 py-5 @2xl:px-8 @2xl:py-8">
          {studio ? (
            <Suspense fallback={<p role="status">{gt`Opening Studio…`}</p>}>
              <StudioPage space={space} section={studio} surface={surface} />
            </Suspense>
          ) : community ? (
            <CommunityGallery key={revision} space={space} />
          ) : gallery ? (
            <AddonGallery space={space} />
          ) : (
            <>
              <BoardToolbar space={space} />
              <DashboardBoard space={space} />
            </>
          )}
        </div>
      </div>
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
    <ProjectTools project={project} space={space}>
      {content}
    </ProjectTools>
  ) : (
    content
  );
}

function BoardToolbar({ space }: { space: Space }) {
  const gt = useGT();
  const { editing, customize, show } = space;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 max-w-full">
          <div className="flex items-center gap-1">
            <div className="mr-1.5">
              <BoardMark theme={space.board.theme} />
            </div>
            <h1 className="truncate text-2xl font-semibold tracking-tight" dir="auto">
              {space.title}
            </h1>
            <BoardPicker space={space} compact />
            <Button
              variant="ghost-muted"
              size="icon-sm"
              title={gt`Manage dashboards`}
              aria-label={gt`Manage dashboards`}
              onClick={() => show({ mode: "boards" })}
            >
              <Settings2Icon />
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={editing ? "default" : "outline"}
            size="sm"
            onClick={() => customize(!editing)}
          >
            {editing ? <CheckIcon /> : <SlidersHorizontalIcon />}
            {editing ? gt`Done` : gt`Customize`}
          </Button>
          <Button
            variant={editing ? "outline" : "default"}
            size="sm"
            onClick={() => space.visit("gallery")}
          >
            <PlusIcon />
            {gt`Add cards`}
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="max-w-full min-w-0">
          <ProjectPicker space={space} />
        </div>
        <Button variant="ghost" size="sm" onClick={() => space.draft()} disabled={!space.canChat}>
          <PlusIcon />
          {gt`New thread`}
        </Button>
      </div>
      {editing ? (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <PanelsTopLeftIcon className="mt-0.5 size-4 shrink-0" />
          {gt`Drag cards or use the arrows. Changes save on this device.`}
        </p>
      ) : null}
    </div>
  );
}
