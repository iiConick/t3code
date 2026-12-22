import { ProjectId, ProviderInstanceId, type SkillStudioInput } from "@t3tools/contracts";
import { useState, type ComponentProps } from "react";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import "~/index.css";
import { EnhancePromptButton } from "./EnhancePrompt";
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
type Request = NonNullable<ComponentProps<typeof ComposerAssistanceView>["request"]>;
function Fixture({ request }: { request: Request }) {
  const [text, setText] = useState(prompt);
  return (
    <div className="mx-auto max-w-2xl p-3">
      <ComposerAssistanceView
        modelSelection={model}
        threadId={null}
        projectId={ProjectId.make("research")}
        prompt={text}
        skills={[skill]}
        files={files}
        clarification="balanced"
        request={request}
        replace={(expected, next) => {
          if (text !== expected) return false;
          setText(next);
          return true;
        }}
      />
      <p data-testid="draft">{text}</p>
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

it("protects edits during enhancement and restores the original draft with its references after repeated revisions", async () => {
  const pending = Promise.withResolvers<{ prompt: string; question: string }>();
  const calls: string[] = [];
  const revised = "$classify Check @report.md for accuracy only today.";
  let aborted = false;
  function Editor() {
    const [value, setValue] = useState(prompt);
    return (
      <>
        <textarea
          aria-label="Draft"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <EnhancePromptButton
          prompt={value}
          replace={(expected, next) => {
            if (expected !== value) return false;
            setValue(next);
            return true;
          }}
          enhance={async (text, signal) => {
            calls.push(text);
            if (calls.length === 1) {
              signal.addEventListener("abort", () => {
                aborted = true;
              });
              return pending.promise;
            }
            return {
              prompt: calls.length === 2 ? revised + labels : text + " Use new.csv.",
              question: "",
            };
          }}
        />
      </>
    );
  }
  await using screen = await render(<Editor />);
  const draft = screen.getByRole("textbox", { name: "Draft" });
  const enhance = button("Enhance prompt");
  await enhance.click();
  await draft.fill(prompt + " Review carefully.");
  expect(aborted).toBe(true);
  pending.resolve({ prompt: revised + labels, question: "" });
  await expect.element(draft).toHaveValue(prompt + " Review carefully.");
  await enhance.click();
  await expect.element(draft).toHaveValue(revised + chips);
  await enhance.click();
  await expect.element(draft).toHaveValue(revised + chips + " Use new.csv.");
  expect(calls.at(-1)).toBe(revised + labels);
  await button("Revert").click();
  await expect.element(draft).toHaveValue(prompt + " Review carefully.");
  await expect.element(button("Revert")).not.toBeInTheDocument();
  await expect.element(enhance).toBeEnabled();
});
