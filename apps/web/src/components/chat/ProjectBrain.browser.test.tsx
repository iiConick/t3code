import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import "~/index.css";
import {
  EnvironmentId,
  ProjectId,
  ThreadId,
  ProviderInstanceId,
  type BrainLibrary,
  type ProjectBrainInput,
  type ProjectBrainResult,
} from "@t3tools/contracts";
import BrainDialog from "./BrainDialog";
import { useReplyReview } from "./useReplyReview";

const button = (name: string) => page.getByRole("button", { name, exact: true });
const box = (name: string) => page.getByRole("textbox", { name, exact: true });
const checkbox = (name: string) => page.getByRole("checkbox", { name, exact: true });
const project = {
  projectId: ProjectId.make("project"),
  environmentId: EnvironmentId.make("local"),
};
const threadId = ThreadId.make("demosynth-audio");
const initial: BrainLibrary = {
  notes: [
    {
      path: "Decisions/Playback.md",
      body: "Offline only.",
      revision: "v1",
      modified: "2026-12-17",
    },
  ],
  archive: [],
  unavailable: null,
  skipped: 0,
  version: "a",
  connection: { kind: "local", folder: "" },
  root: "/example/DemoSynth",
  ready: true,
  pins: [],
  tray: {
    items: [
      {
        kind: "clip",
        id: "1",
        label: "Export",
        text: "Render stems at 48 kHz.",
        source: threadId,
        enabled: true,
      },
    ],
    collections: [],
  },
};
const review: ProjectBrainResult = {
  action: "review",
  summary: "Playback has a new export requirement. The queue design still needs a decision.",
  proposals: [
    {
      path: "Decisions/Playback.md",
      body: "Offline only.\n\nExport at 48 kHz.",
      revision: "v1",
      reason: "The latest playback discussion confirms the sample rate.",
    },
    {
      path: "Tasks/Export queue.md",
      body: "Agree on the retry policy.",
      revision: null,
      reason: "The retry policy is unresolved.",
    },
  ],
};
it("keeps handoffs and shared references local until a deliberate save or insert", async () => {
  const old = { width: window.innerWidth, height: window.innerHeight };
  const actions: ProjectBrainInput[] = [];
  const inserted: string[] = [];
  const path = "Session Summaries/2026-12-20 3456.md";
  let saved = false;
  let library: BrainLibrary = {
    ...initial,
    sharedNotes: [{ ...initial.notes[0]!, path: "Shared/Workflow.md", body: "Use a fixture." }],
  };
  try {
    await page.viewport(390, 780);
    await using _screen = await render(
      <BrainDialog
        projectName="DemoSynth"
        project={project}
        threadId={threadId}
        initial="notes"
        handoff={{
          path,
          request: "Check the release",
          outcome: "Build passed",
          followUp: "Test on device",
          preference: false,
        }}
        hideHandoff={() => {
          saved = true;
        }}
        write
        model={null}
        update={() => undefined}
        close={() => undefined}
        insert={(text) => {
          inserted.push(text);
          return true;
        }}
        request={async (input) => {
          if (input.action !== "load") actions.push(input);
          if (input.action === "save") {
            library = {
              ...library,
              notes: [
                ...library.notes,
                { ...initial.notes[0]!, body: input.body, path: input.path },
              ],
            };
          }
          return { action: "library", library };
        }}
      />,
    );
    await button("Review handoff").click();
    const draft = box("Markdown").element() as HTMLTextAreaElement;
    expect(draft.value).toContain("Check the release");
    expect(draft.value).toContain("Test on device");
    expect(draft.value).toContain("t3-thread://");
    expect(draft.value).not.toContain("Use a fixture");
    expect(actions).toHaveLength(0);
    await box("Markdown").fill("Reviewed outcome.");
    await button("Save note").click();
    await expect.element(button("New note")).toBeVisible();
    expect(saved).toBe(true);
    expect(actions).toMatchObject([
      { action: "save", path, pinned: false, body: "Reviewed outcome." },
    ]);
    await expect.element(button("Review handoff")).not.toBeInTheDocument();
    await page.getByText("Shared with this project", { exact: false }).click();
    await page.getByText("Shared/Workflow.md").click();
    expect(inserted).toHaveLength(0);
    await button("Insert into chat").click();
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toContain("> Use a fixture.");
    expect(actions).toHaveLength(1);
  } finally {
    await page.viewport(old.width, old.height);
  }
});

