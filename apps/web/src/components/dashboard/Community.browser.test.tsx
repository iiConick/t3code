import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import "~/index.css";
import {
  getLocalStorageItem,
  removeLocalStorageItem,
  setLocalStorageItem,
} from "../../hooks/useLocalStorage";
import { DashboardSession } from "./Dashboard";
import { useLocalDashboard } from "./dashboardState";
import { DashboardState, activeBoard, initialDashboard, profileKey } from "./dashboard.logic";
import {
  communityBody,
  GALLERY_API,
  PUBLIC_API,
  listingId,
  GALLERY_WEB,
  issueListing,
  pinnedLink,
} from "./community.logic";
import { creatorKey, localCreatorId } from "./publicGallery";
import type { CommunityListing } from "@t3tools/contracts";
import { exportLayout, layoutSnapshot } from "./portableLayout";

const sender = profileKey("host-one", "creator");
const receiver = profileKey("unrelated-host", "reader");
const addon = {
  name: "Before release",
  kind: "checklist" as const,
  description: "Review the release.",
  content: "Test a clean install\nCheck <img src=external> stays inert",
};
const btn = (name: string) => page.getByRole("button", { name, exact: true });
const dialog = () => page.getByRole("dialog");
const action = (name: string) => dialog().getByRole("button", { name, exact: true });
const search = () => page.getByRole("searchbox", { name: "Search community" });
const draft = () => page.getByRole("link", { name: "Open GitHub draft" });
function App({
  profile,
  community = true,
  board = false,
}: {
  profile: string;
  community?: boolean;
  board?: boolean;
}) {
  const personal = useLocalDashboard(profile);
  return (
    <DashboardSession
      key={profile + personal.board.id}
      personal={personal}
      targets={{ projects: [], project: undefined, env: null }}
      gallery={!community && !board}
      community={community && !board}
    />
  );
}
function read(profile = receiver) {
  return getLocalStorageItem(profile, DashboardState) ?? initialDashboard;
}
function listing(body = communityBody(addon)) {
  return {
    repository_url: GALLERY_API,
    number: 17,
    state: "open",
    created_at: "2026-03-20T19:42:12Z",
    user: { login: "writer", type: "User", id: 12 },
    body,
    labels: [],
  };
}
function fixture() {
  const calls: string[] = [];
  const original = globalThis.fetch.bind(globalThis);
  const state = {
    item: listing(),
    calls,
    unavailable: false,
    hold: undefined as Promise<Response> | undefined,
    signal: null as AbortSignal | null,
    publicEntry: null as CommunityListing | null,
    catalog: [] as CommunityListing[],
    requests: [] as string[],
    writes: [] as string[],
    readers: [] as (string | null)[],
  };
  const mock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, options) => {
    const href = String(input);
    if (href.startsWith(PUBLIC_API)) {
      const header = new Headers(options?.headers).get("authorization");
      if (options?.method === "POST") {
        const body = String(options.body);
        state.writes.push(body);
        if (!header || header !== "Bearer " + creatorKey(sender))
          return new Response(null, { status: 403 });
        if (body.includes('"action":"publish"')) {
          const publisherId = localCreatorId(sender)!;
          const source = {
            channel: "gallery" as const,
            number: 77,
            publisherId,
            publisher: "maker-" + (publisherId - 2).toString(16).padStart(12, "0"),
            id: listingId(77, publisherId, addon, "gallery"),
            createdAt: "2026-12-17T12:00:00Z",
          };
          state.publicEntry = { source, addon };
          return Response.json(state.publicEntry);
        }
        if (body.includes('"action":"unlist"')) {
          state.publicEntry = null;
          return Response.json({ ok: true });
        }
        return new Response(null, { status: 400 });
      }
      state.readers.push(header);
      state.requests.push(href);
      const rows = state.publicEntry ? [state.publicEntry, ...state.catalog] : state.catalog;
      if (href.includes("?number=")) {
        const match = rows.find((item) => href === PUBLIC_API + "?number=" + item.source.number);
        return match ? Response.json(match) : new Response(null, { status: 404 });
      }
      const entries = rows.map(({ source, addon: { kind, name, description } }) => ({
        source,
        addon: { kind, name, description },
      }));
      return Response.json({ entries, more: false });
    }
    if (!href.startsWith(GALLERY_API)) return original(input, options);
    calls.push(href);
    if (state.hold && href === GALLERY_API + "/issues/17") {
      state.signal = options?.signal ?? null;
      return state.hold;
    }
    if (state.unavailable) return new Response(null, { status: 429 });
    return Response.json(href.includes("/issues/") ? state.item : [state.item]);
  });
  return {
    state,
    [Symbol.dispose]() {
      mock.mockRestore();
      for (const key of [receiver, sender]) {
        removeLocalStorageItem(key);
        removeLocalStorageItem(key + ":gallery-hidden-creators");
        removeLocalStorageItem(key + ":community-owner:v1");
        removeLocalStorageItem(key + ":hidden-creators");
      }
    },
  };
}

