import {
  DEFAULT_SKILL_LEARNING,
  MessageId,
  ThreadId,
  type SkillDocument,
  type SkillStudioInput,
  type SkillStudioResult,
  type SkillStudioState,
} from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { useState } from "react";
import { render } from "../../../test/render";
import "~/index.css";
import type { SkillSource } from "./SkillStudio";
import SkillStudioDialog from "./SkillStudioDialog";
import LocalSkillEditor from "./companion/LocalSkillEditor";
import type { Skill } from "./companion/skills";

const prompt = "Review each research paper for unsupported claims and cite the relevant section.";
const answer =
  "Group findings by impact. Cite a section for each finding and suggest a specific fix.";
const reply: SkillSource = { text: answer, role: "assistant", messageId: MessageId.make("reply") };
const question: SkillSource = { text: prompt, role: "user", messageId: MessageId.make("question") };
const button = (name: string) => page.getByRole("button", { name, exact: true });
const box = (name: string) => page.getByRole("textbox", { name, exact: true });
type Request = (input: SkillStudioInput, signal: AbortSignal) => Promise<SkillStudioResult>;

function Editor({ request, insert }: { request: Request; insert: (text: string) => boolean }) {
  const [source, open] = useState<SkillSource | null | undefined>(reply);
  return source === undefined ? (
    <>
      <button type="button" onClick={() => open(question)}>
        Prompt
      </button>
      <button type="button" onClick={() => open(reply)}>
        Reply
      </button>
      <button type="button" onClick={() => open(null)}>
        Library
      </button>
    </>
  ) : (
    <SkillStudioDialog
      threadId={ThreadId.make("sample")}
      project="Research"
      model="gpt-6.3-astra"
      source={source}
      writable
      request={request}
      insert={insert}
      close={() => open(undefined)}
    />
  );
}

it("reviews a local AIMAX skill only on request and saves edited instructions locally", async () => {
  const data = {
    id: "project",
    name: "Review",
    instructions: "Check the facts.",
    auto: true,
    triggers: "review",
  };
  const calls: SkillStudioInput[] = [];
  const saves: Skill[] = [];
  const request: Request = async (input) => {
    calls.push(input);
    if (input.action === "preview")
      return { action: "preview", context: { examples: [], notes: "" } };
    if (input.action !== "reviewLocal") throw new Error(input.action);
    return {
      action: "review",
      id: "id",
      review: {
        decision: "change",
        description: data.name,
        instructions: "Check the facts.\n\nGroup findings by impact.",
        evidence: "Group findings by impact.",
        reason: "Keep the grouping.",
      },
    };
  };
  await using _screen = await render(
    <LocalSkillEditor
      edit={{ data, saved: true, source: reply, context: "" }}
      reviewer={{ model: "codex", threadId: ThreadId.make("local"), request }}
      write={(_old, current) => {
        if (current) saves.push(current);
        return true;
      }}
      cancel={() => undefined}
    />,
  );
  expect(calls).toHaveLength(0);
  await page.getByRole("switch", { name: "Assisted learning" }).click();
  await box("Learning focus").fill("Group related results");
  await button("Save and preview").click();
  await expect.element(button("Review suggestion")).toBeEnabled();
  expect(calls.map((item) => item.action)).toEqual(["preview"]);
  expect(saves[0]?.instructions).toBe(data.instructions);
  await button("Review suggestion").click();
  await button("Edit first").click();
  const instructions = box("Instructions added to the agent’s input");
  await expect.element(instructions).toHaveValue("Check the facts.\n\nGroup findings by impact.");
  await instructions.fill("Check the facts.\n\nList blockers first.");
  await button("Save skill").click();
  expect(saves).toHaveLength(2);
  expect(saves[1]).toMatchObject({
    auto: true,
    triggers: "review",
    instructions: "Check the facts.\n\nList blockers first.",
  });
  expect(saves[1]?.history?.[0]?.instructions).toBe(data.instructions);
  expect(calls.map((item) => item.action)).toEqual(["preview", "reviewLocal"]);
  expect(JSON.stringify(saves)).not.toContain(answer);
});

it("keeps a proposed cross-chat update as an editable draft until a separate file save", async () => {
  const skill: SkillDocument = {
    name: "study",
    scope: "project",
    description: "Assess model performance.",
    revision: "source-revision",
    instructions: "Never guess the dataset.",
  };
  const state: SkillStudioState = {
    version: "reviewed-version",
    learning: { ...DEFAULT_SKILL_LEARNING, mode: "assisted", locked: [skill.instructions] },
    history: [],
    hidden: 0,
  };
  const instructions = skill.instructions + "\n\nInclude macro F1.";
  const seed = {
    name: skill.name,
    description: skill.description,
    instructions,
    update: { skill, state },
  };
  const writes: SkillStudioInput[] = [];
  const request: Request = async (input) => {
    if (input.action !== "save") throw new Error(input.action);
    writes.push(input);
    return {
      action: "save",
      skill: { ...skill, instructions: input.instructions },
      state,
      refreshed: true,
    };
  };
  await using _screen = await render(
    <SkillStudioDialog
      project="Study"
      model={null}
      threadId={ThreadId.make("lab")}
      source={null}
      seed={seed}
      writable
      request={request}
      insert={() => false}
      close={() => {}}
    />,
  );
  await expect.element(box("Instructions")).toHaveValue(instructions);
  await box("Instructions").fill(instructions + " Add a confusion matrix.");
  expect(writes).toEqual([]);
  await button("Save changes").click();
  await expect.element(button("Done")).toBeVisible();
  expect(writes).toMatchObject([
    {
      action: "save",
      scope: "project",
      name: skill.name,
      revision: skill.revision,
      version: state.version,
      learning: state.learning,
      instructions: instructions + " Add a confusion matrix.",
    },
  ]);
});

