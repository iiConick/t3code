import { studioReply } from "./labsReply";
import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react";
import { type SetStateAction } from "react";
import * as Schema from "effect/Schema";
import {
  isReasoningSelect,
  selectableProviderOptionChoices,
} from "@t3tools/client-runtime/model-traits";
import { resolveProvidersForCwd } from "@t3tools/client-runtime/providerSkills";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { type ModelSelection, ThreadId } from "@t3tools/contracts";
import { getLocalStorageItem, useLocalStorage } from "../../hooks/useLocalStorage";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import { newThreadId, newMessageId } from "../../lib/utils";
import {
  type ProviderInstanceEntry,
  providerInstanceEntriesFor,
  isProviderInstancePickerReady,
} from "../../providerInstances";
import { useEnvironmentProviders } from "../../state/environments";
import { orchestrationEnvironment } from "../../state/orchestration";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { chatGitStatusAtom, vcsEnvironment } from "../../state/vcs";
import { DEFAULT_INTERACTION_MODE } from "../../types";
import { projectKey, type Space } from "../dashboard/useDashboard";
import { toastManager } from "../ui/toast";

export type StudioModel = { id: string; label: string; selection: ModelSelection };
export type StudioLaunch = {
  title: string;
  prompt: string;
  modelId?: string | undefined;
  isolate?: boolean;
  baseBranch?: string | undefined;
};
export type RunState =
  | "pending"
  | "running"
  | "review"
  | "complete"
  | "failed"
  | "stopped"
  | "unknown";
export type Studio = {
  key: string;
  project: EnvironmentProject;
  canLaunch: boolean;
  models: readonly StudioModel[];
  providers?: readonly ProviderInstanceEntry[];
  launch: (input: StudioLaunch) => Promise<string>;
  open: (id: string) => void;
  status: (id: string) => RunState;
  read: (id: string, expectedPrompt?: string) => Promise<string>;
  readRun: (id: string, expectedPrompt?: string) => Promise<{ text: string; runId: string | null }>;
  prompts: (id: string) => Promise<string[]>;
  stop: (id: string) => Promise<void>;
  threads: readonly EnvironmentThreadShell[];
  branch: string | null;
  revision: string | null;
  dirty: boolean;
};

export function useStudioStore<T>(
  scope: string,
  name: string,
  initial: T,
  valid?: (raw: unknown) => raw is T,
): [T, (change: SetStateAction<T>) => boolean] {
  const gt = useGT();
  const key = studioKey(scope, name);
  const [value, set] = useLocalStorage<unknown, unknown>(key, initial, Schema.Unknown);
  function read(raw: unknown): T {
    if (
      raw == null ||
      (valid && !valid(raw)) ||
      Array.isArray(raw) !== Array.isArray(initial) ||
      typeof raw !== typeof initial
    )
      return initial;
    return raw as T;
  }
  return [
    read(value),
    (change) => {
      try {
        const previous = read(getLocalStorageItem(key, Schema.Unknown));
        const next =
          typeof change === "function" ? (change as (current: T) => T)(previous) : change;
        const serialized = JSON.stringify(next);
        if (serialized.length <= 1_500_000 && (!valid || valid(next))) {
          set(next);
          if (JSON.stringify(getLocalStorageItem(key, Schema.Unknown)) === serialized) return true;
        }
      } catch {
        /* Report storage failures in the workspace. */
      }
      toastManager.add({
        type: "error",
        title: gt`Couldn’t save Studio changes. Check local storage or remove older records.`,
      });
      return false;
    },
  ];
}
export function studioKey(scope: string, name: string) {
  return "t3:studio:v1:" + JSON.stringify([scope, name]);
}
function runState(t: EnvironmentThreadShell | undefined): RunState {
  if (!t) return "unknown";
  if (
    t.hasPendingApprovals ||
    t.hasPendingUserInput ||
    t.hasActionableProposedPlan ||
    t.pendingSubagentRequest
  )
    return "review";
  if (!t.latestRun) return t.visibleItemCount > 0 ? "complete" : "unknown";
  switch (t.latestRun.status) {
    case "completed":
      return "complete";
    case "failed":
      return "failed";
    case "cancelled":
    case "interrupted":
    case "rolled_back":
      return "stopped";
    case "running":
      return "running";
    case "waiting":
      return "review";
    default:
      return "pending";
  }
}
export type ProjectAgent = Pick<
  Studio,
  "key" | "project" | "canLaunch" | "models" | "providers" | "threads" | "open" | "status"