it("leaves a personal notebook out of librarian review and shares only a checked save", async () => {
  const actions: ProjectBrainInput[] = [];
  const library = { ...initial, shareTargets: ["DemoSynth"] };
  await using _screen = await render(
    <BrainDialog
      projectName="Private"
      project={project}
      threadId={null}
      initial="review"
      write
      model={null}
      update={() => undefined}
      close={() => undefined}
      insert={() => false}
      request={async (input) => {
        if (input.action !== "load") actions.push(input);
        return { action: "library", library };
      }}
    />,
  );
  await expect.element(checkbox("Include project notes")).not.toBeChecked();
  await button("Notes").click();
  await button("New note").click();
  await box("Note path").fill("Shared/Tips.md");
  await box("Markdown").fill("Use a fixture.");
  await expect.element(checkbox("Share with linked projects")).not.toBeChecked();
  await checkbox("Share with linked projects").click();
  expect(actions).toHaveLength(0);
  await button("Save note").click();
  await expect.element(button("New note")).toBeVisible();
  expect(actions).toMatchObject([{ action: "save", share: true, pinned: false }]);
});

it("compares, edits, approves, skips and cancels librarian suggestions with a narrow tray", async () => {
  const old = { width: window.innerWidth, height: window.innerHeight };
  const saved: ProjectBrainInput[] = [];
  const requests: ProjectBrainInput[] = [];
  const inserted: string[] = [];
  const pending = Promise.withResolvers<ProjectBrainResult>();
  let cancelled = false;
  let library = initial;
  try {
    await page.viewport(1120, 800);
    await using _screen = await render(
      <BrainDialog
        projectName="DemoSynth"
        project={project}
        threadId={threadId}
        initial="review"
        follow={{ job: null, enqueue: () => undefined, cancel: () => undefined }}
        write
        model={{ instanceId: ProviderInstanceId.make("codex"), model: "gpt-6.3-astra" }}
        update={() => undefined}
        close={() => undefined}
        insert={(text) => {
          inserted.push(text);
          return true;
        }}
        request={async (input, signal) => {
          if (input.action === "review") {
            requests.push(input);
            if (requests.length === 1) return review;
            signal.addEventListener("abort", () => {
              cancelled = true;
            });
            return pending.promise;
          }
          if (input.action === "save") {
            saved.push(input);
            library = {
              ...library,
              version: "b",
              notes: [{ ...initial.notes[0]!, body: input.body, revision: "v2" }],
            };
          }
          if (input.action === "tray") library = { ...library, tray: input.tray };
          return { action: "library", library };
        }}
      />,
    );
    await checkbox("Include enabled tray items").click();
    await box("Focus (optional)").fill("Keep the playback requirements current.");
    await button("Start review").click();
    await expect.element(button("Review Decisions/Playback.md")).toBeVisible();
    expect(saved).toHaveLength(0);
    expect(requests[0]).toMatchObject({
      useChat: true,
      useTray: true,
      threadId,
      notes: [{ path: "Decisions/Playback.md", revision: "v1" }],
    });
    await button("Review Decisions/Playback.md").click();
    await button("Changes").click();
    await expect.element(page.getByTestId("note-changes")).toBeVisible();
    expect(page.getByTestId("note-changes").element().textContent).toContain("+ Export at 48 kHz.");
    expect(page.getByTestId("note-changes").element().textContent).not.toContain("− Offline only.");
    await button("Show original").click();
    await expect.element(box("Markdown")).toHaveValue("Offline only.");
    await expect.element(button("Approve and save")).toBeDisabled();
    await button("Show suggestion").click();
    expect((box("Markdown").element() as HTMLTextAreaElement).value).toContain("Source chat");
    await box("Markdown").fill("Reviewed offline playback and export.");
    await button("Approve and save").click();
    await button("Review Tasks/Export queue.md").click();
    await button("Skip").click();
    await expect.element(page.getByText("Review complete")).toBeVisible();
    expect(saved).toEqual([
      expect.objectContaining({ body: "Reviewed offline playback and export.", revision: "v1" }),
    ]);
    await button("New review").click();
    await button("Start review").click();
    await button("Cancel review").click();
    expect(cancelled).toBe(true);
    pending.resolve(review);
    await expect.element(button("Start review")).toBeVisible();
    await page.viewport(390, 844);
    await button("Context tray").click();
    await button("New clip").click();
    await box("Clip name").fill("Queue");
    await box("Text").fill("Retry failed exports once.");
    await button("Add to context").click();
    await expect.element(button("Insert into chat")).toBeEnabled();
    await checkbox("Export").click();
    await button("Insert into chat").click();
    expect(inserted[0]).toContain("Retry failed exports once.");
    expect(inserted[0]).not.toContain("48 kHz");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  } finally {
    await page.viewport(old.width, old.height);
  }
});

