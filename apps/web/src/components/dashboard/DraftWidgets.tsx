import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { useGT } from "gt-react";
import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { useEnvironment } from "../../state/environments";
import { useProjectAgent } from "../studio/studio";
import { Button } from "../ui/button";
import { AgentWidgets, PublicWidgets } from "./AgentWidgets";
import { useDashboardState } from "./dashboardState";
import { useProjectChat } from "./useDashboard";
import type { WidgetDraft } from "./WidgetMaker";

export default function DraftWidgets({
  project,
  ask,
}: {
  project: EnvironmentProject;
  ask: (prompt: string) => void;
}) {
  const gt = useGT();
  const { key, board } = useDashboardState();
  const chat = useProjectChat(project);
  const environment = useEnvironment(project.environmentId);
  const connecting = environment?.connection.phase !== "connected";
  const space = { key, board, project, ...chat, connecting, editing: false };
  const agent = useProjectAgent(space, project);
  const supported =
    environment?.serverConfig?.environment.capabilities.scheduledTaskWidgets === true;
  const [draft, edit] = useState<WidgetDraft | null>(null);
  return (
    <div className="mx-auto w-full max-w-[1180px] space-y-2 py-3 @5xl:space-y-3 @5xl:py-5">
      <div className="flex flex-wrap items-center justify-between gap-2 @md:flex-nowrap">
        <h2 className="truncate text-lg font-semibold tracking-tight">{gt`Dashboard`}</h2>
        <Button size="sm" onClick={() => edit({})}>
          <PlusIcon />
          {gt`Add widget`}
        </Button>
      </div>
      {supported ? (
        <AgentWidgets space={space} studio={agent} draft={draft} edit={edit} ask={ask} />
      ) : (
        <PublicWidgets space={space} draft={draft} edit={edit} ask={ask} />
      )}
    </div>
  );
}
