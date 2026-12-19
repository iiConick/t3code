import * as Hash from "effect/Hash";
import * as Schema from "effect/Schema";
export { preferenceAxis } from "./aimaxFeedback.ts";
import { feedbackSignal, preferenceAxis, skipsPreferences, statedAxes } from "./aimaxFeedback.ts";

const Chat = Schema.Struct({
  id: Schema.String,
  paused: Schema.Boolean,
  unpersonalized: Schema.Boolean,
  temporary: Schema.Boolean,
});
export type ChatPolicy = typeof Chat.Type;

const Targets = Schema.Array(Schema.String);
const Receipt = Schema.Struct({
  chat: Schema.String,
  message: Schema.String,
  targets: Targets,
  explicit: Schema.Boolean,
});
type TurnReceipt = typeof Receipt.Type;
const Kind = Schema.Literals(["preference", "skill", "note"]);
const Observation = Schema.Struct({
  chat: Schema.String,
  message: Schema.String,
  time: Schema.String,
  text: Schema.String,
  topic: Schema.String,
  kind: Kind,
  instruction: Schema.String,
  targets: Targets,
});
type Observation = typeof Observation.Type;
const Review = Schema.Struct({
  topic: Schema.String,
  messages: Targets,
  instruction: Schema.String,
  reason: Schema.String,
  model: Schema.String,
  status: Schema.Literals(["ready", "skipped", "failed", "started"]),
});
export type PatternReview = typeof Review.Type;
export const Preference = Schema.Struct({
  topic: Schema.String,
  project: Schema.NullOr(Schema.String),
  instruction: Schema.String,
  keywords: Schema.String,
});
export type Preference = typeof Preference.Type;
const Project = Schema.Struct({
  id: Schema.String,
  learning: Schema.Boolean,
  relevant: Schema.Boolean,
  discover: Schema.Boolean,
  personalize: Schema.Boolean,
  frequency: Schema.Literals(["manual", "reply", "daily"]),
  reviewer: Schema.String,
  cap: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 20 })),
  day: Schema.String,
  used: Schema.Int,
  calls: Schema.Int,
  policy: Schema.Int,
  chats: Schema.Array(Chat),
  receipts: Schema.Array(Receipt),
  observations: Schema.Array(Observation),
  reviews: Schema.Array(Review),
  dismissed: Schema.Array(Schema.String),
});
export type LearningProject = typeof Project.Type;
export const LearningProfile = Schema.Struct({
  projects: Schema.Array(Project),
  preferences: Schema.Array(Preference),
});
export type LearningProfile = typeof LearningProfile.Type;
export const noLearning: LearningProfile = { projects: [], preferences: [] };

export const projectPolicy = (profile: LearningProfile, id: string): LearningProject =>
  profile.projects.find((p) => p.id === id) ?? {
    id,
    learning: false,
    relevant: false,
    discover: false,
    personalize: false,
    frequency: "reply",
    reviewer: "",
    cap: 3,
    day: "",
    used: 0,
    calls: 0,
    policy: 0,
    chats: [],
    receipts: [],
    observations: [],
    reviews: [],
    dismissed: [],
  };

export const chatPolicy = (project: LearningProject, id: string): ChatPolicy =>
  project.chats.find((c) => c.id === id) ?? {
    id,
    paused: false,
    unpersonalized: false,
    temporary: false,
  };

export const canObserve = (project: LearningProject, id: string) => {
  if (!project.learning) return false;
  const chat = chatPolicy(project, id);
  return !chat.paused && !chat.temporary;
};

export function inProject(profile: LearningProfile, project: LearningProject): LearningProfile {
  return {
    ...profile,
    projects: [project, ...profile.projects.filter((p) => p.id !== project.id)],
  };
}

function retain(project: LearningProject, observations: readonly Observation[]) {
  const messages = new Set(observations.map((o) => o.message));
  return {
    ...project,
    observations,
    reviews: project.reviews.filter((r) => r.messages.every((m) => messages.has(m))),
  };
}

export function configureProject(
  project: LearningProject,
  patch: Partial<
    Pick<
      LearningProject,
      "learning" | "relevant" | "discover" | "personalize" | "frequency" | "reviewer" | "cap"
    >
  >,
): LearningProject {
  const next = {
    ...project,
    ...patch,
    policy: project.policy + Number(Object.keys(patch).some((key) => key !== "personalize")),
  };
  if (!next.learning) {
    next.relevant = false;
    if (next.reviewer) next.frequency = "manual";
  }
  if (!next.relevant) next.discover = false;
  if (
    !next.learning ||
    (project.relevant && !next.relevant) ||
    (project.discover && !next.discover)
  )
    return { ...next, observations: [], receipts: [], reviews: [] };
  return next;
}

