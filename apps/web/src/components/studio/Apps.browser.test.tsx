import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { EnvironmentId, ProjectId, ProviderInstanceId } from "@t3tools/contracts";
import { render } from "../../../test/render";
import "~/index.css";
import { removeLocalStorageItem } from "../../hooks/useLocalStorage";
import { InteractiveApps } from "./Apps";
import { chatMarkdownClipboardPayload } from "~/markdown-clipboard";
import { type Studio, studioKey } from "./studio";

function sample(key: string): Studio {
  return {
    key,
    project: {
      id: ProjectId.make(key),
      environmentId: EnvironmentId.make("test"),
      workspaceRoot: "/workspace",
      title: "Study",
      scripts: [],
      defaultModelSelection: null,
      createdAt: "2026-11-01T00:00:00Z",
      updatedAt: "2026-11-01T00:00:00Z",
    },
    models: [],
    threads: [],
    canLaunch: false,
    branch: null,
    revision: null,
    dirty: false,
    open: vi.fn(),
    status: () => "unknown",
    read: async () => "",
    readRun: async () => ({ text: "", runId: null }),
    stop: async () => {},
    prompts: async () => [],
    launch: vi.fn<Studio["launch"]>(),
  };
}
const action = (name: string) => page.getByRole("button", { name, exact: true });
const box = (name: string) => page.getByRole("textbox", { name, exact: true });

it("keeps checks on the correct record after sorting, a project switch and appending reordered fields", async () => {
  const first = sample("app-test-first");
  const other = sample("app-test-other");
  const clean = () => {
    for (const project of [first, other]) removeLocalStorageItem(studioKey(project.key, "apps"));
  };
  clean();
  using _cleanup = { [Symbol.dispose]: clean };
  await using screen = await render(<InteractiveApps studio={first} />);
  await box("App name").fill("Runs");
  await using rendered = await render(
    <table>
      <thead>
        <tr>
          <th>Model</th>
          <th>F1</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Alpha</td>
          <td>0.85</td>
        </tr>
        <tr>
          <td>Beta</td>
          <td>0.77</td>
        </tr>
        <tr>
          <td>Excluded</td>
          <td>0.33</td>
        </tr>
      </tbody>
    </table>,
  );
  const range = document.createRange();
  range.setStart(rendered.container.querySelector("th")!.firstChild!, 0);
  range.setEnd(
    rendered.container.querySelector("tbody tr:nth-child(2) td:last-child")!.firstChild!,
    4,
  );
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  const markdown = chatMarkdownClipboardPayload(selection)?.text;
  selection.removeAllRanges();
  expect(markdown).not.toContain("Excluded");
  await rendered.unmount();
  await box("Source data").fill(markdown!);
  await action("Tracker").click();
  await action("Create app").click();
  await action("F1").click();
  await page.getByRole("checkbox", { name: "Complete row 2" }).click();
  await screen.rerender(<InteractiveApps studio={other} />);
  await expect.element(box("Source data")).toHaveValue("");
  await screen.rerender(<InteractiveApps studio={first} />);
  await action("Append rows").click();
  await box("Source data").fill("F1,Model\n0.74,Gamma");
  await action("Append rows").click();
  await expect.element(page.getByRole("checkbox", { name: "Complete row 2" })).toBeChecked();
  await expect.element(page.getByRole("checkbox", { name: "Complete row 3" })).not.toBeChecked();
  await action("Chart").click();
  await expect.element(page.getByText("Gamma", { exact: true })).toBeVisible();
  await expect.element(page.getByText("0.74", { exact: true })).toBeVisible();
  expect(first.launch).not.toHaveBeenCalled();
});

it("asks before sending a revision and keeps the agent's result inert and separate from the original", async () => {
  const base = sample("app-test-revision");
  const clean = () => removeLocalStorageItem(studioKey(base.key, "apps"));
  clean();
  using _cleanup = { [Symbol.dispose]: clean };
  const reply = '[{"Name":"<img src=x onerror=alert(1)>"}]';
  const launch = vi.fn<Studio["launch"]>(async () => "private-thread");
  const studio: Studio = {
    ...base,
    launch,
    canLaunch: true,
    models: [
      {
        id: "mock",
        label: "Mock",
        selection: { instanceId: ProviderInstanceId.make("mock"), model: "stub" },
      },
    ],
    status: () => "complete",
    read: async () => reply,
  };
  const blobs: Blob[] = [];
  const url = URL.createObjectURL.bind(URL);
  using _url = vi.spyOn(URL, "createObjectURL").mockImplementation((source) => {
    if (source instanceof Blob) blobs.push(source);
    return url(source);
  });
  using _click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  await using screen = await render(<InteractiveApps studio={studio} />);
  await box("App name").fill("Original");
  await box("Source data").fill("Name,Score\nModel A,9");
  await action("Create app").click();
  await action("Revise with AI").click();
  await box("What should change?").fill("Keep the name only");
  expect(launch).not.toHaveBeenCalled();
  await action("Send and start agent").click();
  await action("Review as new app").click();
  await expect.element(box("Source data")).toHaveValue(reply);
  await action("Cancel").click();
  await expect.element(page.getByText("Model A", { exact: true })).toBeVisible();
  await action("Review as new app").click();
  await action("Create app").click();
  await expect
    .element(page.getByText("<img src=x onerror=alert(1)>", { exact: true }))
    .toBeVisible();
  expect(screen.container.querySelector("img")).toBeNull();
  await action("Export app").click();
  const file = await blobs.at(-1)!.text();
  expect(file).not.toContain("private-thread");
  expect(file).not.toContain("Keep the name only");
  expect(launch).toHaveBeenCalledTimes(1);
});