it("takes a consented draft between separate T3 hosts, saves a local copy and keeps it after withdrawal", async () => {
  using server = fixture();
  const { state } = server;
  const id = "checklist-1";
  setLocalStorageItem(
    sender,
    {
      ...initialDashboard,
      library: [{ id, origin: "custom", addon }],
      boards: [
        {
          ...activeBoard(initialDashboard),
          memo: "Private notes",
          project: "Private source",
          cards: [{ id, wide: true }],
          progress: [{ id, done: [0] }],
        },
      ],
    },
    DashboardState,
  );
  await using screen = await render(<App profile={sender} community={false} />);
  await btn(addon.name).click();
  await action("Share").click();
  await dialog()
    .getByRole("button", { name: /Share with the community/ })
    .click();
  await action("Share via GitHub").click();
  await expect.element(action("Open GitHub draft")).toBeDisabled();
  await expect.element(draft()).not.toBeInTheDocument();
  expect(state.calls).toHaveLength(0);
  await page.getByRole("checkbox", { name: "Confirm public sharing" }).click();
  await expect.element(draft()).toBeVisible();
  const url = new URL(draft().element().getAttribute("href")!);
  expect(url.origin + url.pathname).toBe(GALLERY_WEB + "/issues/new");
  const body = url.searchParams.get("body")!;
  expect(body).toBe(communityBody(addon));
  expect(body).not.toMatch(/Private|done|project|checklist-1|host-one/);
  expect(state.calls).toHaveLength(0);
  state.item = listing(body);
  await screen.rerender(<App profile={receiver} />);
  await btn("Show GitHub listings").click();
  await expect.element(btn(addon.name)).toBeVisible();
  await search().fill("a private query");
  await expect.element(btn(addon.name)).not.toBeInTheDocument();
  await search().fill("@writer");
  await btn(addon.name).click();
  await expect.element(dialog().getByText("Check <img src=external> stays inert")).toBeVisible();
  expect(dialog().element().querySelector("img")).toBeNull();
  expect(read().library).toHaveLength(0);
  expect(state.calls.every((call) => !call.includes("writer") && !call.includes("private"))).toBe(
    true,
  );
  await action("Add to dashboard").click();
  await expect.poll(() => read().library.length).toBe(1);
  const installed = read().library[0]!;
  expect(installed.addon).toEqual(addon);
  expect(installed.source).toEqual(issueListing(state.item)?.source);
  expect(activeBoard(read()).progress).toEqual([]);
  expect(activeBoard(read()).memo).toBe("");
  expect(exportLayout(layoutSnapshot(activeBoard(read()), read().library, "Layout"))).not.toMatch(
    /publisher|writer|source|createdAt|publisherId/,
  );
  await screen.rerender(<App profile={receiver} board />);
  await page.getByRole("checkbox", { name: "Test a clean install" }).click();
  state.item = { ...state.item, state: "closed" };
  await screen.rerender(<App profile={receiver} />);
  await btn("Show GitHub listings").click();
  await expect.element(page.getByText("No public add-ons to show yet.")).toBeVisible();
  await screen.rerender(<App profile={receiver} community={false} />);
  await btn(addon.name).click();
  await expect
    .element(page.getByRole("link", { name: "Open on GitHub" }))
    .toHaveAttribute("href", GALLERY_WEB + "/issues/17");
  expect(activeBoard(read()).progress).toEqual([{ id: installed.id, done: [0] }]);
  expect(activeBoard(read(sender)).progress).toEqual([{ id, done: [0] }]);
});

