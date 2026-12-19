import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useAtomValue } from "@effect/atom-react";
import {
  canObserve,
  chatPolicy,
  dailyUsage,
  matchingPreferences,
  patternBatches,
  projectPolicy,
  type PatternBatch,
} from "@t3tools/client-runtime/aimax-learning";
import type {
  EnvironmentId,
  ModelSelection,
  ProjectId,
  ServerProviderSkill,
  SkillStudioInput,
  ThreadId,
} from "@t3tools/contracts";
import { useAtomCommand } from "~/state/use-atom-command";
import type { ProviderInstanceEntry } from "~/providerInstances";
import { studioCommand } from "../SkillStudio";
import { resolveDraftSkills } from "../composerAssistance.logic";
import {
  eligibleSkill,
  fileTarget,
  learningStore,
  learningTurn,
  localDay,
  parseFileTarget,
  profileKey,
  reviewBatch,
  watchReview,
  useLearningProfile,
} from "./learningStore";
import type { Skill } from "./skills";

export type LearningContext = {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  threadId: ThreadId | null;
  catalog: readonly ServerProviderSkill[];
  modelSelection: ModelSelection;
  providers: readonly ProviderInstanceEntry[];
};
type Entry = {
  id: string;
  role: string;
  text: string;
  streaming?: boolean | undefined;
  notification?: unknown;
  workflowScript?: unknown;
};
function replyTo(history: readonly Entry[]) {
  const last = history.at(-1);
  if (
    last?.role !== "assistant" ||
    last.streaming ||
    !last.text.trim() ||
    last.notification ||
    last.workflowScript
  )
    return null;
  return history.findLast((m) => m.role === "user")?.id ?? null;
}

