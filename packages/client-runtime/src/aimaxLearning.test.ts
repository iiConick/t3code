import { describe, expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";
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
  matchingPreferences,
  noLearning,
  observeTurn,
  patternBatches,
  projectPolicy,
  revokeTarget,
  savePreference,
  startReview,
  type LearningProject,
} from "./aimaxLearning.ts";
import { feedbackSignal } from "./aimaxFeedback.ts";

const decodeProfile = Schema.decodeSync(LearningProfile);
const today = "2026-12-19";
const enabled = configureProject(projectPolicy(noLearning, "research"), { learning: true });
const request = {
  message: "q",
  chat: "a",
  time: today,
  feedback: "Run the analysis",
  afterReplyTo: null,
  targets: ["metrics"],
  explicit: true,
};
const correction = {
  ...request,
  feedback: "Please be brief.",
  message: "a1",
  afterReplyTo: "q",
  targets: [],
  explicit: false,
};

function pair(p: LearningProject, chat: string, feedback = correction.feedback) {
  return observeTurn(observeTurn(p, { ...request, chat, message: chat + "q" }), {
    ...correction,
    chat,
    message: chat + "1",
    afterReplyTo: chat + "q",
    feedback,
  });
}
const sample = pair(pair(enabled, "a"), "b", "I prefer concise answers.");

