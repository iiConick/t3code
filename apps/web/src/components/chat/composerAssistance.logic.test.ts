import { expect, it } from "vite-plus/test";
import {
  composerHint,
  draftSkills,
  resolveDraftSkills,
  editablePrompt,
  preservesComposerReferences,
  removeSkillMention,
  savedFormat,
} from "./composerAssistance.logic";

it("asks about the target only when multiple datasets are plausible", () => {
  const files = ["a.csv", "B.parquet", "guide.pdf"];
  expect(composerHint("Run my usual analysis.", files, "independent")).toBe("dataset");
  expect(composerHint("Analyze this.", files, "manual")).toBeNull();
  expect(composerHint("Analyze this.", ["a.csv", "guide.pdf"], "balanced")).toBeNull();
  for (const request of [
    "Compare both datasets",
    "Use b.parquet for the analysis.",
    "Analyze each file",
    "/analyze data",
    "Review the report",
    "Analyze the second file",
  ]) {
    expect(composerHint(request, files, "balanced")).toBeNull();
  }
});

it("respects clarification style and never surfaces a table default over today's specific choice", () => {
  expect(composerHint("Create a presentation", [], "balanced")).toBe("audience");
  expect(composerHint("Create a presentation for clients", [], "balanced")).toBeNull();
  expect(composerHint("Create a presentation", [], "independent")).toBeNull();
  expect(
    composerHint("Create a presentation", [], "balanced", ["Write for researchers."]),
  ).toBeNull();
  expect(composerHint("Review this proposal", [], "collaborative", ["Use a table."])).toBeNull();
  expect(composerHint("Review this proposal", [], "collaborative")).toBe("format");
  expect(composerHint("Review this proposal", [], "balanced")).toBeNull();
  expect(composerHint("Review this proposal as a table", [], "collaborative")).toBeNull();
  const format = "Report results in a Markdown table.";
  expect(savedFormat("Run my usual analysis.", [format])).toBe(format);
  expect(savedFormat("Analyze [data.csv](t3-context://v1/file/f1)", [format])).toBe(format);
  expect(savedFormat("Accuracy only today.", [format])).toBeNull();
  expect(savedFormat("Run my usual analysis.", ["Use a table if asked."])).toBeNull();
});

it("matches explicit, enabled, unambiguous skills and removes just their occurrences", () => {
  const s = { name: "review", path: "/project/.agents/skills/review/SKILL.md", enabled: true };
  const text = "$review Analyze @data.csv using $review";
  expect(draftSkills(text, [])).toHaveLength(0);
  expect(draftSkills(text, [{ ...s, enabled: false }])).toHaveLength(0);
  expect(draftSkills(text, [s, { ...s, path: "/other" }])).toHaveLength(0);
  const matches = draftSkills(text, [s]);
  expect(matches).toHaveLength(1);
  expect(resolveDraftSkills(text, [s]).unresolved).toBe(false);
  expect(resolveDraftSkills(text + " $missing", [s]).unresolved).toBe(true);
  expect(resolveDraftSkills(text, [s, { ...s, path: "/other" }]).unresolved).toBe(true);
  expect(removeSkillMention(text, matches[0]!)).toBe("Analyze @data.csv using ");
  expect(draftSkills("$50 and $unknown", [s])).toHaveLength(0);
});

it("keeps chip identities local even for repeated labels and literal marker text", () => {
  const first = "[data.csv](t3-context://v1/file/f1)";
  const second = "[data.csv](t3-context://v1/file/f2)";
  const source = "Keep ⟦1 · data.csv⟧ " + first + " and " + second;
  const preview = editablePrompt(source);
  expect(preview.text).toBe("Keep ⟦1 · data.csv⟧ ⟦2 · data.csv⟧ and ⟦3 · data.csv⟧");
  expect(preview.restore(preview.text + " today")).toBe(source + " today");
  const swapped = preview.restore("Keep ⟦1 · data.csv⟧ ⟦3 · data.csv⟧ and ⟦2 · data.csv⟧");
  expect(preservesComposerReferences(source, swapped)).toBe(false);
});

it("rejects lost or injected references, links and command conversions", () => {
  const text = "$review Check @data.csv and [details](doc.md) at https://example.org.";
  expect(preservesComposerReferences(text, text + " Include caveats.")).toBe(true);
  for (const edit of [
    "/run " + text,
    text + " $extra",
    text.replace("$review ", ""),
    text.replace("@data.csv", "@old.csv"),
    text.replace("doc.md", "doc2.md"),
    text.replace("example.org", "example.com"),
  ]) {
    expect(preservesComposerReferences(text, edit)).toBe(false);
  }
});