function chatInstructions(history: readonly Entry[]) {
  return history
    .slice(-24)
    .flatMap((m) => {
      if (m.role !== "user") return [];
      const text = m.text
        .split(
          /\[(?:AIMAX (?:preferences|skills)|Screen context|Dashboard data)|Project context \(reference material/u,
          1,
        )[0]!
        .slice(0, 500);
      return /\b(?:in this (?:chat|conversation)|for (?:the rest of|this chat)|from now on|always|throughout|going forward)\b/iu.test(
        text,
      )
        ? [text]
        : [];
    })
    .join("\n");
}

function reviewModels(providers: readonly ProviderInstanceEntry[]) {
  return providers.flatMap((p) =>
    p.enabled && p.isAvailable && p.driverKind === "codex"
      ? p.models
          .filter((m) => !m.isLegacy)
          .map((m) => ({
            key: JSON.stringify([p.instanceId, m.slug]),
            label: p.displayName + " · " + m.slug,
            selection: { instanceId: p.instanceId, model: m.slug },
          }))
      : [],
  );
}

export function useLearning(
  context: LearningContext,
  scope: string,
  chat: string,
  history: readonly Entry[],
) {
  const { environmentId, projectId, threadId, modelSelection, catalog, providers } = context;
  const key = profileKey(environmentId);
  const profile = useLearningProfile(key);
  const project = projectPolicy(profile, projectId);
  const mode = chatPolicy(project, chat);
  const store = learningStore(key, projectId, chat);
  const allowed = useAtomValue(
    studioCommand.permissionAtom(environmentId, { action: "reviewPattern" }),
  );
  const run = useAtomCommand(studioCommand, { reportFailure: false });
  const models = allowed ? reviewModels(providers) : [];
  const model = models.find((m) => m.key === project.reviewer);
  const canReview = !project.reviewer || Boolean(model);
  const permitted = canObserve(project, chat);
  const afterReplyTo = permitted ? replyTo(history) : null;
  const conversation =
    project.personalize && !mode.temporary && !mode.unpersonalized ? chatInstructions(history) : "";
  const batches = patternBatches(project, chat);
  const [day, setDay] = useState(() => localDay(new Date()));
  const [running, setRunning] = useState("");
  const [failed, setFailed] = useState<"file-unavailable" | "storage" | null>(null);
  const lastAttempt = useRef("");
  const job = useRef<AbortController | null>(null);
  const usage = dailyUsage(project, day);
  async function request(input: SkillStudioInput, signal: AbortSignal) {
    if (!allowed || signal.aborted) return null;
    const result = await run({ environmentId, input }, { signal });
    return result._tag === "Success" && !signal.aborted ? result.value : null;
  }

  async function openFile(target: string, signal: AbortSignal) {
    const ref = parseFileTarget(target);
    if (!ref || !threadId) return null;
    const result = await request(
      { action: "open", threadId, scope: ref.scope, name: ref.name },
      signal,
    );
    return result?.action === "open" &&
      result.state?.version === ref.version &&
      result.state.learning.mode === "assisted" &&
      result.state.learning.crossChat !== false
      ? { skill: result.skill, state: result.state }
      : null;
  }

  function prepare(
    prompt: string,
    chosen: readonly Skill[],
    explicit: readonly string[],
    suggested: readonly Skill[],
    omit: readonly string[],
    remove: (topic: string) => void,
  ) {
    if (
      (!permitted && !project.personalize) ||
      mode.temporary ||
      !prompt.trim() ||
      prompt.trimStart().startsWith("/")
    )
      return null;
    const { skills: mentions, unresolved } = resolveDraftSkills(prompt, catalog);
    const hasFileSkill = unresolved || mentions.length > 0;
    const pinned = chosen.filter((s) => explicit.includes(s.id));
    const targets = pinned.filter(eligibleSkill).map((s) => s.id);
    const excluded = unresolved || chosen.some((s) => !eligibleSkill(s));
    const isExplicit = targets.length > 0;
    if (project.relevant && project.discover && !pinned.length && !hasFileSkill) {
      for (const skill of suggested) if (eligibleSkill(skill)) targets.push(skill.id);
    }
    const references = mentions
      .filter((m) => m.name.length <= 64 && m.path.length <= 4096)
      .slice(0, 8)
      .map(({ name, path }) => ({ name, path }));
    const files =
      permitted && mentions.length
        ? async () => {
            if (!allowed || !references.length) return null;
            const result = await request(
              { action: "sources", projectId, threadId, modelSelection, skills: references },
              new AbortController().signal,
            );
            if (
              result?.action !== "sources" ||
              result.skills.length !== mentions.length ||
              result.skills.some((s) => !s.learningVersion)
            )
              return null;
            return result.skills.flatMap((s) =>
              s.learningVersion ? [fileTarget(s.scope, s.name, s.learningVersion)] : [],
            );
          }
        : null;
    const { applied, conflicts } = matchingPreferences(profile, project, chat, prompt, {
      conversation,
      skills: chosen.map((s) => s.instructions).join("\n"),
      omit,
    });
    // A provider can resolve a file skill differently after editing or changing worktrees.
    // Defer to that explicit selection until its instructions can be confirmed.
    const preferences = hasFileSkill ? [] : applied;
    const skipped = hasFileSkill ? [...conflicts, ...applied] : conflicts;
    return {
      preferences,
      skipped,
      turn: learningTurn({
        key,
        project,
        chat,
        prompt,
        afterReplyTo,
        targets,
        explicit: isExplicit,
        files,
        excluded,
        preferences,
        omit: remove,
      }),
    };
  }

  async function review(batch: PatternBatch, manual: boolean) {
    if (!canReview || !permitted || job.current || usage.used >= project.cap) return;
    const controller = new AbortController();
    const { signal } = controller;
    job.current = controller;
    setFailed(null);
    setRunning(batch.topic);
    const unwatch = watchReview(key, project, chat, batch, () => controller.abort());
    const execute = () =>
      reviewBatch({
        key,
        scope,
        project,
        chat,
        batch,
        manual,
        signal,
        validateFile: async (target) => Boolean(await openFile(target, signal)),
        request: model
          ? async (b) => {
              const result = await request(
                {
                  action: "reviewPattern",
                  projectId,
                  threadId,
                  modelSelection: model.selection,
                  kind: b.kind,
                  examples: b.examples.map((e) => e.text),
                },
                signal,
              );
              if (result?.action !== "reviewPattern") throw new Error("Review unavailable");
              return result;
            }
          : null,
      });
    const lock = navigator.locks;
    const work = lock
      ? lock.request(key, { signal }, execute)
      : model
        ? Promise.reject(new Error("Exclusive review unavailable"))
        : execute();
    const failure = await work.catch(() => "storage" as const);
    if (failure && !signal.aborted) setFailed(failure);
    unwatch();
    if (job.current === controller) {
      job.current = null;
      setRunning("");
    }
  }

  const automatic = batches.find(
    (b) =>
      !b.review &&
      (project.frequency === "daily" ||
        (project.frequency === "reply" &&
          b.examples.some((e) => e.chat === chat && e.message === afterReplyTo))),
  );
  const attempt = automatic
    ? JSON.stringify([project.policy, day, automatic.examples.map((e) => e.message)])
    : "";
  const next =
    automatic &&
    canReview &&
    !running &&
    !failed &&
    usage.used < project.cap &&
    (project.frequency !== "daily" || !usage.used)
      ? attempt
      : null;
  const start = useEffectEvent(() => {
    if (automatic && lastAttempt.current !== attempt) {
      lastAttempt.current = attempt;
      void review(automatic, false);
    }
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Only a completed reply or a due local batch may start a reviewer.
  useEffect(() => {
    if (next === null) return;
    start();
  }, [next]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- The reviewer belongs to this authorized environment, model and visible conversation.
  useEffect(() => {
    if (!canReview) job.current?.abort();
    return () => job.current?.abort();
  }, [job, canReview]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Refresh the daily allowance at local midnight and on wake, without polling.
  useEffect(() => {
    if (!permitted) return;
    const update = () => {
      const value = localDay(new Date());
      if (day !== value) setDay(value);
    };
    update();
    const end = new Date();
    end.setHours(24, 0, 0, 0);
    const timer = setTimeout(update, Math.max(1, end.getTime() - Date.now()));
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [day, permitted]);

  return {
    project,
    mode,
    models,
    profile,
    store,
    permitted,
    usage,
    batches,
    canReview,
    running,
    failed,
    review,
    prepare,
    openFile,
    cancel: () => job.current?.abort(),
  };
}
export type Learning = ReturnType<typeof useLearning>;
