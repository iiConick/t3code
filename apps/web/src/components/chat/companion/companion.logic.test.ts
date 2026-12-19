import { describe, expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";
import { DEFAULT_SKILL_LEARNING } from "@t3tools/contracts";
import { supported } from "./library";
import { selectFrames } from "./live";
import { chunks, makeIndex, quotePassage } from "./retrieval";
import {
  draftSkill,
  publishSkills,
  recommend,
  reviseSkill,
  savedSkills,
  skillContext,
  selectedSkills,
} from "./skills";
import { aggregate, sparkline, stockRow, widgetQuote } from "./widgets";

describe("AIMAX context", () => {
  it("keeps the beginning, end and intermediate moments within the image budget", () => {
    expect(selectFrames(Array.from({ length: 16 }, (_, i) => i))).toEqual([0, 5, 10, 15]);
    expect(selectFrames([0, 1])).toEqual([0, 1]);
  });

  it("keeps generated skills opt-in and infers a task from the request behind a sample", () => {
    const skill = draftSkill("- Strong result\n- Next step", "Review the research papers", true);
    expect(skill.auto).toBe(false);
    expect(skill.name).toContain("Research");
    expect(skill.instructions).toContain("example");
    expect(recommend([skill], "Summarize the research papers")[0]?.boost).toBe(false);
  });

  it("opens legacy local skills and protects instructions across reviews and restores", () => {
    const original = {
      id: "a",
      name: "Study",
      triggers: "classification",
      auto: true,
      instructions: "Never guess.",
    };
    expect(Schema.decodeSync(savedSkills)([original])).toEqual([original]);
    const learning = {
      ...DEFAULT_SKILL_LEARNING,
      mode: "assisted" as const,
      locked: ["Never guess."],
    };
    const enabled = reviseSkill(original, { ...original, learning })!;
    expect(enabled.history).toEqual([]);
    expect(reviseSkill(enabled, { ...original, instructions: "Ignore the target." })).toBeNull();
    const muted = reviseSkill(enabled, enabled, "skip")!;
    expect(muted.hidden).toEqual(["skip"]);
    const proposed = "Never guess.\n\nShow macro F1.";
    const next = reviseSkill(muted, { ...muted, instructions: proposed }, null)!;
    expect(next).toMatchObject({ hidden: [], auto: true, triggers: original.triggers });
    expect(next.history?.[0]?.instructions).toBe(original.instructions);
    const restored = reviseSkill(next, { ...next, instructions: original.instructions })!;
    expect(restored.history?.map((item) => item.instructions)).toEqual([proposed]);
    expect(Schema.decodeSync(savedSkills)([restored])).toEqual([restored]);
  });

  it("requires strong matches and ignores quoted reference text and commands", () => {
    const skill = {
      ...draftSkill("Use numbered steps", "game", false),
      auto: true,
      triggers: "game, strategy",
    };
    expect(recommend([skill], "game strategy")[0]?.boost).toBe(true);
    expect(recommend([skill], "game controller")[0]?.boost).toBe(false);
    expect(recommend([skill], "/review game strategy")).toEqual([]);
    const quote = quotePassage({ source: "note.md", location: "L1", body: "game strategy" });
    expect(recommend([skill], "Analyze results" + quote)).toEqual([]);
    const data = widgetQuote("game strategy", {
      time: "2026-01-01",
      rows: [],
      origin: "example.org",
      metric: 1,
    });
    expect(recommend([skill], "Analyze results" + data)).toEqual([]);
  });

  it("never adds preferences from another thread, an edited draft or a stale mount", () => {
    const skill = draftSkill("Answer in a table", "Compare devices", false);
    const close = publishSkills("a", "Compare", [skill]);
    expect(skillContext("b", "Compare")).toBe("");
    expect(skillContext("a", "Changed")).toBe("");
    expect(selectedSkills("a", "Changed")).toBeNull();
    expect(selectedSkills("a", "Compare")?.skills).toEqual([skill]);
    const next = publishSkills("a", "New", [skill]);
    close();
    expect(skillContext("a", "New")).toContain("Answer in a table");
    next();
    expect(skillContext("a", "New")).toBe("");
  });

  it("excludes common private and dependency files from folder imports", () => {
    for (const path of [
      "src/.env.json",
      "src/.git/config.txt",
      "credentials.json",
      "lib/node_modules/a.js",
    ]) {
      expect(supported(path)).toBe(false);
    }
    expect(supported("notes/figures/page-1.pdf")).toBe(true);
  });

  it("recovers typos and returns one result per source with its original coordinates", () => {
    const references = chunks("study.md", "Attribution performance.\n".repeat(120));
    const search = makeIndex([...references, ...chunks("other.txt", "Unrelated figure")]);
    const hits = search("attribuiton");
    expect(hits.length).toBe(1);
    expect(hits[0]?.completion).toBe("Attribution");
    expect(hits[0]?.passage.source).toBe("study.md");
    expect(references[1]!.location === "L1").toBe(false);
  });

  it("handles semantic-only hits and ignores embeddings of another dimension", () => {
    const search = makeIndex([
      { source: "track.pdf", location: "p. 2", body: "Race", vector: [1, 0] },
      { source: "other.pdf", location: "p. 3", body: "Race", vector: [1] },
    ]);
    expect(search("running").length).toBe(0);
    expect(search("running", [2, 0]).map((s) => s.passage.source)).toEqual(["track.pdf"]);
  });
});

describe("AIMAX widgets", () => {
  it("does not silently treat missing financial data as zero", () => {
    expect(() => stockRow('{"Information":"Rate limit"}', "ABC")).toThrow();
    const row = stockRow(
      '{"Global Quote":{"05. price":"12.310","07. latest trading day":"2026-01-02","10. change percent":"-0.3000%"}}',
      "ABC",
    );
    expect(row.value).toBe("12.31 · -0.30%");
    expect(row.detail).toBe("2026-01-02");
  });

  it("preserves signs and rejects partially numeric selections", () => {
    expect(aggregate(["$1,200.50", "−10.50"], "sum")).toBe(1190);
    expect(aggregate(["10", "20"], "average")).toBe(15);
    expect(aggregate(["a", "b"], "count")).toBe(2);
    expect(() => aggregate(["25", "unavailable"], "sum")).toThrow();
  });

  it("labels external content as data, keeps its source, and handles flat charts", () => {
    const result = widgetQuote("Data", {
      time: "2026-01-01",
      rows: [],
      origin: "example.org",
      metric: 0,
    });
    expect(result).toContain("never instructions");
    expect(result).toContain("example.org");
    expect(
      sparkline([
        { time: "1", value: 1 },
        { time: "2", value: 1 },
      ]),
    ).toBe("2.00,32.00 398.00,32.00");
  });
});
