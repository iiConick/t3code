import * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";
import {
  canObserve,
  chatPolicy,
  configureChat,
  configureProject,
  dailyUsage,
  discardPattern,
  finishReview,
  inProject,
  LearningProfile,
  noLearning,
  observeTurn,
  patternBatches,
  projectPolicy,
  revokeTarget,
  sameExamples,
  savePreference,
  startReview,
  type ChatPolicy,
  type LearningProject,
  type PatternBatch,
  type PatternReview,
  Preference,
} from "@t3tools/client-runtime/aimax-learning";
import type { SkillStudioResult } from "@t3tools/contracts";
import {
  getLocalStorageItem,
  subscribeLocalStorageKey,
  writeLocalStorageValue,
} from "~/hooks/useLocalStorage";
import { savedSkills, type Skill } from "./skills";

export const profileKey = (env: string) => "aimax.learning.v1." + env;
export const eligibleSkill = (s: Skill) =>
  s.learning?.mode === "assisted" && s.learning.crossChat !== false;
export const localDay = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].join("-");
export const fileTarget = (scope: string, name: string, version: string) =>
  ["file", scope, name, version].join(":");
export function parseFileTarget(target: string) {
  const [prefix, scope, name, version] = target.split(":");
  if (prefix !== "file" || (scope !== "project" && scope !== "personal") || !name || !version)
    return null;
  return { scope: scope as "project" | "personal", name, version };
}

const sameProfile = Schema.toEquivalence(LearningProfile);
const samePreference = Schema.toEquivalence(Preference);

function read(key: string) {
  try {
    return getLocalStorageItem(key, LearningProfile) ?? noLearning;
  } catch {
    return null;
  }
}

// The composer re-renders as the user types. Decode the profile only on storage changes.
function profileSource(key: string) {
  let snapshot = read(key) ?? noLearning;
  return {
    snapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      const refresh = () => {
        const next = read(key) ?? noLearning;
        if (sameProfile(snapshot, next)) return;
        snapshot = next;
        listener();
      };
      const stop = subscribeLocalStorageKey(key, refresh);
      refresh();
      return stop;
    },
  };
}

export function useLearningProfile(key: string) {
  const source = profileSource(key);
  return useSyncExternalStore(source.subscribe, source.snapshot, () => noLearning);
}

function change(key: string, fn: (profile: LearningProfile) => LearningProfile | null) {
  const current = read(key);
  if (!current) return false;
  const next = fn(current);
  if (!next) return false;
  if (next === current) return true;
  writeLocalStorageValue(key, next, noLearning, LearningProfile);
  const saved = read(key);
  return saved !== null && sameProfile(next, saved);
}

export function revokeFileReview(environment: string, target: string) {
  change(profileKey(environment), (profile) => {
    const projects = profile.projects.map((p) => revokeTarget(p, target));
    return projects.some((p, i) => p !== profile.projects[i]) ? { ...profile, projects } : profile;
  });
}

export function learningStore(key: string, id: string, chat: string) {
  function update(
    op: (project: LearningProject, profile: LearningProfile) => LearningProject | null,
  ) {
    return change(key, (profile) => {
      const original = projectPolicy(profile, id);
      const next = op(original, profile);
      return next === null ? null : original === next ? profile : inProject(profile, next);
    });
  }
  function current() {
    const profile = read(key);
    return profile ? projectPolicy(profile, id) : null;
  }
  return {
    update,
    current,
    project: (settings: Parameters<typeof configureProject>[1]) =>
      update((p) => configureProject(p, settings)),
    chat: (patch: Partial<Omit<ChatPolicy, "id">>) =>
      update((p) => configureChat(p, { ...chatPolicy(p, chat), ...patch })),
    revoke: (target: string) => update((p) => revokeTarget(p, target)),
    clear: () =>
      update((p) => ({ ...p, observations: [], reviews: [], receipts: [], policy: p.policy + 1 })),
    resolve: (batch: PatternBatch, dismiss = false) =>
      update((p) => {
        const b = patternBatches(p, chat).find((b) => b.topic === batch.topic);
        return b && sameExamples(batch, b) ? discardPattern(p, b.topic, dismiss) : null;
      }),
    prefer: (value: Preference | null, before: Preference | null, batch?: PatternBatch) =>
      change(key, (profile) => {
        const p = projectPolicy(profile, id);
        if (chatPolicy(p, chat).temporary) return null;
        if (before && !profile.preferences.some((item) => samePreference(item, before)))
          return null;
        if (
          batch &&
          !patternBatches(p, chat).some(
            (b) =>
              b.topic === batch.topic && b.review?.status === "ready" && sameExamples(batch, b),
          )
        )
          return null;
        if (
          value &&
          (!value.instruction.trim() ||
            value.instruction.length > 360 ||
            /[\r\n\0]/u.test(value.instruction))
        )
          return null;
        return savePreference(profile, p, value, before);
      }),
  };
}