export function configureChat(project: LearningProject, chat: ChatPolicy): LearningProject {
  const chats = project.chats.filter((c) => c.id !== chat.id);
  if (chat.paused || chat.unpersonalized || chat.temporary) chats.push(chat);
  const old = chatPolicy(project, chat.id);
  const next = {
    ...project,
    chats,
    policy: project.policy + Number(old.paused !== chat.paused || old.temporary !== chat.temporary),
  };
  if (!chat.paused && !chat.temporary) return next;
  return retain(
    { ...next, receipts: next.receipts.filter((r) => r.chat !== chat.id) },
    next.observations.filter((o) => o.chat !== chat.id),
  );
}

export function revokeTarget(project: LearningProject, target: string) {
  const receipts = project.receipts.filter((r) => !r.targets.includes(target));
  const observations = project.observations.filter((r) => !r.targets.includes(target));
  if (
    receipts.length === project.receipts.length &&
    observations.length === project.observations.length
  )
    return project;
  return retain({ ...project, policy: project.policy + 1, receipts }, observations);
}

type Turn = TurnReceipt & {
  time: string;
  feedback: string;
  afterReplyTo: string | null;
};

// A receipt is issued only for a successful composer send under current consent.
// Opening, replaying or importing old chats cannot create one.
export function observeTurn(
  project: LearningProject,
  turn: Turn,
  preferences: readonly Preference[] = [],
): LearningProject {
  if (!canObserve(project, turn.chat)) return project;
  const previous = project.receipts.find((r) => r.chat === turn.chat);
  if (previous?.message === turn.message) return project;
  const receipts = project.receipts.filter((r) => r.chat !== turn.chat);
  if (project.relevant || (turn.explicit && turn.targets.length)) {
    receipts.unshift({
      chat: turn.chat,
      message: turn.message,
      targets: turn.targets,
      explicit: turn.explicit,
    });
  }
  const next = { ...project, receipts: receipts.slice(0, 80) };
  if (
    !previous ||
    previous.message !== turn.afterReplyTo ||
    (!project.relevant && !previous.explicit)
  )
    return next;
  const signal = feedbackSignal(turn.feedback);
  if (!signal || (signal.kind === "skill" && !previous.targets.length && !project.discover))
    return next;
  const topic = signal.topic;
  if (signal.kind === "preference") {
    const candidates = preferences.filter(
      (p) => !p.keywords.trim() && preferenceAxis(p.topic) === preferenceAxis(topic),
    );
    const approved =
      candidates.find((p) => p.project === project.id) ??
      candidates.find((p) => p.project === null);
    if (approved?.topic === topic) return next;
  }
  if (project.dismissed.filter((t) => t === String(Hash.string(topic))).length >= 2) return next;
  const observation = {
    ...signal,
    chat: turn.chat,
    message: turn.message,
    time: turn.time,
    targets: previous.targets,
  };
  const remaining = project.observations.filter(
    (o) => o.chat !== turn.chat || preferenceAxis(o.topic) !== preferenceAxis(topic),
  );
  // Keep the reviewed examples stable until the user decides what to do.
  if (project.reviews.some((r) => r.topic === topic && r.status === "ready")) return next;
  return retain(next, [observation, ...remaining].slice(0, 60));
}

export function patternBatches(project: LearningProject, chat: string) {
  const grouped = new Map<string, Observation[]>();
  if (canObserve(project, chat)) {
    for (const example of project.observations) {
      if (!canObserve(project, example.chat)) continue;
      const batch = grouped.get(example.topic) ?? [];
      if (!batch.some((o) => o.chat === example.chat)) batch.push(example);
      grouped.set(example.topic, batch);
    }
  }
  return Array.from(grouped.values()).flatMap((group) => {
    if (group.length < 2) return [];
    let examples = group.slice(0, 4);
    if (group[0]!.kind === "skill" && !project.discover) {
      // Invoking two different skills once each does not teach either skill a procedure.
      const repeated = group
        .flatMap((o) => o.targets)
        .find((target) => group.filter((o) => o.targets.includes(target)).length >= 2);
      if (!repeated) return [];
      examples = group.filter((o) => o.targets.includes(repeated)).slice(0, 4);
    }
    const first = examples[0]!;
    const review = project.reviews.find(
      (r) =>
        r.topic === first.topic &&
        r.messages.length === examples.length &&
        r.messages.every((m) => examples.some((e) => e.message === m)),
    );
    const targets = first.targets.filter((t) => examples.every((o) => o.targets.includes(t)));
    return [{ topic: first.topic, kind: first.kind, examples, targets, review }];
  });
}
export type PatternBatch = ReturnType<typeof patternBatches>[number];

