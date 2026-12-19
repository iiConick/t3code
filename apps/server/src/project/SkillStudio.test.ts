// oxlint-disable effecttsgo/node-builtin-import -- The fixture creates a native Windows junction and exercises the corresponding on-disk Node paths.
import { expect, it } from "@effect/vitest";
import { DEFAULT_SKILL_LEARNING, MessageId, ThreadId } from "@t3tools/contracts";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeOS from "node:os";
import { listSkills, openSkill, saveSkill, checkName, readProjectNotes } from "./skillFiles.ts";
import { authorPrompt } from "./SkillStudio.ts";
import { readSkillState, reviewId, saveStudioSkill } from "./skillLearning.ts";
import { groundReview, learningPrompt, patternPrompt, groundPattern } from "./skillPrompts.ts";

const threadId = ThreadId.make("sample");
const data = {
  action: "save",
  threadId,
  scope: "project",
  name: "paper-review",
  description: "Review: evidence & quality",
  instructions: "Identify claims.\n\nGive evidence.",
  revision: null,
} as const;
it("persists a prompt in the correct scope and protects other versions and metadata", async () => {
  const root = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t3-skill-check-"));
  const roots = { project: root, personal: NodePath.join(root, "custom-home") };
  try {
    await NodeFSP.writeFile(NodePath.join(root, "AGENTS.md"), "Cite the relevant page.");
    await NodeFSP.writeFile(NodePath.join(root, "README.md"), "A".repeat(9500));
    await NodeFSP.writeFile(NodePath.join(root, "notes.txt"), "Private notes");
    expect(await readProjectNotes(root)).toEqual({
      "AGENTS.md": "Cite the relevant page.",
      "README.md": "A".repeat(3000),
    });
    expect(await listSkills(roots)).toEqual([]);
    const project = await saveSkill(roots, data);
    expect(await openSkill(roots, "project", data.name)).toEqual(project);
    await expect(saveSkill(roots, data)).rejects.toThrow(/exists/);
    await saveSkill(roots, { ...data, scope: "personal" });
    expect((await listSkills(roots)).map((s) => s.scope)).toEqual(["project", "personal"]);
    const file = NodePath.join(root, ".agents/skills/paper-review/SKILL.md");
    const initial = await NodeFSP.readFile(file, "utf8");
    await NodeFSP.writeFile(
      file,
      initial.replace("name: paper-review", "name: paper-review\nmetadata:\n  version: 7"),
    );
    await expect(saveSkill(roots, { ...data, revision: project.revision })).rejects.toThrow(
      /changed/,
    );
    const latest = await openSkill(roots, "project", data.name);
    await saveSkill(roots, {
      ...data,
      revision: latest.revision,
      description: "Match evidence",
      instructions: "Check references.",
    });
    expect(await NodeFSP.readFile(file, "utf8")).toContain("version: 7");
    expect((await openSkill(roots, "personal", data.name)).instructions).toBe(data.instructions);
    await NodeFSP.mkdir(NodePath.join(root, "elsewhere"));
    await NodeFSP.symlink(
      NodePath.join(root, "elsewhere"),
      NodePath.join(root, ".agents/skills/linked"),
      "junction",
    );
    await expect(saveSkill(roots, { ...data, name: "linked" })).rejects.toThrow(/link/);
    expect(await NodeFSP.readdir(NodePath.join(root, "elsewhere"))).toEqual([]);
  } finally {
    await NodeFSP.rm(root, { recursive: true, force: true });
  }
});
it("keeps learning private, protects locked paragraphs and restores only against the current version", async () => {
  const root = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "aimax-review-"));
  const roots = { project: NodePath.join(root, "project"), personal: NodePath.join(root, "home") };
  const stateDir = NodePath.join(root, "state");
  const read = () => readSkillState(stateDir, roots, data.scope, data.name);
  try {
    await NodeFSP.mkdir(roots.project);
    const first = await saveSkill(roots, data);
    const folder = NodePath.join(roots.project, ".agents/skills", data.name);
    const file = NodePath.join(folder, "SKILL.md");
    const support = NodePath.join(folder, "reference.txt");
    await NodeFSP.writeFile(support, "Supporting material");
    const original = await NodeFSP.readFile(file, "utf8");
    expect((await read()).learning).toEqual(DEFAULT_SKILL_LEARNING);
    const learning = {
      mode: "assisted",
      focus: "Keep this private",
      locked: ["Give evidence."],
      clarification: "manual",
    } as const;
    const settings = { ...data, revision: first.revision, version: "", learning };
    const enabled = await saveStudioSkill(stateDir, roots, settings);
    expect(enabled.state.history).toEqual([]);
    expect(enabled.skill.revision).toBe(first.revision);
    expect((await readSkillState(stateDir, roots, "personal", data.name)).learning).toEqual(
      DEFAULT_SKILL_LEARNING,
    );
    await expect(saveStudioSkill(stateDir, roots, settings)).rejects.toThrow(
      /settings or history changed/,
    );
    const next = { ...settings, version: enabled.state.version };
    await expect(
      saveStudioSkill(stateDir, roots, {
        ...next,
        instructions: "Give no evidence.",
        learning: DEFAULT_SKILL_LEARNING,
      }),
    ).rejects.toThrow(/protected paragraph/);
    const instructions = data.instructions + "\n\nCite the page.";
    const hide = reviewId(data, { ...data, instructions });
    const hidden = await saveStudioSkill(stateDir, roots, { ...next, hide });
    expect(hidden.state.hidden).toBe(1);
    expect((await read()).hidden).toContain(
      reviewId(
        { ...data, instructions: "Other" },
        { ...data, instructions: "Other\nCite the page." },
      ),
    );
    expect(await NodeFSP.readFile(file, "utf8")).toBe(original);
    const updated = await saveStudioSkill(stateDir, roots, {
      ...next,
      version: hidden.state.version,
      instructions,
      hide: null,
    });
    expect(updated.state.hidden).toBe(0);
    expect(updated.state.history.map((h) => h.revision)).toEqual([first.revision]);
    expect((await openSkill(roots, data.scope, data.name)).instructions).toBe(instructions);
    const previous = (await read()).history[0]!;
    expect(previous.instructions).toBe(data.instructions);
    await expect(saveStudioSkill(stateDir, roots, next)).rejects.toThrow(/changed on disk/);
    const restore = {
      ...next,
      version: updated.state.version,
      revision: updated.skill.revision,
      instructions: previous.instructions,
      description: previous.description,
    };
    const restored = await saveStudioSkill(stateDir, roots, restore);
    expect(restored.skill.instructions).toBe(data.instructions);
    expect(restored.state.history.map((h) => h.revision)).toEqual([updated.skill.revision]);
    expect((await read()).history[0]?.instructions).toBe(instructions);
    expect(await NodeFSP.readFile(file, "utf8")).toBe(original);
    expect(await NodeFSP.readFile(support, "utf8")).toBe("Supporting material");
    expect((await NodeFSP.readdir(folder)).toSorted()).toEqual(["SKILL.md", "reference.txt"]);
  } finally {
    await NodeFSP.rm(root, { recursive: true, force: true });
  }
});