>;
export function useProjectAgent(
  space: Pick<Space, "key" | "threads" | "openThread" | "canChat" | "connecting">,
  project: EnvironmentProject,
): ProjectAgent {
  const gt = useGT();
  const environmentId = project.environmentId;
  const key = JSON.stringify([space.key, projectKey(project)]);
  const providers = useEnvironmentProviders().get(environmentId) ?? [];
  const settings = useEnvironmentSettings(environmentId);
  const entries = providerInstanceEntriesFor(
    resolveProvidersForCwd(providers, project.workspaceRoot),
    settings,
    project.id,
  );
  const models: StudioModel[] = [];
  const preferred = project.defaultModelSelection;
  for (const entry of entries.filter(isProviderInstancePickerReady)) {
    for (const model of entry.models) {
      const base = { instanceId: entry.instanceId, model: model.slug };
      const label = entry.displayName + " · " + model.name;
      const id = JSON.stringify([entry.instanceId, model.slug]);
      const row = { id, label, selection: base };
      const effort = model.capabilities?.optionDescriptors?.find(isReasoningSelect);
      if (preferred?.instanceId === entry.instanceId && preferred.model === model.slug) {
        const reasoning = preferred.options?.filter(
          (o) =>
            o.id === effort?.id &&
            effort &&
            selectableProviderOptionChoices(effort).some((c) => c.id === o.value),
        );
        models.unshift({
          id: id + ":project:" + JSON.stringify(reasoning ?? []),
          label:
            label +
            " · " +
            gt`Project default` +
            (reasoning?.length ? " · " + reasoning.map((o) => o.value).join(", ") : ""),
          selection: reasoning?.length ? { ...base, options: reasoning } : base,
        });
      }
      if (
        models[0]?.selection.model !== model.slug ||
        models[0]?.selection.instanceId !== entry.instanceId ||
        models[0]?.selection.options?.length
      )
        models.push(row);
      if (effort)
        for (const choice of selectableProviderOptionChoices(effort)) {
          models.push({
            id: JSON.stringify([entry.instanceId, model.slug, effort.id, choice.id]),
            label: label + " · " + choice.label,
            selection: { ...base, options: [{ id: effort.id, value: choice.id }] },
          });
        }
    }
  }
  return {
    key,
    project,
    providers: entries,
    models,
    threads: space.threads,
    canLaunch: space.canChat && !space.connecting && models.length > 0,
    open: (id) => space.openThread(ThreadId.make(id)),
    status: (id) => runState(space.threads.find((t) => t.id === id)),
  };
}

const submitting = new Set<string>();
export function useStudio(space: Space, project: EnvironmentProject): Studio {
  const gt = useGT();
  const environmentId = project.environmentId;
  const agent = useProjectAgent(space, project);
  const { key, models, canLaunch } = agent;
  const start = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const interrupt = useOrchestrationCommand(threadEnvironment.interruptTurn, {
    reportFailure: false,
  });
  const load = useAtomCommand(orchestrationEnvironment.threadTranscript, { reportFailure: false });
  const vcs = useAtomValue(
    chatGitStatusAtom(
      vcsEnvironment.status({ environmentId, input: { cwd: project.workspaceRoot } }),
    ),
  );
  const branch = vcs?.refName ?? null;
  function requireThread(id: string) {
    const t = space.threads.find((t) => t.id === id);
    if (!t) throw new Error(gt`This chat is unavailable in the selected project.`);
    return t;
  }
  async function transcript(id: string) {
    const result = await load({ environmentId, input: { threadId: requireThread(id).id } });
    if (result._tag !== "Success") throw squashAtomCommandFailure(result);
    return result.value.items.map((row) => row.item);
  }
  async function readRun(id: string, expectedPrompt?: string) {
    const latest = requireThread(id).latestRun;
    const reply = studioReply(await transcript(id), latest, expectedPrompt);
    if (!reply)
      throw new Error(
        gt`No matching finished answer is available yet. Open the chat to check progress.`,
      );
    return reply;
  }
  async function launch({ prompt, title, modelId, isolate, baseBranch }: StudioLaunch) {
    const modelSelection = (modelId ? models.find((m) => m.id === modelId) : models[0])?.selection;
    if (!canLaunch || !modelSelection)
      throw new Error(gt`Connect a provider and choose an available model.`);
    if (!prompt.trim() || prompt.length > 64000 || !title.trim())
      throw new Error(gt`Enter a title and a prompt of up to 64,000 characters.`);
    const base = baseBranch?.trim() || branch;
    if (isolate && !base) throw new Error(gt`Choose a Git base branch first.`);
    const token = JSON.stringify([key, modelSelection, prompt, title]);
    if (submitting.has(token)) throw new Error(gt`That task is already being started.`);
    submitting.add(token);
    const threadId = newThreadId();
    const createdAt = new Date().toISOString();
    const common = {
      modelSelection,
      runtimeMode: "approval-required" as const,
      interactionMode: DEFAULT_INTERACTION_MODE,
      createdAt,
    };
    const name = title.trim().slice(0, 128);
    try {
      const result = await start({
        environmentId,
        input: {
          ...common,
          threadId,
          titleSeed: name,
          message: { messageId: newMessageId(), role: "user", attachments: [], text: prompt },
          bootstrap: {
            createThread: {
              ...common,
              projectId: project.id,
              title: name,
              branch: isolate ? base : branch,
              worktreePath: null,
            },
            ...(isolate && base
              ? {
                  prepareWorktree: {
                    projectCwd: project.workspaceRoot,
                    baseBranch: base,
                    requireWorktree: true,
                  },
                  runSetupScript: false,
                }
              : {}),
          },
        },
      });
      if (result._tag !== "Success") throw squashAtomCommandFailure(result);
      return threadId;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        gt`Launch unconfirmed. Check your threads before trying again.` + " " + reason,
        { cause: error },
      );
    } finally {
      submitting.delete(token);
    }
  }
  return {
    ...agent,
    branch,
    revision: vcs?.headSha ?? null,
    dirty: vcs?.hasWorkingTreeChanges ?? false,
    launch,
    async stop(id) {
      const result = await interrupt({ environmentId, input: { threadId: requireThread(id).id } });
      if (result._tag !== "Success") throw squashAtomCommandFailure(result);
    },
    readRun,
    async read(id, expectedPrompt) {
      return (await readRun(id, expectedPrompt)).text;
    },
    async prompts(id) {
      return (await transcript(id)).flatMap((item) =>
        item.type === "user_message" && item.text.trim() ? [item.text] : [],
      );
    },
  };
}