it("rechecks pinned links before installing and preserves the old copy and its checklist progress", async () => {
  using server = fixture();
  const { state } = server;
  const pin = pinnedLink(issueListing(state.item)!.source);
  await using screen = await render(<App profile={receiver} />);
  await btn("Show GitHub listings").click();
  await expect.element(btn(addon.name)).toBeVisible();
  await search().fill("https://other.example/issues/17");
  await expect.element(btn("Open listing")).toBeDisabled();
  await search().fill(pin);
  await btn("Open listing").click();
  await expect.element(action("Add to dashboard")).toBeVisible();
  const original = state.item;
  const revised = listing(communityBody({ ...addon, content: "Revised step" }));
  state.item = revised;
  await action("Add to dashboard").click();
  await expect
    .element(dialog().getByRole("alert"))
    .toHaveTextContent("This listing changed. Review its latest version before adding it.");
  expect(read().library).toHaveLength(0);
  await action("Close").first().click();
  await btn("Open listing").click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("This listing changed. Review its latest version before adding it.");
  state.item = original;
  await search().fill("#17");
  await btn("Open listing").click();
  await action("Add to dashboard").click();
  await expect.poll(() => read().library.length).toBe(1);
  await screen.rerender(<App profile={receiver} board />);
  await page.getByRole("checkbox", { name: "Test a clean install" }).click();
  const old = read();
  state.item = revised;
  await screen.rerender(<App profile={receiver} />);
  await btn("Show GitHub listings").click();
  await btn(addon.name).click();
  await expect.element(dialog().getByText("Revised step")).toBeVisible();
  await action("Add as a new copy").click();
  await expect.poll(() => read().library.length).toBe(2);
  expect(read().library[1]).toEqual(old.library[0]);
  expect(activeBoard(read()).progress).toEqual(activeBoard(old).progress);
  await btn(addon.name).click();
  await expect.element(action("View on dashboard")).toBeVisible();
});

it("recovers from a public rate limit and keeps reversible creator filters local to one profile", async () => {
  using server = fixture();
  server.state.unavailable = true;
  await using screen = await render(<App profile={receiver} />);
  await btn("Show GitHub listings").click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("GitHub’s public request limit was reached. Try again later.");
  server.state.unavailable = false;
  await btn("Refresh").click();
  await btn("Skills").click();
  await expect.element(btn(addon.name)).not.toBeInTheDocument();
  await btn("Checklists").click();
  await btn(addon.name).click();
  await action("Hide creator").click();
  await expect.element(btn(addon.name)).not.toBeInTheDocument();
  await screen.rerender(<App profile={sender} />);
  await btn("Show GitHub listings").click();
  await expect.element(btn(addon.name)).toBeVisible();
  await screen.rerender(<App profile={receiver} />);
  await btn("Show GitHub listings").click();
  await btn("Hidden").click();
  await btn(addon.name).click();
  await expect.element(action("Add to dashboard")).not.toBeInTheDocument();
  await action("Show creator").click();
  await expect.element(btn("Hidden")).not.toBeInTheDocument();
  await expect.element(btn(addon.name)).toBeVisible();
  expect(read().library).toEqual([]);
});

it("supports authoring and long drafts, handles clipboard denial and blocks likely secrets", async () => {
  using server = fixture();
  await using _screen = await render(<App profile={sender} />);
  await btn("Show GitHub listings").click();
  const form = async (name: string, content: string) => {
    await btn("Share add-on").click();
    await action("New add-on").click();
    await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
    await page.getByRole("textbox", { name: "Description", exact: true }).fill("Demonstration.");
    await page.getByRole("textbox", { name: "Instructions", exact: true }).fill(content);
    await action("Save and review").click();
    await action("Share via GitHub").click();
  };
  await form("Long example", "Check this.\n".repeat(300));
  await page.getByRole("checkbox", { name: "Confirm public sharing" }).click();
  await expect.element(action("Open GitHub draft")).toBeDisabled();
  using copy = vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("Denied"));
  await action("Copy listing").click();
  await expect
    .element(page.getByRole("textbox", { name: "Copy listing" }))
    .toHaveValue(communityBody(read(sender).library[0]!.addon));
  await expect.element(draft()).toBeVisible();
  expect(new URL(draft().element().getAttribute("href")!).searchParams.has("body")).toBe(false);
  await page.getByRole("checkbox", { name: "Confirm public sharing" }).click();
  await expect.element(draft()).not.toBeInTheDocument();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close", exact: true })
    .first()
    .click();
  await form("My example", "Use ghp_" + "a".repeat(20));
  await expect
    .element(dialog().getByRole("alert"))
    .toHaveTextContent("This may include a credential. Remove it before sharing.");
  await expect.element(draft()).not.toBeInTheDocument();
  await expect.element(action("Open GitHub draft")).toBeDisabled();
  expect(server.state.calls.every((url) => url.includes("?state=open"))).toBe(true);
  expect(copy).toHaveBeenCalledTimes(1);
  expect(read(sender).library).toHaveLength(2);
});

