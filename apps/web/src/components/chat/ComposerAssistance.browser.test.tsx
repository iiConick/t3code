import {
  ProjectId,
  ProviderInstanceId,
  type SkillStudioInput,
  type SkillStudioResult,
} from "@t3tools/contracts";
import { useState, type ComponentProps } from "react";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import "~/index.css";
import { ComposerAssistanceView } from "./ComposerAssistance";

const model = { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4-mini" };
const skill = {
  name: "classify",
  path: "/work/.agents/skills/classify/SKILL.md",
  enabled: true,
  description: "Analyze a dataset.",
};
const files = [
  { id: "f1", name: "old.csv" },
  { id: "f2", name: "new.csv" },
];
const requestText = "$classify Run my usual analysis on @report.md but accuracy only today.";
const chips = " [old.csv](t3-context://v1/file/file_f1) [new.csv](t3-context://v1/file/file_f2)";
const labels = " ⟦1 · old.csv⟧ ⟦2 · new.csv⟧";
const prompt = requestText + chips;
const button = (name: string) => page.getByRole("button", { name, exact: true });
const revision = page.getByRole("textbox", { name: "Revision", exact: true });
type Request = NonNullable<ComponentProps<typeof ComposerAssistanceView>["request"]>;
function Fixture({ request, passive = false }: { request: Request; passive?: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(prompt);
  return (
    <div className="mx-auto max-w-2xl p-3">
      <ComposerAssistanceView
        model={model}
        modelSelection={model}
        threadId={null}
        projectId={ProjectId.make("research")}
        prompt={text}
        passive={passive}
        skills={[skill]}
        files={files}
        images={[]}
        clarification="balanced"
        open={open}
        close={() => setOpen(false)}
        request={request}
        replace={(expected, next) => {
          if (text !== expected) return false;
          setText(next);
          return true;
        }}
      />
      <p data-testid="draft">{text}</p>
      <button type="button" onClick={() => setOpen(true)}>
        Enhance
      </button>
    </div>
  );
}
const sources = {
  action: "sources",
  skills: [
    {
      name: skill.name,
      scope: "project",
      instructions: "Report macro F1 as a table.",
      clarification: "independent",
    },
  ],
} as const;

it("reads explicit skills without invoking a model and offers a reversible dataset choice", async () => {
  const calls: SkillStudioInput[] = [];
  await using screen = await render(
    <Fixture
      passive
      request={async (input) => {
        calls.push(input);
        return sources;
      }}
    />,
  );
  await expect.element(button("new.csv")).toBeVisible();
  expect(calls).toMatchObject([
    { action: "sources", skills: [{ name: skill.name, path: skill.path }] },
  ]);
  await button("new.csv").click();
  const draft = screen.getByTestId("draft");
  await expect.element(draft).toHaveTextContent(prompt + " Use new.csv.");
  await button("Undo").click();
  await expect.element(draft).toHaveTextContent(prompt);
  await expect.element(button("old.csv")).not.toBeInTheDocument();
  await button("Context (1)").click();
  await button("Remove $classify").click();
  await expect.element(draft).toHaveTextContent(prompt.replace("$classify ", ""));
  await button("Undo").click();
  await expect.element(draft).toHaveTextContent(prompt);
  expect(calls.every((c) => c.action === "sources")).toBe(true);
});

it("uses only previewed context, preserves references and leaves the draft alone until explicit application", async () => {
  const calls: SkillStudioInput[] = [];
  const pending = Promise.withResolvers<SkillStudioResult>();
  let aborted = false;
  const revised = "$classify Check @report.md for accuracy only today.";
  await using screen = await render(
    <Fixture
      request={async (input, signal) => {
        calls.push(input);
        if (input.action === "sources") return sources;
        if (calls.filter((c) => c.action === "enhance").length === 1) {
          signal.addEventListener("abort", () => {
            aborted = true;
          });
          return pending.promise;
        }
        return {
          action: "enhance",
          result: { prompt: revised + labels, question: "Which dataset should I use?" },
        };
      }}
    />,
  );
  const draft = screen.getByTestId("draft");
  const open = async () => {
    await screen.getByText("Enhance", { exact: true }).click();
    await expect.element(button("Generate revision")).toBeEnabled();
  };
  expect(calls).toEqual([]);
  await open();
  expect(calls).toHaveLength(1);
  await page.getByRole("checkbox", { name: "$classify", exact: true }).click();
  await button("Generate revision").click();
  expect(calls.at(-1)).toMatchObject({
    action: "enhance",
    prompt: requestText + labels,
    sources: "Attachment name: old.csv\n\nAttachment name: new.csv",
  });
  await button("Keep original").click();
  expect(aborted).toBe(true);
  pending.resolve({
    action: "enhance",
    result: { prompt: "Unexpected late result", question: "" },
  });
  await expect.element(draft).toHaveTextContent(prompt);
  await open();
  await button("Generate revision").click();
  await expect.element(revision).toHaveValue(revised + labels);
  expect(calls.at(-1)).toMatchObject({
    action: "enhance",
    prompt: requestText + labels,
    clarification: "independent",
    sources:
      "$classify\nReport macro F1 as a table.\n\nAttachment name: old.csv\n\nAttachment name: new.csv",
  });
  await expect.element(page.getByText("Which dataset should I use?")).toBeVisible();
  await revision.fill(revised);
  await expect.element(button("Use revision")).toBeDisabled();
  await revision.fill(revised + labels + " Use new.csv.");
  await button("Use revision").click();
  await expect.element(draft).toHaveTextContent(revised + chips + " Use new.csv.");
  await button("Undo").click();
  await expect.element(draft).toHaveTextContent(prompt);
});