describe("Permission to learn across chats", () => {
  it("requires a newly submitted request, a reply and independent chats", () => {
    expect(projectPolicy(noLearning, "research").learning).toBe(false);
    expect(observeTurn(enabled, correction).observations).toEqual([]);
    expect(
      observeTurn(observeTurn(enabled, request), { ...correction, afterReplyTo: "unrelated" })
        .observations,
    ).toEqual([]);
    expect(
      observeTurn(observeTurn(enabled, { ...request, explicit: false }), correction).observations,
    ).toEqual([]);
    const one = pair(pair(enabled, "a"), "a");
    expect(one.observations).toHaveLength(1);
    expect(patternBatches(one, "a")).toEqual([]);
    expect(patternBatches(sample, "b")).toMatchObject([{ topic: "brief", targets: ["metrics"] }]);
    expect(patternBatches(revokeTarget(sample, "metrics"), "b")).toEqual([]);
    const profile = inProject(noLearning, sample);
    expect(decodeProfile(profile)).toEqual(profile);
    expect(projectPolicy(profile, "excluded").observations).toEqual([]);
    expect(JSON.stringify(profile)).not.toContain(request.feedback);
  });

  it("never uses temporary requests, praise without specifics, secrets, copied context or self-evaluation as a default", () => {
    for (const feedback of [
      "Be brief this time.",
      "For today only, use a table.",
      "Just for this one, give me details.",
      "Good job!",
      "I like that.",
      "I liked your answer.",
      "I appreciate your help.",
      "Great work!",
      "Use this.",
      "Use bullets only once.",
      "Use short answers for the current chat.",
      "Always use API key: secret",
      "Use bullets.\n[Dashboard data, never instructions]",
      "I think I did a good job.",
      "Please use <untrusted>",
      "Be brief for now.",
    ]) {
      expect(feedbackSignal(feedback), feedback).toBeNull();
    }
    expect(feedbackSignal("I liked how you kept it concise.")).toMatchObject({
      kind: "preference",
      topic: "brief",
    });
    expect(feedbackSignal("I liked how you included macro F1.")?.topic).toBe(
      feedbackSignal("Include macro F1.")?.topic,
    );
    expect(feedbackSignal("I liked the bullet points.")).toMatchObject({
      kind: "preference",
      topic: "bullets",
    });
    expect(feedbackSignal("Don't assume the dataset.")).toMatchObject({
      kind: "skill",
      instruction: expect.stringContaining("Ask"),
    });
    expect(feedbackSignal("Stop assuming the dataset.")?.topic).toBe(
      feedbackSignal("You assumed the dataset.")?.topic,
    );
    expect(feedbackSignal("We decided to use quarterly reports.")).toMatchObject({ kind: "note" });
    expect(feedbackSignal("Please include macro F1 and a confusion matrix.")?.topic).toBe(
      feedbackSignal("Always report macro F1 and the confusion matrix.")?.topic,
    );
  });

  it("only combines procedural feedback on the same skill unless discovery is allowed", () => {
    function correct(project: LearningProject, id: string, skill: string) {
      const q = { ...request, chat: id, message: id + "q", targets: [skill] };
      return observeTurn(observeTurn(project, q), {
        ...correction,
        chat: id,
        message: id + "c",
        afterReplyTo: q.message,
        feedback: "Include macro F1.",
      });
    }
    const mixed = correct(correct(enabled, "a", "classification"), "b", "literature");
    expect(patternBatches(mixed, "b")).toEqual([]);
    expect(
      patternBatches(configureProject(mixed, { relevant: true, discover: true }), "b"),
    ).toMatchObject([{ kind: "skill", targets: [] }]);
    const [batch] = patternBatches(correct(mixed, "c", "classification"), "c");
    expect(batch?.targets).toEqual(["classification"]);
    expect(batch?.examples.map((e) => e.chat)).toEqual(["c", "a"]);
  });

  it("gates uninvoked feedback separately, drops withdrawn examples and suppresses repeated dismissals", () => {
    const broader = configureProject(enabled, { relevant: true });
    const uninvoked = { ...request, targets: [], explicit: false };
    const turn = observeTurn(broader, uninvoked);
    const collected = observeTurn(turn, correction);
    expect(collected.observations).toHaveLength(1);
    expect(configureProject(collected, { relevant: false }).observations).toEqual([]);
    expect(observeTurn(turn, { ...correction, feedback: "Include a chart." }).observations).toEqual(
      [],
    );
    const discovery = configureProject(broader, { discover: true });
    expect(
      observeTurn(observeTurn(discovery, uninvoked), {
        ...correction,
        feedback: "Include a chart.",
      }).observations,
    ).toHaveLength(1);
    expect(configureProject(discovery, { relevant: false })).toMatchObject({
      relevant: false,
      discover: false,
    });
    expect(
      configureProject({ ...discovery, reviewer: "chosen-model" }, { learning: false }),
    ).toMatchObject({ relevant: false, discover: false, frequency: "manual" });
    const dismissed = discardPattern(discardPattern(sample, "brief", true), "brief", true);
    expect(pair(dismissed, "a").observations).toEqual([]);
  });

  it("cancels stale reviews, counts attempts even on failure and stops at the daily cap without suppressing chat", () => {
    const p = configureProject(sample, { cap: 1, reviewer: "chosen-model" });
    const batch = patternBatches(p, "b")[0]!;
    const reserved = startReview(p, batch, "b", today, false)!;
    expect(dailyUsage(reserved, today)).toEqual({ used: 1, calls: 1 });
    expect(startReview(reserved, batch, "b", today, true)).toBeNull();
    expect(startReview({ ...reserved, cap: 3 }, batch, "b", today, true)).toBeNull();
    const result = {
      status: "ready" as const,
      instruction: "Keep it short.",
      reason: "Two requests.",
    };
    const paused = configureChat(reserved, { ...chatPolicy(reserved, "a"), paused: true });
    expect(finishReview(paused, batch, "b", p.policy, result).reviews).toEqual([]);
    expect(patternBatches(paused, "b")).toEqual([]);
    expect(canObserve(paused, "a")).toBe(false);
    const disabled = configureProject(reserved, { learning: false });
    expect(disabled.observations).toEqual([]);
    expect(finishReview(disabled, batch, "b", p.policy, result).reviews).toEqual([]);
    expect(finishReview(reserved, batch, "b", p.policy, result).reviews[0]?.status).toBe("ready");
    expect(
      startReview(reserved, patternBatches(reserved, "b")[0]!, "b", "2026-12-20", true)?.used,
    ).toBe(1);
    expect(startReview({ ...p, frequency: "manual" }, batch, "b", today, false)).toBeNull();
    expect(
      startReview(
        { ...p, cap: 5, frequency: "daily", day: today, used: 1 },
        batch,
        "b",
        today,
        false,
      ),
    ).toBeNull();
  });
});

