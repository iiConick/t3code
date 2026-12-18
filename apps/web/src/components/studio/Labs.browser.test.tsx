import { EnvironmentId, ProjectId, ProviderInstanceId } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { removeLocalStorageItem } from "../../hooks/useLocalStorage";
import { type Studio, studioKey } from "./studio";
import { Playground, ResearchLab } from "./Labs";
import "~/index.css";

const button = (name: string) => page.getByRole("button", { name, exact: true });
const text = (name: string) => page.getByRole("textbox", { name, exact: true });
function setup(kind: string) {
  const launch = vi.fn<Studio["launch"]>(async ({ modelId }) => "thread-" + modelId);
  const read = vi.fn<Studio["read"]>(async (id) =>
    id === "thread-one" ? "First output" : "Second output",
  );
  const studio: Studio = {
    key: "labs-browser-test-" + kind,
    canLaunch: true,
    launch,
    read,
    readRun: async (id, prompt) => ({ text: await read(id, prompt), runId: id }),
    status: () => "complete",
    open: vi.fn(),
    stop: vi.fn(),
    prompts: vi.fn(async () => ["Compare"]),
    threads: [],
    branch: "main",
    revision: "b43ab623",
    dirty: false,
    models: ["one", "two"].map((id) => ({
      id,
      label: "Provider " + id,
      selection: { instanceId: ProviderInstanceId.make("test"), model: id },
    })),
    project: {
      id: ProjectId.make("test"),
      title: "Lab",
      environmentId: EnvironmentId.make("local"),
      workspaceRoot: "/example",
      defaultModelSelection: null,
      createdAt: "2026-03-01T00:00:00.000Z",
      updatedAt: "2026-03-01T00:00:00.000Z",
      scripts: [],
    },
  };
  return {
    studio,
    launch,
    read,
    [Symbol.dispose]() {
      removeLocalStorageItem(studioKey(studio.key, kind));
    },
  };
}

it("requires an explicit launch per model, masks identities during scoring and persists locked results", async () => {
  using test = setup("playground");
  await using screen = await render(<Playground studio={test.studio} />);
  await text("Shared task").fill("Compare");
  await button("Save trial").click();
  expect(test.launch).not.toHaveBeenCalled();
  await button("Run A").click();
  expect(test.launch).toHaveBeenCalledTimes(1);
  expect(test.launch).toHaveBeenCalledWith(
    expect.objectContaining({ prompt: "Compare", modelId: "one" }),
  );
  await button("Run B").click();
  expect(test.launch).toHaveBeenCalledTimes(2);
  await button("Start blind review").click();
  await expect.element(page.getByText("First output")).toBeVisible();
  await expect.element(page.getByText("Second output")).toBeVisible();
  expect(test.read).toHaveBeenCalledWith("thread-one", "Compare");
  expect(screen.container.textContent).not.toContain("Provider one");
  expect(screen.container.textContent).not.toContain("Provider two");
  await page
    .getByRole("group", { name: "Rate answer A" })
    .getByRole("button", { name: "5" })
    .click();
  await expect.element(button("Lock scores and reveal")).toBeDisabled();
  await page
    .getByRole("group", { name: "Rate answer B" })
    .getByRole("button", { name: "3" })
    .click();
  await button("Lock scores and reveal").click();
  await expect.element(button("Export results")).toBeVisible();
  await screen.rerender(<Playground key="return" studio={test.studio} />);
  await expect.element(page.getByText("Provider one", { exact: true }).last()).toBeVisible();
  await expect.element(page.getByText("Provider two", { exact: true }).last()).toBeVisible();
  expect(test.launch).toHaveBeenCalledTimes(2);
});

it("keeps saved commands and notes local when starting a research run", async () => {
  using test = setup("research");
  await using _screen = await render(<ResearchLab studio={test.studio} />);
  await button("New experiment").click();
  await text("Experiment name").fill("Research baseline");
  await expect.element(text("Git revision")).toHaveValue("b43ab623");
  await text("Reproduction command").fill("python local.py");
  await text("Observations and artifact paths").fill("Private results");
  await button("Save experiment").click();
  expect(test.launch).not.toHaveBeenCalled();
  await text("Agent instructions").fill("Check model shape");
  await button("Start agent").click();
  expect(test.launch).toHaveBeenCalledWith({
    title: "Research baseline",
    modelId: "one",
    prompt: "Check model shape",
  });
  test.read.mockResolvedValue("Model evaluated\nmacro_f1 = 0.84");
  await button("Capture initial reply").click();
  expect(test.read).toHaveBeenCalledWith("thread-one", "Check model shape");
  await expect.element(button("Add these metrics")).toBeVisible();
  await _screen.rerender(
    <ResearchLab studio={{ ...test.studio, key: test.studio.key + "-other" }} />,
  );
  await expect.element(page.getByText("Start with a baseline")).toBeVisible();
  expect(_screen.container.textContent).not.toContain("Private results");
  await _screen.rerender(<ResearchLab studio={test.studio} />);
  await button("Add these metrics").click();
  await page.getByRole("checkbox", { name: "Compare Research baseline" }).click();
  await expect.element(button("LaTeX table")).toBeEnabled();
  expect(test.launch).toHaveBeenCalledTimes(1);
});