it("cancels a recheck when the user closes the preview", async () => {
  using server = fixture();
  await using _screen = await render(<App profile={receiver} />);
  await btn("Show GitHub listings").click();
  await btn(addon.name).click();
  const pending = Promise.withResolvers<Response>();
  server.state.hold = pending.promise;
  await action("Add to dashboard").click();
  await action("Cancel").click();
  expect(server.state.signal?.aborted).toBe(true);
  pending.resolve(Response.json(server.state.item));
  await expect.element(dialog()).not.toBeInTheDocument();
  expect(read().library).toEqual([]);
});

it("publishes directly after explicit consent, then lets a different host install a pinned copy without receiving the owner key", async () => {
  using server = fixture();
  const { state } = server;
  const id = "private-id";
  setLocalStorageItem(
    sender,
    {
      ...initialDashboard,
      library: [{ id, origin: "custom", addon }],
      boards: [
        {
          ...activeBoard(initialDashboard),
          memo: "Private memo",
          project: "Private folder",
          cards: [{ id, wide: true }],
          progress: [{ id, done: [1] }],
        },
      ],
    },
    DashboardState,
  );
  await using screen = await render(<App profile={sender} />);
  await btn("Share add-on").click();
  await action(addon.name).click();
  await expect.element(action("Publish to gallery")).toBeDisabled();
  expect(creatorKey(sender)).toBeNull();
  await page.getByRole("checkbox", { name: "Confirm public sharing" }).click();
  expect(state.writes).toEqual([]);
  await action("Publish to gallery").click();
  await expect
    .element(page.getByRole("heading", { name: "Published to the gallery" }))
    .toBeVisible();
  expect(state.writes).toEqual([
    JSON.stringify({
      action: "publish",
      confirm: true,
      addon: {
        kind: addon.kind,
        name: addon.name,
        description: addon.description,
        content: addon.content,
      },
    }),
  ]);
  expect(creatorKey(sender)).toHaveLength(64);
  const link = pinnedLink(state.publicEntry!.source);
  await expect.element(page.getByRole("textbox", { name: "Copy link" })).toHaveValue(link);
  expect(link).not.toContain(creatorKey(sender)!);
  await action("Done").click();
  await btn("Mine").click();
  await expect.element(btn(addon.name)).toBeVisible();
  await screen.rerender(<App profile={receiver} />);
  await search().fill(link);
  await btn("Open listing").click();
  await expect.element(action("Report this listing")).toBeVisible();
  await expect.element(action("Unlist my add-on")).not.toBeInTheDocument();
  await action("Add to dashboard").click();
  await expect.poll(() => read().library[0]?.source).toEqual(state.publicEntry!.source);
  expect(read().library[0]?.addon).toEqual(addon);
  expect(creatorKey(receiver)).toBeNull();
  expect(JSON.stringify(read())).not.toContain(creatorKey(sender)!);
  expect(activeBoard(read()).progress).toEqual([]);
  expect(activeBoard(read()).memo).toBe("");
  await screen.rerender(<App profile={sender} />);
  await btn("Mine").click();
  await btn(addon.name).click();
  await action("Unlist my add-on").click();
  expect(state.writes).toHaveLength(1);
  await action("Confirm unlisting").click();
  await expect.poll(() => state.writes.length).toBe(2);
  await expect.element(btn(addon.name)).not.toBeInTheDocument();
  expect(state.publicEntry).toBeNull();
  expect(read().library[0]?.addon).toEqual(addon);
  expect(state.readers.length).toBeGreaterThan(1);
  expect(state.readers.every((v) => v === null)).toBe(true);
});