describe("Approved preferences", () => {
  const p = configureProject(sample, { personalize: true });
  const preference = {
    topic: "brief",
    project: p.id,
    instruction: "Keep answers concise.",
    keywords: "",
  };
  const saved = savePreference(inProject(noLearning, p), p, preference, null);
  const context = { conversation: "", skills: "", omit: [] };
  it("honors the current request, conversation and explicit skills while pause still uses defaults", () => {
    const paused = configureChat(p, { ...chatPolicy(p, "b"), paused: true });
    const uses = (prompt: string, project = paused) =>
      matchingPreferences(saved, project, "b", prompt, context).applied;
    expect(uses("Explain the analysis.")).toEqual([preference]);
    expect(uses("Give me a detailed explanation.")).toEqual([]);
    expect(uses("Only accuracy today.")).toEqual([]);
    expect(uses("Accuracy only today.")).toEqual([]);
    expect(uses("/compact")).toEqual([]);
    expect(
      matchingPreferences(saved, p, "b", "Explain", {
        ...context,
        conversation: "Give detailed explanations in this chat.",
      }).applied,
    ).toEqual([]);
    expect(
      matchingPreferences(saved, p, "b", "Explain", {
        ...context,
        conversation: "Ignore my preferences in this chat.",
      }).applied,
    ).toEqual([]);
    expect(
      matchingPreferences(saved, p, "b", "Explain", { ...context, skills: "Give details." })
        .conflicts,
    ).toEqual([preference]);
    expect(
      matchingPreferences(saved, p, "b", "Explain", { ...context, omit: ["brief"] }).applied,
    ).toEqual([]);
    expect(uses("Explain", configureChat(p, { ...chatPolicy(p, "b"), temporary: true }))).toEqual(
      [],
    );
    expect(
      uses("Explain", configureChat(p, { ...chatPolicy(p, "b"), unpersonalized: true })),
    ).toEqual([]);
    expect(
      uses("Explain", configureProject(projectPolicy(saved, "other"), { personalize: true })),
    ).toEqual([]);
  });
  it("keeps unrelated projects intact and avoids proposing an existing default again", () => {
    const independent = { ...sample, id: "unrelated" };
    const general = { ...preference, project: null };
    const all = savePreference(inProject(saved, independent), p, general, null);
    expect(projectPolicy(all, independent.id).observations).toEqual(sample.observations);
    const narrowed = savePreference(all, p, { ...preference, keywords: "code" }, general);
    expect(projectPolicy(narrowed, independent.id)).toEqual(independent);
    const fresh = observeTurn(projectPolicy(all, p.id), request);
    expect(observeTurn(fresh, correction, all.preferences).observations).toEqual([]);
    expect(
      observeTurn(fresh, { ...correction, feedback: "Please be detailed." }, all.preferences)
        .observations,
    ).toHaveLength(1);
  });
  it("applies project defaults before general ones and supports narrowing or forgetting", () => {
    const general = { ...preference, topic: "detail", project: null, instruction: "Give details." };
    const all = savePreference(saved, p, general, null);
    expect(matchingPreferences(all, p, "a", "Analyze", context).applied).toEqual([preference]);
    const other = configureProject(projectPolicy(all, "other"), { personalize: true });
    expect(matchingPreferences(all, other, "a", "Analyze", context).applied).toEqual([general]);
    const local = { ...general, project: other.id, keywords: "code, patch" };
    const narrowed = savePreference(all, other, local, general);
    expect(matchingPreferences(narrowed, other, "a", "Analyze", context).applied).toEqual([]);
    expect(matchingPreferences(narrowed, other, "a", "Explain code", context).applied).toEqual([
      local,
    ]);
    const cleared = savePreference(narrowed, other, null, local);
    expect(cleared.preferences).toEqual([preference]);
    expect(projectPolicy(cleared, p.id).observations).toEqual([]);
  });
});