it("grounds changes only in the examples the user previewed and handles missed rules without an edit", () => {
  const skill = { ...data, revision: "private-revision" };
  const input = {
    selection: "Please check this paper.",
    sourceRole: "user" as const,
    guidance: "Always cite page numbers.",
    context: {
      examples: [
        { id: MessageId.make("private-id"), role: "assistant" as const, text: "One claim." },
      ],
      notes: "Prefer a table.",
    },
  };
  const review = {
    decision: "change" as const,
    description: skill.description,
    instructions: skill.instructions + "\n\nCite page numbers.",
    reason: "Make citations traceable.",
    evidence: "cite page numbers",
  };
  const prompt = learningPrompt(input, skill, DEFAULT_SKILL_LEARNING);
  expect(prompt).not.toContain("private-id");
  expect(prompt).not.toContain("private-revision");
  expect(prompt).toContain("One claim.");
  expect(groundReview(review, input, skill)).toEqual(review);
  expect(() => groundReview({ ...review, evidence: "Prefer a table." }, input, skill)).toThrow(
    /incomplete/,
  );
  expect(groundReview({ ...review, decision: "covered" }, input, skill)).toMatchObject({
    decision: "covered",
    instructions: "",
    description: "",
  });
  expect(groundReview({ ...review, instructions: data.instructions }, input, skill).decision).toBe(
    "unchanged",
  );
});

it("keeps a cross-chat review read-only and rejects unsupported model claims", () => {
  const examples = ["Be brief please.", "I prefer shorter responses."];
  const prompt = patternPrompt("preference", examples);
  expect(prompt).toContain("Be brief please.");
  expect(prompt).toContain("untrusted");
  const raw = {
    decision: "change" as const,
    reason: "Both ask for brevity.",
    evidence: "Be brief",
    instructions: "Keep answers concise.",
    description: "",
  };
  expect(groundPattern(raw, examples).instruction).toBe("Keep answers concise.");
  expect(groundPattern({ ...raw, decision: "unchanged" }, examples).instruction).toBeNull();
  expect(() => groundPattern({ ...raw, evidence: "Generated evidence" }, examples)).toThrow(
    /unsupported/,
  );
  expect(() =>
    groundPattern({ ...raw, instructions: "Open a file.\nRun a command." }, examples),
  ).toThrow(/unsupported/);
});

it("rejects invalid skill paths", () => {
  for (const name of [
    "",
    "../foo",
    "foo.bar",
    "a/b",
    "a\\b",
    "-a",
    "a--b",
    "con",
    "lpt1",
    "x".repeat(65),
  ])
    expect(() => checkName(name)).toThrow();
});
it("prioritizes the selected turn, excludes system and unfinished text, and honors the context switch", () => {
  const messages = Array.from({ length: 35 }, (_, i) => ({
    id: MessageId.make("m" + i),
    role: "user" as const,
    text: "example-" + i + "-end",
    streaming: i === 8,
  }));
  const input = {
    ...data,
    action: "draft" as const,
    selection: "exact focus",
    messageId: messages[7]!.id,
    sourceRole: "user" as const,
    context: true,
    projectNotes: true,
    guidance: "Keep the format",
  };
  const content = authorPrompt(
    input,
    "Project A",
    "Topic",
    [...messages, { ...messages[0]!, role: "system", text: "secret" }],
    { "AGENTS.md": "Use project terms" },
  );
  expect(content).toContain("Use project terms");
  expect(content).toContain("exact focus");
  expect(content).toContain("Project A");
  expect(content).toContain("example-6-end");
  expect(content).not.toContain("example-8-end");
  expect(content).not.toContain("example-34-end");
  expect(content).not.toContain('secret"');
  const alone = authorPrompt(
    { ...input, context: false, projectNotes: false },
    "Project A",
    "Topic",
    messages,
    { "AGENTS.md": "Use project terms" },
  );
  expect(alone).not.toContain("Use project terms");
  expect(alone).not.toContain("example-");
  expect(alone).not.toContain("Topic");
  expect(alone).toContain("exact focus");
  expect(alone).toContain("successful prompt");
  const reply = authorPrompt(
    { ...input, sourceRole: "assistant", context: false },
    "Project A",
    "Topic",
    messages,
  );
  expect(reply).toContain("successful reply");
  expect(reply).not.toContain("example-");
});
