import { useState, type ReactNode } from "react";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { resolveProvidersForCwd } from "@t3tools/client-runtime/providerSkills";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import { providerInstanceEntriesFor } from "../../providerInstances";
import { useEnvironmentProviders } from "../../state/environments";
import { librarianModel } from "../chat/projectBrain.logic";
import { ProjectBrainProvider, useProjectBrain } from "../chat/ProjectBrain";
import { SkillStudioProvider } from "../chat/SkillStudio";
import type { Space } from "./useDashboard";

export function ProjectTools({
  space,
  project,
  insert,
  children,
}: {
  space: Space;
  project: EnvironmentProject;
  insert: (text: string) => boolean;
  children: ReactNode;
}) {
  // Keep the chosen project checkout and chat fixed throughout Skill Manager review.
  const roots = space.threads.filter((t) => !t.worktreePath);
  const [anchor, setAnchor] = useState(roots[0]?.id);
  const target = roots.find((t) => t.id === anchor) ?? roots[0];
  if (target?.id !== anchor) setAnchor(target?.id);
  const env = project.environmentId;
  const ref = scopeProjectRef(env, project.id);
  const providers = useEnvironmentProviders().get(env) ?? [];
  const settings = useEnvironmentSettings(env);
  const entries = providerInstanceEntriesFor(
    resolveProvidersForCwd(providers, project.workspaceRoot),
    settings,
    project.id,
  );
  const model = librarianModel(
    entries,
    target?.modelSelection ?? project.defaultModelSelection ?? undefined,
  );
  const brain = useProjectBrain({
    providers: entries,
    project: ref,
    threadId: null,
    routeKey: "dashboard",
    newChat: true,
    finished: null,
  });
  return (
    <SkillStudioProvider
      thread={target ? scopeThreadRef(env, target.id) : null}
      project={project.title}
      model={model?.model ?? null}
      insert={space.draft}
    >
      <ProjectBrainProvider
        brain={brain}
        projectName={project.title}
        model={model}
        insert={insert}
        openSource={(clip) => {
          if (clip.source) space.openThread(clip.source);
        }}
      >
        {children}
      </ProjectBrainProvider>
    </SkillStudioProvider>
  );
}