it("reviews exactly one new reply with the chosen sources and cancels across chats", async () => {
  const calls: ProjectBrainInput[] = [];
  const later = Promise.withResolvers<ProjectBrainResult>();
  let cancelled = false;
  async function request(
    input: ProjectBrainInput,
    signal: AbortSignal,
  ): Promise<ProjectBrainResult> {
    if (input.action === "load") return { action: "library", library: initial };
    calls.push(input);
    if (calls.length === 1) return review;
    signal.addEventListener("abort", () => {
      cancelled = true;
    });
    return later.promise;
  }

  function TestChat({ route, reply }: { route: string; reply: string | null }) {
    const follow = useReplyReview(route, reply, request);
    return (
      <BrainDialog
        projectName="DemoSynth"
        project={project}
        threadId={threadId}
        initial="review"
        write
        model={{ instanceId: ProviderInstanceId.make("codex"), model: "gpt-6.3-astra" }}
        update={() => undefined}
        close={() => undefined}
        insert={() => true}
        request={request}
        follow={follow}
      />
    );
  }

  await using chat = await render(<TestChat route="one" reply="before" />);
  await checkbox("Include enabled tray items").click();
  await checkbox("Include project notes").click();
  await box("Focus (optional)").fill("Update only playback.");
  await button("After next reply").click();
  await chat.rerender(<TestChat route="one" reply={null} />);
  await chat.rerender(<TestChat route="one" reply="before" />);
  await expect.element(button("Cancel review")).toBeVisible();
  expect(calls).toHaveLength(0);
  await chat.rerender(<TestChat route="one" reply="first" />);
  await expect.element(button("View review")).toBeVisible();
  await chat.rerender(<TestChat route="one" reply="second" />);
  expect(calls).toEqual([
    expect.objectContaining({
      action: "review",
      projectId: project.projectId,
      threadId,
      useChat: true,
      useTray: true,
      version: "a",
      guidance: "Update only playback.",
      notes: [],
    }),
  ]);
  await button("View review").click();
  await expect.element(button("Review Decisions/Playback.md")).toBeVisible();
  await button("New review").click();
  await button("Discard").click();
  await button("After next reply").click();
  await button("Cancel review").click();
  await chat.rerender(<TestChat route="one" reply="third" />);
  expect(calls).toHaveLength(1);
  await button("After next reply").click();
  await chat.rerender(<TestChat route="one" reply="fourth" />);
  await expect.element(page.getByText("Reviewing…")).toBeVisible();
  await chat.rerender(<TestChat route="two" reply="fifth" />);
  expect(cancelled).toBe(true);
  later.resolve(review);
  await expect.element(button("Start review")).toBeVisible();
  expect(calls).toHaveLength(2);
});

