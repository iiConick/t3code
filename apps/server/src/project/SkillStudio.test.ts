// oxlint-disable effecttsgo/node-builtin-import -- The fixture creates a native Windows junction and exercises the corresponding on-disk Node paths.
import { expect, it } from "@effect/vitest";
import { MessageId, ThreadId } from "@t3tools/contracts";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeOS from "node:os";
import { listSkills, openSkill, saveSkill, checkName, readProjectNotes } from "./skillFiles.ts";
import { authorPrompt } from "./SkillStudio.ts";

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
