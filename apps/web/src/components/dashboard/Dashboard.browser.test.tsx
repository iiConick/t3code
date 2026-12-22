import demoBoard from "../../../../../docs/user/examples/ai-engineering.t3dashboard.json?raw";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import "~/index.css";
import {
  getLocalStorageItem,
  removeLocalStorageItem,
  setLocalStorageItem,
} from "../../hooks/useLocalStorage";
import { toastManager } from "../ui/toast";
import { DashboardSession } from "./Dashboard";
import { useLocalDashboard } from "./dashboardState";
import {
  DashboardState,
  activeBoard,
  initialDashboard,
  profileKey,
  exportAddon,
} from "./dashboard.logic";

const alice = profileKey("test-gallery", "alice");
const bob = profileKey("test-gallery", "bob");
const button = (name: string) => page.getByRole("button", { name, exact: true });
const field = (name: string) => page.getByRole("textbox", { name, exact: true });
function App({ profile, gallery = true }: { profile: string; gallery?: boolean }) {
  const personal = useLocalDashboard(profile);
  return (
    <DashboardSession
      key={profile + personal.board.id}
      personal={personal}
      targets={{ projects: [], project: undefined, env: null }}
      gallery={gallery}
    />
  );
}
function read(profile = alice) {
  return getLocalStorageItem(profile, DashboardState) ?? initialDashboard;
}
function chooseFile(container: HTMLElement, body: string) {
  const node = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  const files = new DataTransfer();
  files.items.add(new File([body], "workflow.t3addon.json", { type: "application/json" }));
  node.files = files.files;
  node.dispatchEvent(new Event("change", { bubbles: true }));
}
function profiles() {
  return {
    [Symbol.dispose]() {
      for (const key of [alice, bob]) {
        removeLocalStorageItem(key);
        removeLocalStorageItem(
          "aimax:brief-settings:" + key + ":" + activeBoard(initialDashboard).id,
        );
      }
    },
  };
}

it("filters topics locally and switches the briefing without losing the draft", async () => {
  using _profiles = profiles();
  using requests = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}"));
  await using screen = await render(<App profile={alice} gallery={false} />);
  const draft = field("New message");
  const topic = button("Briefing topic");
  await draft.fill("Compare my two designs");
  await topic.click();
  const search = page.getByPlaceholder("Search");
  await search.fill("private-project-name");
  await expect.element(page.getByText("No results found.")).toBeVisible();
  await search.fill("blen");
  await page.getByRole("menuitem", { name: "Blender" }).click();
  await expect.element(topic).toHaveTextContent("Blender");
  await expect.element(draft).toHaveValue("Compare my two designs");
  await screen.rerender(<App profile={bob} gallery={false} />);
  await expect.element(topic).toHaveTextContent("coding agents");
  await screen.rerender(<App profile={alice} gallery={false} />);
  await expect.element(topic).toHaveTextContent("Blender");
  expect(requests.mock.calls.some(([url]) => String(url).includes("private-project-name"))).toBe(
    false,
  );
  await topic.click();
  await page.getByRole("menuitem", { name: /Automatic/ }).click();
  await expect.element(topic).toHaveTextContent("coding agents");
});