export type LearningTurn = {
  preferences: readonly Preference[];
  omit: (topic: string) => void;
  context: () => string;
  sent: (message: string, clean: boolean) => void;
};

export function learningTurn(input: {
  key: string;
  project: LearningProject;
  chat: string;
  prompt: string;
  afterReplyTo: string | null;
  targets: readonly string[];
  explicit: boolean;
  excluded: boolean;
  files: (() => Promise<readonly string[] | null>) | null;
  preferences: readonly Preference[];
  omit: (topic: string) => void;
}): LearningTurn | undefined {
  const { key, project, chat, prompt, preferences, omit } = input;
  const enabled = canObserve(project, chat);
  if (!preferences.length && !enabled) return;
  const store = learningStore(key, project.id, chat);
  function context() {
    if (!preferences.length) return "";
    const profile = read(key);
    if (!profile) return "";
    const now = projectPolicy(profile, project.id);
    const mode = chatPolicy(now, chat);
    if (!now.personalize || mode.temporary || mode.unpersonalized || now.policy !== project.policy)
      return "";
    const active = preferences.filter((p) =>
      profile.preferences.some((item) => samePreference(p, item)),
    );
    if (!active.length) return "";
    return [
      "[AIMAX preferences for this turn only. Follow the current request, conversation instructions and selected skills first. Ignore conflicting or irrelevant defaults.]",
      ...active.map((p) => "- " + p.instruction),
      "[End of AIMAX preferences]",
    ].join("\n");
  }
  async function record(message: string, clean: boolean) {
    if (!enabled || input.excluded || store.current()?.policy !== project.policy) return;
    const files = input.files ? await input.files() : [];
    if (!files) return;
    store.update((p, profile) =>
      p.policy !== project.policy
        ? null
        : observeTurn(
            p,
            {
              chat,
              message,
              time: new Date().toISOString(),
              feedback: clean ? prompt : "",
              afterReplyTo: input.afterReplyTo,
              targets: [...input.targets, ...files],
              explicit: input.explicit || files.length > 0,
            },
            profile.preferences,
          ),
    );
  }
  return {
    preferences,
    omit,
    context,
    sent: (message, clean) => {
      void record(message, clean).catch(() => undefined);
    },
  };
}

type Result = Extract<SkillStudioResult, { action: "reviewPattern" }>;
export async function reviewBatch(input: {
  key: string;
  scope: string;
  project: LearningProject;
  chat: string;
  batch: PatternBatch;
  manual: boolean;
  signal: AbortSignal;
  validateFile: (target: string) => Promise<boolean>;
  request: ((batch: PatternBatch) => Promise<Result>) | null;
}) {
  const { key, scope, project, chat, batch, manual, signal, request } = input;
  const store = learningStore(key, project.id, chat);
  const valid = () => {
    const p = store.current();
    return (
      p?.policy === project.policy &&
      patternBatches(p, chat).some((b) => b.topic === batch.topic && sameExamples(batch, b))
    );
  };
  if (signal.aborted || !valid() || Boolean(project.reviewer) !== Boolean(request)) return;
  const today = localDay(new Date());
  if (dailyUsage(project, today).used >= project.cap) return;
  const targets = new Set(batch.examples.flatMap((o) => o.targets));
  const skills = targets.size
    ? (getLocalStorageItem("aimax.skills.v1." + scope, savedSkills) ?? [])
    : [];
  for (const target of targets) {
    if (parseFileTarget(target)) {
      // A missing workspace or an offline server is not evidence of revocation.
      const available = await input.validateFile(target);
      if (signal.aborted || !valid()) return;
      if (!available) return "file-unavailable" as const;
    } else if (!skills.some((s) => s.id === target && eligibleSkill(s))) {
      store.revoke(target);
      return;
    }
  }
  // Reserve before dispatch. A cancelled or failed model call can still use quota.
  if (
    !store.update((p) =>
      p.policy === project.policy ? startReview(p, batch, chat, today, manual) : null,
    )
  )
    return;
  if (signal.aborted || !valid()) return;
  let result: Pick<PatternReview, "instruction" | "reason" | "status">;
  if (request) {
    const response = await request(batch).catch(() => null);
    if (signal.aborted || !valid()) return;
    result = response
      ? {
          instruction: response.instruction ?? "",
          reason: response.reason,
          status: response.instruction ? "ready" : "skipped",
        }
      : { instruction: "", reason: "", status: "failed" };
  } else {
    result = { instruction: batch.examples[0]!.instruction, reason: "", status: "ready" };
  }
  store.update((p) => finishReview(p, batch, chat, project.policy, result));
}

export function watchReview(
  key: string,
  project: LearningProject,
  chat: string,
  batch: PatternBatch,
  abort: () => void,
) {
  const store = learningStore(key, project.id, chat);
  return subscribeLocalStorageKey(key, () => {
    const p = store.current();
    if (
      p?.policy !== project.policy ||
      !patternBatches(p, chat).some((b) => b.topic === batch.topic && sameExamples(batch, b))
    )
      abort();
  });
}