it("only reviews visible excerpts, saves with approval and compares history before restoring", async () => {
  const initial: SkillDocument = {
    name: "review-paper",
    scope: "project",
    description: "Review a research paper.",
    instructions: "Identify unsupported claims.",
    revision: "first",
  };
  let skill = initial;
  let state: SkillStudioState = {
    version: "",
    learning: DEFAULT_SKILL_LEARNING,
    history: [],
    hidden: 0,
  };
  const proposal = initial.instructions + "\n\nGroup findings by impact.";
  const writes: SkillStudioInput[] = [];
  const reviews: SkillStudioInput[] = [];
  const request: Request = async (input) => {
    switch (input.action) {
      case "list":
        return { action: "list", items: [skill] };
      case "open":
        return { action: "open", skill, state };
      case "preview":
        return {
          action: "preview",
          context: {
            examples: input.context ? [{ id: question.messageId, role: "user", text: prompt }] : [],
            notes: input.projectNotes ? "AGENTS.md\nUse the lab style." : "",
          },
        };
      case "review":
        reviews.push(input);
        return {
          action: "review",
          id: "group-by-impact",
          review: {
            decision: "change",
            reason: "Grouping makes serious issues easier to find.",
            evidence: "Group findings by impact.",
            instructions: proposal,
            description: skill.description,
          },
        };
      case "save": {
        writes.push(input);
        state = {
          ...state,
          version: "v" + writes.length,
          learning: input.learning ?? state.learning,
          history:
            input.instructions === skill.instructions
              ? []
              : [{ revision: skill.revision, savedAt: "2026-12-19T13:00:00Z" }],
        };
        skill = {
          ...skill,
          instructions: input.instructions,
          revision: input.instructions === initial.instructions ? "first" : "second",
        };
        return { action: "save", skill, state, refreshed: true };
      }
      case "version":
        return { action: "version", draft: initial };
      default:
        throw new Error("Unexpected action " + input.action);
    }
  };
  await using _screen = await render(<Editor request={request} insert={() => false} />);
  await button("Learn from this").click();
  await page.getByText("$review-paper").first().click();
  await button("Enable Assisted learning").click();
  await box("Learning focus").fill("Organization of findings");
  await button("Save and preview").click();
  await expect.element(page.getByText("Nearby messages (1)")).toBeVisible();
  expect(reviews).toHaveLength(0);
  await page.getByRole("checkbox", { name: "Include nearby messages" }).click();
  await page.getByRole("checkbox", { name: "Attach project notes" }).click();
  await page.getByText("Project notes", { exact: true }).click();
  await expect.element(page.getByText(/Use the lab style/)).toBeVisible();
  await box("What should change?").fill("Keep this order in future reviews.");
  await button("Review suggestion").click();
  await expect.element(button("Accept and save")).toBeVisible();
  expect(reviews).toMatchObject([
    {
      version: "v1",
      selection: answer,
      context: { examples: [], notes: "AGENTS.md\nUse the lab style." },
    },
  ]);
  expect(writes).toMatchObject([
    {
      instructions: initial.instructions,
      learning: { mode: "assisted", focus: "Organization of findings" },
    },
  ]);
  await button("Dismiss").click();
  expect(writes).toHaveLength(1);
  await button("Learn from this").click();
  await button("Review suggestion").click();
  await button("Accept and save").click();
  await button("My skills").click();
  expect(writes[1]).toMatchObject({ revision: "first", instructions: proposal });
  await page.getByText("$review-paper").first().click();
  await button("Version history").click();
  await button("Compare").click();
  await expect.element(button("Restore version")).toBeVisible();
  expect(writes).toHaveLength(2);
  await button("Restore version").click();
  await expect.element(button("Done")).toBeVisible();
  expect(writes[2]).toMatchObject({
    revision: "second",
    version: "v2",
    instructions: initial.instructions,
  });
});