it("downloads an add-on without personal state, previews inert text and installs only after review", async () => {
  using _profiles = profiles();
  const addon = {
    name: "Release QA",
    kind: "checklist" as const,
    description: "Research and review",
    content: "<img src=x onerror=alert(1)>\nCheck export",
  };
  const id = "release";
  setLocalStorageItem(
    alice,
    {
      ...initialDashboard,
      boards: [
        {
          ...activeBoard(initialDashboard),
          memo: "Private memo",
          project: "Private project",
          cards: [{ id, wide: true }],
          progress: [{ id, done: [0] }],
        },
      ],
      library: [{ id, origin: "custom", addon }],
    },
    DashboardState,
  );
  const blobs: Blob[] = [];
  const url = URL.createObjectURL.bind(URL);
  using _url = vi.spyOn(URL, "createObjectURL").mockImplementation((source) => {
    if (source instanceof Blob) blobs.push(source);
    return url(source);
  });
  using _link = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  await using screen = await render(<App profile={alice} />);
  await button("Release QA").click();
  await button("Share").click();
  await button("Download file").click();
  const raw = await blobs.at(-1)!.text();
  expect(raw).toEqual(exportAddon(addon));
  expect(raw).not.toContain("Private");
  expect(raw).not.toContain("done");
  await screen.rerender(<App profile={bob} />);
  await expect.element(button("New add-on")).toBeVisible();
  expect(read(bob).library).toHaveLength(0);
  chooseFile(screen.container, raw);
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await expect
    .element(page.getByText("<img src=x onerror=alert(1)>", { exact: false }))
    .toBeVisible();
  expect(document.querySelector('[role="dialog"] img')).toBeNull();
  expect(read(bob).library).toHaveLength(0);
  await button("Add to dashboard").click();
  expect(read(bob).library.map((i) => i.addon)).toEqual([addon]);
  expect(activeBoard(read(bob)).progress).toEqual([]);
  expect(activeBoard(read(bob)).memo).toBe("");
  await screen.rerender(<App profile={bob} gallery={false} />);
  await page.getByRole("checkbox", { name: "Check export" }).click();
  expect(activeBoard(read(bob)).progress[0]?.done).toEqual([1]);
  expect(activeBoard(read(alice)).progress[0]?.done).toEqual([0]);
});

it("rejects unsupported files, filters the gallery, and respects a full browser store", async () => {
  using _profiles = profiles();
  using notify = vi.spyOn(toastManager, "add");
  await using screen = await render(<App profile={alice} />);
  chooseFile(screen.container, '{"format":"t3-addon","version":100}');
  await expect
    .poll(() =>
      notify.mock.calls.some(([t]) => t.title === "This file isn’t a valid T3 add-on or layout."),
    )
    .toBe(true);
  expect(read().library).toEqual([]);
  await page.getByRole("searchbox", { name: "Search add-ons" }).fill("digest");
  await expect.element(button("Paper digest")).toBeVisible();
  await expect.element(button("Review a change")).not.toBeInTheDocument();
  await button("Paper digest").click();
  const old = Storage.prototype.setItem;
  using log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  using blocked = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
    this: Storage,
    key,
    value,
  ) {
    if (key === alice) throw new DOMException("Test quota", "QuotaExceededError");
    old.call(this, key, value);
  });
  await button("Add to dashboard").click();
  expect(activeBoard(read()).cards.some((c) => c.id === "starter:paper")).toBe(false);
  await expect.element(page.getByRole("dialog")).toBeVisible();
  expect(log).toHaveBeenCalled();
  blocked.mockRestore();
  log.mockRestore();
  await button("Add to dashboard").click();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  expect(activeBoard(read()).cards.some((c) => c.id === "starter:paper")).toBe(true);
});

it("keeps edits local and cancels a discard without losing work", async () => {
  using _profiles = profiles();
  await using screen = await render(<App profile={alice} />);
  await button("Experiment audit").click();
  await button("Customize a copy").click();
  await field("Name").fill("Thesis audit");
  await field("Instructions").fill("Check for leakage in the April split.");
  await button("Cancel").click();
  await button("Keep editing").click();
  await expect.element(field("Name")).toHaveValue("Thesis audit");
  await button("Save and add").click();
  await expect.element(button("Thesis audit")).toBeVisible();
  await expect.element(button("Experiment audit")).toBeVisible();
  await button("Thesis audit").click();
  await button("Edit add-on").click();
  await field("Description").fill("Review splits");
  await button("Save").click();
  expect(read().library[0]?.addon.description).toBe("Review splits");
  expect(read().library[0]?.origin).toBe("custom");
  await screen.rerender(<App profile={bob} />);
  await expect.element(button("Thesis audit")).not.toBeInTheDocument();
});