it("lets a creator redact the public copy without overwriting their private text, and resets consent after each edit", async () => {
  using server = fixture();
  const original = { ...addon, content: "Read /home/alex/private/release.md" };
  setLocalStorageItem(
    sender,
    { ...initialDashboard, library: [{ id: "drafted", origin: "custom", addon: original }] },
    DashboardState,
  );
  await using _screen = await render(<App profile={sender} />);
  await btn("Share add-on").click();
  await action(addon.name).click();
  await expect.element(action("Publish to gallery")).toBeDisabled();
  const edit = async (content: string) => {
    await action("Edit public copy").click();
    await dialog().getByRole("textbox", { name: "Steps", exact: true }).fill(content);
    await action("Review public listing").click();
  };
  await edit("Read the release notes");
  await page.getByRole("checkbox", { name: "Confirm public sharing" }).click();
  await expect.element(action("Publish to gallery")).toBeEnabled();
  await edit(addon.content);
  await expect.element(action("Publish to gallery")).toBeDisabled();
  await expect
    .element(page.getByRole("checkbox", { name: "Confirm public sharing" }))
    .not.toBeChecked();
  await action("Share via GitHub").click();
  await action("Back").click();
  await expect.element(action("Publish to gallery")).toBeDisabled();
  expect(server.state.writes).toEqual([]);
  await page.getByRole("checkbox", { name: "Confirm public sharing" }).click();
  await action("Publish to gallery").click();
  await expect
    .element(page.getByRole("heading", { name: "Published to the gallery" }))
    .toBeVisible();
  expect(server.state.writes).toHaveLength(1);
  expect(server.state.writes[0]).not.toContain("private/release");
  expect(server.state.writes[0]).toContain("Test a clean install");
  expect(read(sender).library).toEqual([{ id: "drafted", origin: "custom", addon: original }]);
});

it("searches beyond the first page locally and checks a selected version before preview", async () => {
  using server = fixture();
  server.state.catalog = Array.from({ length: 26 }, (_, i) => {
    const n = i + 1;
    const entry = { ...addon, name: "Community task " + n };
    const source = {
      channel: "gallery" as const,
      number: n,
      publisherId: 1,
      publisher: "gallery",
      id: listingId(n, 1, entry, "gallery"),
      createdAt: "2026-12-17T12:00:00Z",
    };
    return { source, addon: entry };
  });
  await using _screen = await render(<App profile={receiver} />);
  await expect.element(btn("Community task 1")).toBeVisible();
  await expect.element(btn("Community task 26")).not.toBeInTheDocument();
  await search().fill("task 26");
  await expect.element(btn("Community task 26")).toBeVisible();
  expect(server.state.requests).toEqual([PUBLIC_API + "?index=1"]);
  await btn("Community task 26").click();
  await expect.element(action("Add to dashboard")).toBeVisible();
  expect(server.state.requests).toEqual([PUBLIC_API + "?index=1", PUBLIC_API + "?number=26"]);
  await action("Close").first().click();
  await search().fill("task 25");
  const row = server.state.catalog[24]!;
  const changed = { ...row.addon, content: "Updated after search" };
  server.state.catalog[24] = {
    addon: changed,
    source: { ...row.source, id: listingId(25, 1, changed, "gallery") },
  };
  await btn("Community task 25").click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("This listing changed. Review its latest version before adding it.");
  await expect.element(dialog()).not.toBeInTheDocument();
  expect(read().library).toEqual([]);
  expect(server.state.writes).toEqual([]);
});

it("keeps translated browse, review and publish actions on screen at phone width", async () => {
  using server = fixture();
  setLocalStorageItem(
    sender,
    {
      ...initialDashboard,
      library: [{ id: "local", origin: "custom", addon }],
    },
    DashboardState,
  );
  const prior = { width: window.innerWidth, height: window.innerHeight };
  const overflow = (scope: Element) =>
    Array.from(scope.querySelectorAll("button, a, input"))
      .filter((el) => {
        const bounds = el.getBoundingClientRect();
        return bounds.width > 0 && (bounds.left < -1 || bounds.right > window.innerWidth + 1);
      })
      .map((el) => el.getAttribute("aria-label") ?? el.textContent);
  try {
    await page.viewport(350, 750);
    await using screen = await render(<App profile={sender} />, { locale: "de" });
    await expect.element(btn("GitHub-Einträge anzeigen")).toBeVisible();
    expect(overflow(screen.container)).toEqual([]);
    await btn("GitHub-Einträge anzeigen").click();
    await btn(addon.name).click();
    await expect.element(action("Zum Dashboard hinzufügen")).toBeVisible();
    expect(overflow(dialog().element())).toEqual([]);
    await action("Schließen").first().click();
    await btn("Zurück zur Galerie").click();
    await btn("Add-on teilen").click();
    await action(addon.name).click();
    await expect.element(action("In Galerie veröffentlichen")).toBeDisabled();
    expect(overflow(dialog().element())).toEqual([]);
    expect(server.state.writes).toEqual([]);
  } finally {
    await page.viewport(prior.width, prior.height);
  }
});