it("reviews agent output before writing, preserves manual changes and ignores late drafts", async () => {
  const saved: SkillDocument[] = [];
  const drafts: SkillStudioInput[] = [];
  const inserts: string[] = [];
  let next: Request | undefined;
  const request: Request = async (input, signal) => {
    if (next) {
      const intercept = next;
      next = undefined;
      return intercept(input, signal);
    }
    switch (input.action) {
      case "preview":
      case "review":
      case "reviewPattern":
      case "reviewLocal":
      case "version":
      case "sources":
      case "enhance":
        throw new Error("Unexpected skill action");
      case "list":
        return {
          action: "list",
          items: saved.filter(
            (s, i) => i === saved.findLastIndex((other) => other.name === s.name),
          ),
        };
      case "open": {
        const skill = saved.findLast((s) => s.name === input.name);
        if (!skill) throw new Error("Missing test skill");
        return { action: "open", skill };
      }
      case "draft":
        drafts.push(input);
        return {
          action: "draft",
          draft: {
            description: "Review a research paper for unsupported claims and missing evidence.",
            instructions:
              "## Review the paper\n\n1. Identify unsupported claims.\n2. Group findings by impact.\n3. Cite the section and propose a concrete fix for each finding.",
          },
        };
      case "save": {
        const skill = { ...input, revision: "v1" };
        saved.push(skill);
        return { action: "save", skill, refreshed: true };
      }
    }
  };
  const prior = { width: window.innerWidth, height: window.innerHeight };
  try {
    await page.viewport(1120, 800);
    await using screen = await render(
      <Editor
        request={request}
        insert={(text) => {
          inserts.push(text);
          return true;
        }}
      />,
    );
    await box("Skill name").fill("Review Paper");
    await expect.element(page.getByText(answer).last()).toBeVisible();
    await button("Generate draft").click();
    await expect.element(box("Instructions")).toBeVisible();
    expect((box("Instructions").element() as HTMLTextAreaElement).value).toContain(
      "Group findings",
    );
    expect(saved).toHaveLength(0);
    expect(drafts[0]).toMatchObject({
      name: "review-paper",
      selection: answer,
      context: true,
      projectNotes: true,
      messageId: "reply",
      sourceRole: "assistant",
    });
    await button("Save skill").click();
    await expect.element(button("Copy mention")).toBeVisible();
    expect(saved[0]?.scope).toBe("project");
    await button("My skills").click();
    await page.getByRole("searchbox").fill("paper");
    await expect.element(page.getByText("$review-paper")).toBeVisible();
    await page.getByText("$review-paper").click();
    await box("Instructions").fill("A manual edit");
    await button("Refine with AI").click();
    await box("What should change?").fill("Shorten the checklist");
    await page.getByRole("checkbox", { name: /Attach project notes/ }).click();
    await button("Refine draft").click();
    await button("Undo refinement").click();
    expect(drafts[1]).toMatchObject({
      projectNotes: false,
      context: false,
      instructions: "A manual edit",
      selection: "",
    });
    await expect.element(box("Instructions")).toHaveValue("A manual edit");
    await button("Save changes").click();
    await button("Use in chat").click();
    expect(inserts.at(-1)).toBe("$review-paper ");
    expect(saved[1]?.instructions).toBe("A manual edit");
    await page.viewport(390, 844);
    await screen.getByText("Prompt").click();
    await box("Skill name").fill("my-prompt");
    await button("Personal").click();
    await button("Use as written").click();
    await expect.element(box("Instructions")).toHaveValue(prompt);
    await box("When to use it").fill("For a review");
    await button("Save skill").click();
    await button("Insert instructions").click();
    expect(inserts.at(-1)).toBe(prompt + "\n");
    expect(saved[2]).toMatchObject({ name: "my-prompt", instructions: prompt, scope: "personal" });
    await screen.getByText("Library").click();
    await button("From this chat").click();
    await box("Skill name").fill("chat-flow");
    next = () => Promise.reject(new Error("Agent unavailable"));
    await button("Generate draft").click();
    await expect.element(page.getByText("Agent unavailable")).toBeVisible();
    await expect.element(box("Skill name")).toHaveValue("chat-flow");
    const pending = Promise.withResolvers<SkillStudioResult>();
    let aborted = false;
    next = (_request, signal) => {
      signal.addEventListener("abort", () => {
        aborted = true;
      });
      return pending.promise;
    };
    await button("Generate draft").click();
    await button("Cancel").click();
    expect(aborted).toBe(true);
    pending.resolve({
      action: "draft",
      draft: { description: "late", instructions: "Ignore me" },
    });
    await expect.element(box("Skill name")).toHaveValue("chat-flow");
    await button("Generate draft").click();
    await expect.element(button("Save skill")).toBeVisible();
    expect(drafts.at(-1)).toMatchObject({
      selection: "",
      messageId: null,
      sourceRole: null,
      context: true,
    });
    await button("Close").click();
    await button("Discard").click();
    expect(saved).toHaveLength(3);
    await page.viewport(1120, 800);
    await screen.getByText("Reply").click();
    await button("Update existing skill").click();
    await page.getByText("$review-paper").first().click();
    await box("What should change?").fill("Keep the structure of this reply");
    await button("Refine draft").click();
    await expect.element(button("Undo refinement")).toBeVisible();
    expect(drafts.at(-1)).toMatchObject({
      name: "review-paper",
      selection: answer,
      messageId: "reply",
      context: true,
    });
    expect(saved).toHaveLength(3);
  } finally {
    await page.viewport(prior.width, prior.height);
  }
});