it("transfers only selected cards into a fresh dashboard and preserves the destination's previous layout", async () => {
  using _profiles = profiles();
  const blobs: Blob[] = [];
  const url = URL.createObjectURL.bind(URL);
  using _url = vi.spyOn(URL, "createObjectURL").mockImplementation((source) => {
    if (source instanceof Blob) blobs.push(source);
    return url(source);
  });
  using _link = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  await using screen = await render(<App profile={alice} gallery={false} />);
  await field("Scratchpad").fill("Leave this private.");
  await page.getByRole("checkbox", { name: "Verify the main user journey" }).click();
  await button("Dashboard options").click();
  await page.getByRole("menuitem", { name: "Manage dashboards" }).click();
  await button("Export layout").click();
  await field("Dashboard name").fill("Team starter");
  await page.getByRole("dialog").getByRole("checkbox", { name: "Launch checklist" }).click();
  await button("Download file").click();
  const raw = await blobs.at(-1)!.text();
  expect(raw).not.toContain("Leave this private.");
  expect(raw).not.toContain("Launch checklist");
  await screen.rerender(<App profile={bob} />);
  chooseFile(screen.container, raw);
  await expect.element(field("Dashboard name")).toHaveValue("Team starter");
  await page.getByRole("dialog").getByRole("checkbox", { name: "Scratchpad" }).click();
  expect(read(bob).boards).toHaveLength(1);
  await button("Create dashboard").click();
  expect(read(bob).boards[0]).toEqual(activeBoard(initialDashboard));
  expect(activeBoard(read(bob)).cards.map((c) => c.id)).toEqual([
    "recent",
    "tools",
    "starter:review",
  ]);
  expect(activeBoard(read(bob)).memo).toBe("");
  expect(activeBoard(read(alice)).memo).toBe("Leave this private.");
});

it("lets a recipient pick just one skill from a shared layout without replacing the active board", async () => {
  using _profiles = profiles();
  const board = {
    ...activeBoard(initialDashboard),
    name: "AI engineering",
    memo: "Keep me",
    project: "unchanged",
    progress: [{ id: "starter:launch", done: [1] }],
  };
  setLocalStorageItem(alice, { ...initialDashboard, boards: [board] }, DashboardState);
  await using screen = await render(<App profile={alice} />);
  const dialog = page.getByRole("dialog");
  const row = (name: string) => dialog.getByRole("checkbox", { name, exact: true });
  chooseFile(screen.container, demoBoard);
  await expect.element(button("Create dashboard")).toBeDisabled();
  await button("Current dashboard").click();
  await expect.element(row("Recent chats")).toBeDisabled();
  await button("Select none").click();
  await expect.element(button("Add cards")).toBeDisabled();
  await row("Workflow review").click();
  await expect.element(button("Add cards")).toBeEnabled();
  await button("Add cards").click();
  await expect.element(dialog).not.toBeInTheDocument();
  const after = read();
  expect(after.library.map((i) => i.addon.name)).toEqual(["Workflow review"]);
  expect(after.boards).toEqual([
    { ...board, cards: [...board.cards, { id: after.library[0]?.id, wide: false }] },
  ]);
  chooseFile(screen.container, demoBoard);
  await button("Current dashboard").click();
  await expect.element(row("Workflow review")).toBeDisabled();
  await expect.element(row("Scratchpad")).toBeDisabled();
  await button("Cancel").click();
  expect(read()).toEqual(after);
});

it("keeps translated actions on screen in a narrow gallery, preview and share sheet", async () => {
  using _profiles = profiles();
  const prior = { width: window.innerWidth, height: window.innerHeight };
  try {
    await page.viewport(350, 750);
    await using screen = await render(<App profile={alice} />, { locale: "de" });
    await expect.element(button("Neues Add-on")).toBeVisible();
    const overflow = (scope: Element) =>
      Array.from(scope.querySelectorAll("button"))
        .filter((el) => {
          const bounds = el.getBoundingClientRect();
          return bounds.width > 0 && (bounds.left < -1 || bounds.right > window.innerWidth + 1);
        })
        .map((el) => el.innerText);
    expect(overflow(screen.container)).toEqual([]);
    await button("Review a change").click();
    await expect.element(button("Kopie anpassen")).toBeVisible();
    expect(overflow(page.getByRole("dialog").element())).toEqual([]);
    await button("Teilen").click();
    await expect.element(button("Datei herunterladen")).toBeVisible();
    expect(overflow(page.getByRole("dialog").element())).toEqual([]);
    await expect.element(button("Auf diesem Server veröffentlichen")).toBeDisabled();
  } finally {
    await page.viewport(prior.width, prior.height);
  }
});