export function discardPattern(project: LearningProject, topic: string, dismiss = false) {
  const dismissed = dismiss
    ? [String(Hash.string(topic)), ...project.dismissed].slice(0, 60)
    : project.dismissed;
  return retain(
    { ...project, dismissed },
    project.observations.filter((o) => o.topic !== topic),
  );
}

export function dailyUsage(project: LearningProject, day: string) {
  return project.day === day ? { used: project.used, calls: project.calls } : { used: 0, calls: 0 };
}

export function startReview(
  project: LearningProject,
  batch: PatternBatch,
  chat: string,
  day: string,
  manual: boolean,
): LearningProject | null {
  const usage = dailyUsage(project, day);
  if (usage.used >= project.cap || !canObserve(project, chat)) return null;
  if (
    !manual &&
    (batch.review ||
      project.frequency === "manual" ||
      (project.frequency === "daily" && usage.used > 0))
  )
    return null;
  const current = patternBatches(project, chat).find((b) => b.topic === batch.topic);
  if (!current || !sameExamples(batch, current) || current.review?.status !== batch.review?.status)
    return null;
  const marker: PatternReview = {
    topic: batch.topic,
    messages: batch.examples.map((e) => e.message),
    instruction: "",
    reason: "",
    model: project.reviewer,
    status: "started",
  };
  return {
    ...project,
    day,
    used: usage.used + 1,
    calls: usage.calls + Number(!!project.reviewer),
    reviews: [marker, ...project.reviews.filter((r) => r.topic !== batch.topic)],
  };
}

export function sameExamples(left: PatternBatch, right: PatternBatch) {
  return (
    left.examples.length === right.examples.length &&
    left.examples.every((item, i) => item.message === right.examples[i]?.message)
  );
}

export function finishReview(
  project: LearningProject,
  batch: PatternBatch,
  chat: string,
  policy: number,
  result: Pick<PatternReview, "instruction" | "status" | "reason">,
): LearningProject {
  if (project.policy !== policy) return project;
  const current = patternBatches(project, chat).find((b) => b.topic === batch.topic);
  if (!current || !sameExamples(batch, current) || current.review?.status !== "started")
    return project;
  return {
    ...project,
    reviews: project.reviews.map((r) => (r.topic === batch.topic ? { ...r, ...result } : r)),
  };
}

export function savePreference(
  profile: LearningProfile,
  project: LearningProject,
  updated: Preference | null,
  previous: Preference | null,
): LearningProfile {
  const axis = preferenceAxis((updated ?? previous)!.topic);
  const rest = profile.preferences.filter(
    (p) =>
      !(previous && p.topic === previous.topic && p.project === previous.project) &&
      !(updated && p.project === updated.project && preferenceAxis(p.topic) === axis),
  );
  const preferences = updated ? [updated, ...rest] : rest;
  const projects = profile.projects.map((p) =>
    p.id === project.id ? discardPattern(p, (updated ?? previous)!.topic) : p,
  );
  return { preferences, projects };
}

export function matchingPreferences(
  profile: LearningProfile,
  project: LearningProject,
  chat: string,
  prompt: string,
  context: { conversation: string; skills: string; omit: readonly string[] },
) {
  const current = chatPolicy(project, chat);
  const applied: Preference[] = [];
  const conflicts: Preference[] = [];
  if (
    !project.personalize ||
    current.temporary ||
    current.unpersonalized ||
    skipsPreferences(prompt) ||
    (context.conversation && skipsPreferences(context.conversation))
  )
    return { applied, conflicts };
  const chosen = statedAxes(prompt);
  const earlier = statedAxes(context.conversation);
  const instructions = statedAxes(context.skills);
  const eligible = profile.preferences.filter(
    (p) =>
      (p.project === null || p.project === project.id) &&
      (!p.keywords.trim() ||
        p.keywords
          .toLowerCase()
          .split(",")
          .some((k) => !!k.trim() && prompt.toLowerCase().includes(k.trim()))),
  );
  const resolved = new Set<string>();
  for (const item of eligible.sort(
    (a, b) => Number(a.project === null) - Number(b.project === null),
  )) {
    const axis = preferenceAxis(item.topic);
    if (resolved.has(axis)) continue;
    resolved.add(axis);
    if (context.omit.includes(item.topic) || chosen.has(axis) || earlier.has(axis)) continue;
    if (instructions.has(axis)) {
      if (!instructionsAgree(item.topic, context.skills)) conflicts.push(item);
    } else applied.push(item);
  }
  return { applied, conflicts };
}

function instructionsAgree(topic: string, text: string) {
  const found = feedbackSignal(text);
  return found?.topic === topic;
}
