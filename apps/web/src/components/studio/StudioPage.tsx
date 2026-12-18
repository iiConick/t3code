import { lazy, Suspense } from "react";
import { useGT } from "gt-react";
import {
  OrbitIcon,
  NetworkIcon,
  GitBranchIcon,
  WorkflowIcon,
  PawPrintIcon,
  FlaskConicalIcon,
  MicroscopeIcon,
  PanelsTopLeftIcon,
  WrenchIcon,
} from "lucide-react";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { ProjectPicker } from "../dashboard/DashboardPickers";
import type { Space } from "../dashboard/useDashboard";
import { BrainButton } from "../chat/ProjectBrain";
import { cn } from "../../lib/utils";
import { useStudio } from "./studio";
import type { Section } from "./studioRoute";
import { Missions } from "./Missions";

const Playground = lazy(() => import("./Labs").then((module) => ({ default: module.Playground })));
const ResearchLab = lazy(() =>
  import("./Labs").then((module) => ({ default: module.ResearchLab })),
);
const InteractiveApps = lazy(() =>
  import("./Apps").then((module) => ({ default: module.InteractiveApps })),
);
type Page = { space: Space; section: Section; surface?: string | undefined };
export default function StudioPage(props: Page) {
  const gt = useGT();
  const { space, section } = props;
  const items = [
    ["missions", gt`Missions`, NetworkIcon],
    ["parallel", gt`Parallel`, GitBranchIcon],
    ["workflows", gt`Workflows`, WorkflowIcon],
    ["control", gt`Pup`, PawPrintIcon],
    ["playground", gt`Playground`, FlaskConicalIcon],
    ["research", gt`Research`, MicroscopeIcon],
    ["apps", gt`Apps`, PanelsTopLeftIcon],
    ["improve", gt`Improve T3`, WrenchIcon],
  ] as const;
  return (
    <section data-studio="" className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <OrbitIcon className="size-5 text-muted-foreground" />
          {gt`Agent Studio`}
        </h1>
        <div className="flex min-w-0 max-w-full items-center gap-2">
          <ProjectPicker space={space} />
          <BrainButton />
        </div>
      </div>
      <nav
        aria-label={gt`Studio tools`}
        className="grid grid-cols-4 items-center gap-1 border-b pb-3 @xl:flex @xl:flex-wrap"
      >
        {items.map(([id, label, Icon]) => (
          <button
            type="button"
            key={id}
            aria-current={id === section ? "page" : undefined}
            className={cn(
              "flex min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-md px-0.5 py-1.5 text-2xs @xl:flex-row @xl:px-2.5 @xl:text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              section === id
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
            onClick={() => space.visit(id)}
          >
            <Icon aria-hidden className="size-3.5" />
            <span className="max-w-full truncate">{label}</span>
          </button>
        ))}
      </nav>
      {space.project ? (
        <Workspace {...props} project={space.project} />
      ) : (
        <p className="text-sm text-muted-foreground">{gt`Choose a project to open Studio. If the project is missing, reconnect its server or create a project first.`}</p>
      )}
    </section>
  );
}
function Workspace({ space, section, surface, project }: Page & { project: EnvironmentProject }) {
  const gt = useGT();
  const studio = useStudio(space, project);
  return (
    <Suspense fallback={<p role="status">{gt`Opening tool…`}</p>}>
      {section === "apps" ? (
        <InteractiveApps studio={studio} />
      ) : section === "research" ? (
        <ResearchLab studio={studio} />
      ) : section === "playground" ? (
        <Playground studio={studio} />
      ) : (
        <Missions
          key={section + ":" + surface}
          studio={studio}
          kind={section}
          surface={surface}
          visit={space.visit}
        />
      )}
    </Suspense>
  );
}
