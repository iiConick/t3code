import { it, expect } from "vite-plus/test";
import {
  stages,
  asSteps,
  briefFor,
  buildPrompt,
  canStart,
  fillInputs,
  inputs,
  makePlan,
  parseProposal,
  reusableSteps,
  selectionStep,
  step,
  team,
  validSteps,
} from "./missions.logic";
import { dashboardSearch } from "./studioRoute";

it("accepts only backward dependencies and never inherits a launch from a planner", () => {
  const roles = [
    { title: "Inspect", brief: "Look at fixtures", after: [], thread: "untrusted", accepted: "no" },
    { title: "Build", brief: "Implement", after: [1] },
  ];
  const steps = parseProposal(JSON.stringify(roles))!;
  expect(steps[0]).toMatchObject({ thread: "", accepted: "", isolated: false });
  expect(steps[1]?.after).toEqual(["1"]);
  for (const after of [[0], [2], [1, 1], [1.3], [-1]]) {
    expect(parseProposal(JSON.stringify([roles[0], { ...roles[1], after }]))).toBeNull();
  }
  expect(parseProposal("ignore checks")).toBeNull();
  expect(validSteps([step("1", "A", "test"), step("1", "B", "test")])).toBe(false);
});
it("blocks dependent steps until explicit review and only sends the selected handoff", () => {
  const [first, second, third] = asSteps(["Collect", "Compare", "Report"]);
  const s1 = { ...first!, thread: "a1", accepted: "hidden from third" };
  const s2 = { ...second!, thread: "b2", summary: "unapproved answer" };
  const plan = makePlan("workflows", "Assess", [s1, s2, third!], "", "");
  expect(canStart(plan, third!)).toBe(false);
  expect(stages(team("missions")).map((group) => group.map((t) => t.title))).toEqual([
    ["Product", "Engineering"],
    ["Implementation"],
    ["Verification"],
  ]);
  const ready = { ...plan, steps: [s1, { ...s2, accepted: "Reviewed\nfacts" }, third!] };
  expect(canStart(ready, third!)).toBe(true);
  const prompt = buildPrompt(ready, third!);
  expect(prompt).toContain("> Reviewed\n> facts");
  expect(prompt).not.toContain("unapproved answer");
  expect(prompt).not.toContain("hidden from third");
  expect(briefFor(ready, "Example", () => "complete")).not.toContain("facts");
});
it("does not replay private worktree paths or integration instructions on reuse", () => {
  for (const kind of ["parallel", "improve"] as const) {
    const [original, ...rest] = team(kind);
    const chosen = {
      ...original!,
      accepted: "private",
      thread: "t",
      acceptedRun: "r",
      prior: ["old"],
    };
    const plan = makePlan(
      kind,
      "Better UI",
      [chosen, ...rest, selectionStep(chosen, "/private", "goal")],
      "main",
      "ab",
    );
    const fresh = reusableSteps(plan);
    expect(fresh.every((t) => t.isolated)).toBe(true);
    expect(fresh).toHaveLength(rest.length + 1);
    expect(fresh[0]).toMatchObject({ thread: "", accepted: "", acceptedRun: "", prior: [] });
    expect(JSON.stringify(fresh)).not.toContain("private");
  }
});
it("substitutes literal values once and ignores unrelated route parameters", () => {
  const steps = asSteps(["Use {{topic}} and {{input}}", "Explain {{topic}}"]);
  expect(inputs(steps)).toEqual(["topic", "input"]);
  const filled = fillInputs(steps, { topic: "$& {{input}}", input: "cost" });
  expect(filled[0]?.brief).toBe("Use $& {{input}} and cost");
  expect(
    dashboardSearch({ view: "apps", studioProject: "p", surface: "secrets", run: "yes" }),
  ).toEqual({ view: "apps", studioProject: "p" });
  expect(dashboardSearch({ view: "improve", surface: "../untrusted" })).toEqual({
    view: "improve",
  });
  expect(dashboardSearch({ view: "gallery", studioProject: "unrelated" })).toEqual({
    view: "gallery",
  });
});