it("requires a fresh opt-in to copy if a synced folder or notebook changes", async () => {
  const old = { width: window.innerWidth, height: window.innerHeight };
  const changes: ProjectBrainInput[] = [];
  try {
    await page.viewport(1120, 800);
    await using _screen = await render(
      <BrainDialog
        initial="storage"
        project={project}
        projectName="DemoSynth"
        threadId={threadId}
        write
        model={null}
        update={() => undefined}
        close={() => undefined}
        insert={() => true}
        request={async (input) => {
          if (input.action === "connect") {
            changes.push(input);
            return {
              action: "library",
              library: { ...initial, connection: input.connection, root: input.connection.folder },
            };
          }
          return { action: "library", library: initial };
        }}
      />,
    );
    await button("Google Drive").click();
    await expect.element(button("Connect folder")).toBeDisabled();
    const copy = page.getByRole("checkbox", { name: /^Copy active notes to this location/ });
    const existing = page.getByRole("checkbox", { name: /^Open an existing T3 notebook/ });
    await box("Folder path").fill("G:\\My Drive\\Music");
    await expect.element(copy).not.toBeChecked();
    await copy.click();
    await expect.element(copy).toBeChecked();
    await box("Folder path").fill("G:\\My Drive\\DemoSynth");
    await expect.element(copy).not.toBeChecked();
    await copy.click();
    await existing.click();
    await expect.element(copy).not.toBeChecked();
    await button("OneDrive").click();
    await expect.element(existing).not.toBeChecked();
    await box("Folder path").fill("C:\\OneDrive\\DemoSynth");
    await existing.click();
    expect(changes).toHaveLength(0);
    await button("Connect folder").click();
    await expect.element(page.getByText("Folder connected")).toBeVisible();
    expect(changes).toEqual([
      {
        action: "connect",
        projectId: project.projectId,
        version: initial.version,
        copy: false,
        connection: { kind: "onedrive", folder: "C:\\OneDrive\\DemoSynth", existing: true },
      },
    ]);
  } finally {
    await page.viewport(old.width, old.height);
  }
});

it("browses and searches imported history, combines pages and saves a source-linked clip without running a model", async () => {
  const old = { width: window.innerWidth, height: window.innerHeight };
  const source = ThreadId.make("import:codex:example");
  const requests: ProjectBrainInput[] = [];
  let library: BrainLibrary = { ...initial, tray: { ...initial.tray, items: [] } };
  try {
    await page.viewport(390, 760);
    await using _screen = await render(
      <BrainDialog
        initial="notes"
        project={project}
        projectName="DemoSynth"
        threadId={source}
        write
        model={null}
        update={() => undefined}
        close={() => undefined}
        insert={() => true}
        request={async (input) => {
          requests.push(input);
          if (input.action === "history") {
            return {
              action: "history",
              title: "Release criteria",
              page: input.page,
              pages: 2,
              total: 30,
              matches: 9,
              missingBase: false,
              messages: [
                {
                  index: input.page ? 19 : 7,
                  part: 1,
                  parts: 1,
                  text: input.page ? "Export in mono." : "Export at 48 kHz.",
                  role: "assistant",
                  createdAt: "2026-12-01T01:00:00Z",
                },
              ],
            };
          }
          if (input.action === "tray") library = { ...library, tray: input.tray };
          return { action: "library", library };
        }}
      />,
    );
    await button("History").click();
    await box("Search original chat").fill("Export");
    await button("Replies").click();
    await button("Search").click();
    await checkbox("Assistant #7").click();
    await button("Next page").click();
    await checkbox("Assistant #19").click();
    await button("Add to tray").click();
    await expect.element(page.getByText("Release criteria")).toBeVisible();
    expect(requests.map((request) => request.action)).toEqual([
      "load",
      "history",
      "history",
      "tray",
    ]);
    expect(requests[2]).toEqual({
      action: "history",
      query: "Export",
      role: "assistant",
      page: 1,
      threadId: source,
      projectId: project.projectId,
    });
    expect(library.tray.items[0]).toMatchObject({
      kind: "clip",
      source,
      enabled: true,
      text: expect.stringMatching(/Export at 48 kHz\.[\s\S]+Export in mono\./),
    });
  } finally {
    await page.viewport(old.width, old.height);
  }
});
