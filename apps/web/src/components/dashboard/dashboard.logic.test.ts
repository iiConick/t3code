import { it, expect, vi } from "vite-plus/test";
import demoBoard from "../../../../../docs/user/examples/ai-engineering.t3dashboard.json?raw";
import demoSkill from "../../../../../docs/user/examples/workflow-review.t3addon.json?raw";
import { type DashboardAddon, ADDON_PACK_LIMIT } from "@t3tools/contracts";
import {
  BoardTheme,
  WidgetId,
  presetCards,
  activeBoard,
  attach,
  detach,
  exportAddon,
  forget,
  importAddon,
  initialDashboard,
  install,
  moveCard,
  newBoard,
  profileKey,
  replaceLocal,
  toggleStep,
  validAddon,
} from "./dashboard.logic";
import { starters } from "./catalog";
import {
  distinctReports,
  fetchPublicFeed,
  rankedThemes,
  reportsSinceCheck,
  publicTopic,
  nextCheck,
  matchRelease,
} from "./publicBrief.logic";
import {
  parseWidget,
  publicIntent,
  requestedSchedule,
  widgetInterests,
  widgetRequest,
  widgetPrompt,
  widgetSource,
} from "./widgetMaker.logic";
import {
  exportLayout,
  installLayout,
  layoutSnapshot,
  readGalleryFile,
  LAYOUT_FILE_LIMIT,
} from "./portableLayout";
const note: DashboardAddon = {
  kind: "skill",
  name: "Music review",
  description: "Check the export",
  content: "Review at 48 kHz.",
};
const checklist: DashboardAddon = { ...note, kind: "checklist", content: "Playback\nExport" };
const bytes = (input: string) => new TextEncoder().encode(input).buffer;
it("suggests public topics without copying private thread text into widget requests", () => {
  const interests = widgetInterests("Internal-429", [
    "Fix Electron crash for client Smith",
    "Electron pricing plan for Smith",
    "Python ingestion",
  ]);
  expect(interests.topic).toBe("Electron");
  expect(interests.deals).toBe(true);
  expect(widgetInterests("AI tools for Blender", [])).toMatchObject({
    topic: "Blender",
    secondary: "coding agents",
  });
  expect(widgetInterests("React-Native", []).topic).toBe("React Native");
  const prompt = widgetPrompt("Check " + interests.topic);
  expect(prompt).not.toMatch(/Smith|Internal-429|ingestion/);
  const task = {
    prompt,
    threadMode: "fresh_session",
    schedule: { type: "interval", everyMs: 3600000 },
  } as const;
  expect(widgetRequest(task)).toBe("Check Electron");
  expect(widgetRequest({ ...task, prompt: "Ordinary automation" })).toBeNull();
  expect(widgetRequest({ ...task, gateScript: "echo 1" })).toBeNull();
});

it("resolves the requested widget interval or local time without mistaking the sample window for a schedule", () => {
  expect(requestedSchedule("Show fixes every evening")).toEqual({
    type: "fixed_time",
    timeOfDay: "18:00",
  });
  expect(requestedSchedule("Find the top reports over the last 6 hours")).toBeNull();
  expect(requestedSchedule("Check every 6 hours")).toEqual({ type: "interval", everyMs: 21600000 });
  expect(requestedSchedule("Check every 15 mins")).toEqual({ type: "interval", everyMs: 900000 });
  expect(requestedSchedule("Check each day")).toEqual({ type: "fixed_time", timeOfDay: "09:00" });
  expect(
    requestedSchedule("Every Friday at 4 p.m., show me where people get stuck using Blender."),
  ).toEqual({
    type: "fixed_time",
    timeOfDay: "16:00",
    weekdays: [5],
  });
  expect(requestedSchedule("Every weekday at 4:30 pm check fares")).toEqual({
    type: "fixed_time",
    timeOfDay: "16:30",
    weekdays: [1, 2, 3, 4, 5],
  });
  expect(requestedSchedule("On Mondays at 12 am check prices")).toEqual({
    type: "fixed_time",
    timeOfDay: "00:00",
    weekdays: [1],
  });
});

it("keeps public watches on an allowlisted topic and schedules the next local morning", () => {
  const request = "Every morning, show me where people get stuck using coding agents";
  expect(publicIntent(request, "Python")).toEqual({
    kind: "pulse",
    topic: "coding agents",
    research: false,
  });
  expect(publicIntent("Track pricing changes for Python tools", "Python")).toBeNull();
  expect(publicIntent("Show me the new AI tools for Figma", "Python")).toEqual({
    kind: "discover",
    topic: "Figma",
    research: false,
  });
  expect(publicIntent("Show me recent bug fixes for Blender every six hours", "Python")).toEqual({
    kind: "patch",
    topic: "Blender",
    research: false,
  });
  expect(publicIntent("Look at Python issues on https://private.invalid", "Python")).toBeNull();
  expect(publicTopic("Private project")).toBe("coding agents");
  expect(requestedSchedule(request)).toEqual({ type: "fixed_time", timeOfDay: "09:00" });
  const before = new Date(2026, 5, 3, 8, 58).getTime();
  const timing = { minutes: 1440, clock: "09:00" };
  const nine = new Date(2026, 5, 3, 9).getTime();
  expect(nextCheck(before, timing)).toBe(nine);
  expect(nextCheck(nine, timing)).toBe(new Date(2026, 5, 4, 9).getTime());
  const friday = new Date(2026, 5, 5, 16, 30).getTime();
  expect(nextCheck(friday, { minutes: 1440, clock: "16:30", weekdays: [1, 2, 3, 4, 5] })).toBe(
    new Date(2026, 5, 8, 16, 30).getTime(),
  );
  expect(nextCheck(friday, { minutes: 1440, clock: "09:00", weekdays: [5] })).toBe(
    new Date(2026, 5, 12, 9).getTime(),
  );
});

it("counts independent reports within seven days and links a relevant fix to its own repository", () => {
  const now = Date.parse("2026-11-03T11:00:00Z");
  const repo = "https://github.com/example/agent";
  const report = (id: number, title: string, author: string) => ({
    title,
    author,
    label: "Issue",
    url: repo + "/issues/" + id,
    date: now - id,
  });
  const reports = distinctReports(
    [
      report(1, "Reconnect drops the last message", "alice"),
      report(2, "[Bug] Reconnect drops the last message!", "bob"),
      report(3, "Bug during reconnect again", "alice"),
      report(4, "Reconnect never completes", "carol"),
      report(5, "Too many requests", "dave"),
      { ...report(6, "Too many requests on launch", "ed"), date: now - 8 * 86400000 },
      { ...report(7, "Repeated capacity failures", "frank"), url: "https://private.invalid/" },
    ],
    now,
  );
  expect(reports.map((item) => item.title)).toEqual([
    "Reconnect drops the last message",
    "Reconnect never completes",
    "Too many requests",
  ]);
  const groups = rankedThemes(reports);
  expect(groups.map((row) => [row.theme, row.reports.length])).toEqual([["connection", 2]]);
  const pulse = { topic: "coding agents", items: reports, checked: now, sample: reports.length };
  expect(reportsSinceCheck(pulse)).toEqual([]);
  expect(reportsSinceCheck({ ...pulse, previousCheck: now - 4 })).toEqual([reports[0]]);
  expect(reportsSinceCheck({ ...pulse, previousCheck: now - 8 * 86400000 })).toEqual([]);
  expect(
    reportsSinceCheck({ ...pulse, previousCheck: now - 6, items: reports.toReversed() }),
  ).toEqual(reports);
  const fix = {
    url: repo + "/releases/tag/v2",
    date: now,
    label: "v2",
    title: "Restore replies after reconnecting",
  };
  const other = { ...fix, url: "https://github.com/example/different/releases/tag/v2" };
  expect(matchRelease(pulse, { ...pulse, items: [other, fix] })?.item).toBe(fix);
  expect(matchRelease(pulse, { ...pulse, items: [fix] })?.related.map((i) => i.title)).toEqual([
    "Reconnect drops the last message",
  ]);
  expect(matchRelease(pulse, { ...pulse, items: [other] })?.related).toEqual([]);
  const crash = { ...fix, title: "Fix a crash loading cookies on Android" };
  const unrelated = report(8, "Crash during app startup", "frank");
  expect(
    matchRelease({ ...pulse, items: [unrelated] }, { ...pulse, items: [crash] })?.related,
  ).toEqual([]);
});

it("groups shortcuts by the selected topic and accepts only links to approved communities", () => {
  const now = Date.parse("2026-11-03T11:00:00Z");
  const reports = [
    "The app ignores a shortcut",
    "Why is a shortcut missing?",
    "Another missing shortcut",
  ].map((title, i) => ({
    title,
    author: "member" + i,
    label: "Stack Exchange",
    date: now - 1,
    url:
      "https://" + (i === 2 ? "unrelated" : "travel") + ".stackexchange.com/questions/" + (10 + i),
  }));
  const items = distinctReports(reports, now, "travel planning");
  expect(items).toHaveLength(2);
  expect(rankedThemes(items, "travel planning")[0]?.theme).toBe("routes");
  expect(rankedThemes(items, "VS Code")[0]?.theme).toBe("display");
});

it("keeps an isolated report and broadens an empty search using just the public topic", async () => {
  const checked = Date.parse("2026-11-03T11:00:00Z");
  using _now = vi.spyOn(Date, "now").mockReturnValue(checked);
  const issue = (repo: string, title: string, number: number) => ({
    number,
    title,
    repository_url: "https://api.github.com/repos/" + repo,
    created_at: new Date(checked - 1000).toISOString(),
    user: { login: "member" + number },
  });
  const searches: string[] = [];
  using _fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = new URL(String(input));
    if (url.hostname !== "api.github.com") return Response.json({ hits: [], items: [] });
    const query = url.searchParams.get("q")!;
    searches.push(query);
    if (query.includes("repo:docker/compose"))
      return Response.json({ items: [issue("docker/compose", "Container loses a variable", 1)] });
    if (query.includes("repo:figma/code-connect")) return Response.json({ items: [] });
    return Response.json({
      items: [
        issue("a/plugin", "Figma loses color tokens on import", 2),
        issue("b/app", "Unrelated token failure", 3),
        issue("b/app", "Figma style loses its opacity", 4),
      ],
    });
  });
  const isolated = await fetchPublicFeed("Docker", "pulse");
  expect(isolated.sample).toBe(1);
  expect(rankedThemes(isolated.items, isolated.topic)).toEqual([]);
  expect(searches).toHaveLength(1);
  const wider = await fetchPublicFeed("Figma", "pulse");
  expect(searches).toHaveLength(3);
  expect(searches[2]).toContain('in:title "figma" label:bug');
  expect(wider.sample).toBe(2);
  expect(rankedThemes(wider.items, wider.topic)[0]?.theme).toBe("styles");
});

it("respects research service cooldowns while using the other index for dated results", async () => {
  const checked = Date.parse("2026-11-03T11:00:00Z");
  using clock = vi.spyOn(Date, "now").mockReturnValue(checked);
  const title = "Measuring scrolling performance in React Native";
  const doi = "10.1234/benchmark";
  const summary = "Scrolling produced 20% fewer dropped frames in this test.";
  const hosts: string[] = [];
  using _fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const host = new URL(String(input)).hostname;
    hosts.push(host);
    if (host === "api.crossref.org") {
      if (hosts.filter((h) => h === host).length === 1)
        return new Response(null, { status: 429, headers: { "Retry-After": "120" } });
      const article = {
        title: [title],
        type: "journal-article",
        published: { "date-parts": [[2026, 11, 2]] },
        abstract: "<jats:p>" + summary + "</jats:p>",
        DOI: doi,
      };
      return Response.json({
        message: {
          items: [article, { ...article, DOI: "invalid" }, { ...article, published: {} }],
        },
      });
    }
    if (host === "api.openalex.org")
      return Response.json({
        results: [
          { title, type: "article", doi: "https://doi.org/" + doi, publication_date: "2026-11-02" },
        ],
      });
    return Response.json({ hits: [] });
  });
  const check = () => fetchPublicFeed("React Native", "discover");
  expect((await check()).items[0]?.title).toBe(title);
  clock.mockReturnValue(checked + 119000);
  expect((await check()).sample).toBe(1);
  expect(hosts.filter((h) => h === "api.crossref.org")).toHaveLength(1);
  clock.mockReturnValue(checked + 120000);
  const refreshed = await check();
  expect(refreshed.items.map((item) => item.result)).toEqual([summary]);
  expect(refreshed.items[0]?.index).toBe("Crossref");
  expect(refreshed.items[0]?.excerpts).toEqual([summary]);
  expect(hosts.filter((h) => h === "api.openalex.org")).toHaveLength(2);
});

it("accepts a model's card but rejects executable links, credentials and invalid counts", () => {
  const card = { type: "pulse", headline: "Offline", rows: [{ label: "Connectivity", count: 24 }] };
  expect(parseWidget("```json\n" + JSON.stringify(card) + "\n```")).toEqual(card);
  expect(
    parseWidget(JSON.stringify({ ...card, rows: [{ label: "Offline", count: -1 }] })),
  ).toBeNull();
  expect(parseWidget("<script>alert('no')</script>")).toBeNull();
  expect(widgetSource("javascript:alert(1)")).toBeNull();
  expect(widgetSource("https://user:password@site.example")).toBeNull();
  expect(widgetSource("https://example.org/story")?.hostname).toBe("example.org");
});

it("round-trips only the explicit portable fields and rejects unsupported or active payloads", () => {
  const hidden = {
    ...note,
    owner: "profile",
    memo: "private",
    projectId: "secret",
    script: "example",
  };
  const raw = exportAddon(hidden);
  expect(importAddon(bytes(raw))).toEqual(note);
  expect(raw).not.toContain("private");
  expect(raw).not.toContain("secret");
  for (const invalid of [
    { version: 2, format: "t3-addon", addon: note },
    { version: 1, format: "t3-addon", addon: hidden },
    { version: 1, format: "t3-addon", addon: note, hook: "example" },
    { version: 1, format: "t3-addon", addon: { ...note, kind: "executable" } },
    { version: 1, format: "t3-addon", addon: { ...note, content: "  " } },
  ])
    expect(() => importAddon(bytes(JSON.stringify(invalid)))).toThrow();
  expect(() => importAddon(new ArrayBuffer(ADDON_PACK_LIMIT + 1))).toThrow();
  expect(() => importAddon(new Uint8Array([255, 254]).buffer)).toThrow();
  expect(validAddon({ ...checklist, content: "item\n".repeat(33) })).toBe(false);
  expect(validAddon({ ...note, name: "x\u202ez" })).toBe(false);
  expect(validAddon({ ...note, content: "\ud800" })).toBe(false);
  expect(validAddon({ ...note, name: "🎶" })).toBe(true);
});
it("isolates account and host keys, supports reordering and preserves private progress on detach", () => {
  expect(profileKey("host", "a")).not.toEqual(profileKey("host", "b"));
  expect(profileKey("host", "a")).not.toEqual(profileKey("host2", "a"));
  const board = toggleStep(attach(attach(newBoard("one", "Work"), "test"), "next"), "test", 1);
  expect(moveCard(board, "next", "test").cards.map((c) => c.id)).toEqual(["next", "test"]);
  expect(attach(detach(board, "test"), "test").progress).toEqual(board.progress);
  expect(board.cards.map((c) => c.id)).toEqual(["test", "next"]);
  expect(toggleStep(board, "test", 1).progress).toEqual([]);
});
it("deduplicates by content across boards and removes only the selected installation", () => {
  const first = {
    ...initialDashboard,
    boards: [newBoard("home", "Home"), newBoard("build", "Build")],
  };
  const one = install(first, "home", { id: "one", origin: "server", addon: checklist });
  const two = install(one, "build", { id: "two", origin: "import", addon: checklist });
  const again = install(two, "home", { id: "three", origin: "custom", addon: checklist });
  expect(again.library).toHaveLength(1);
  expect(again.boards.map((b) => b.cards.map((c) => c.id))).toEqual([["one"], ["one"]]);
  const progressed = { ...again, boards: again.boards.map((b) => toggleStep(b, "one", 0)) };
  const changed = replaceLocal(progressed, "one", { ...checklist, content: "Playback" });
  expect(activeBoard(changed).progress).toHaveLength(0);
  expect(activeBoard(progressed).progress).toHaveLength(1);
  expect(forget(changed, "one")).toEqual(first);
});

it("imports the example skill and dashboard together without creating duplicate copies", () => {
  const file = readGalleryFile(bytes(demoBoard));
  const skill = readGalleryFile(bytes(demoSkill));
  if (file.format !== "t3-dashboard" || skill.format !== "t3-addon")
    throw new Error("Unexpected examples");
  const base = install(initialDashboard, "home", {
    id: "workflow",
    origin: "import",
    addon: skill.addon,
  });
  let count = 0;
  const result = installLayout(base, file, null, () => String(++count));
  expect(result.library).toHaveLength(3);
  expect(activeBoard(result).cards).toHaveLength(7);
  expect(activeBoard(result).cards[2]?.id).toBe("workflow");
});

it("merges only new cards, preserving local widths, progress and project despite a repeated import", () => {
  const home = {
    ...toggleStep(activeBoard(initialDashboard), "starter:launch", 1),
    project: "mine",
    memo: "My notes",
    theme: "career" as const,
  };
  const start = { ...initialDashboard, boards: [home] };
  const pack = {
    ...layoutSnapshot(home, [], "A different board"),
    cards: [
      { widget: "recent" as const, wide: false },
      { addon: checklist, wide: true },
      { addon: checklist, wide: false },
      { widget: "projects" as const, wide: false },
      { widget: "projects" as const, wide: true },
    ],
  };
  const result = installLayout(start, pack, "not-mine", () => "added", home.id);
  expect(result.current).toBe(home.id);
  expect(result.library).toEqual([{ id: "added", addon: checklist, origin: "import" }]);
  expect(result.boards).toEqual([
    {
      ...home,
      cards: [...home.cards, { id: "added", wide: true }, { id: "projects", wide: false }],
    },
  ]);
  expect(installLayout(result, pack, null, () => "other", home.id)).toEqual(result);
  expect(() => installLayout(start, pack, null, () => "other", "missing")).toThrow();
});

it("resolves every preset and ships portable starter text for every card", () => {
  const keys = new Set<string>([...WidgetId.literals, ...starters.map((s) => s.id)]);
  expect(keys.size).toBe(WidgetId.literals.length + starters.length);
  for (const theme of BoardTheme.literals) {
    const cards = presetCards(theme);
    expect(cards.every((card) => keys.has(card.id))).toBe(true);
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
  }
  for (const starter of starters) {
    expect(readGalleryFile(bytes(exportAddon(starter.addon)))).toEqual({
      format: "t3-addon",
      version: 1,
      addon: starter.addon,
    });
  }
});

it("moves layout and prompt text to another profile while leaving out host, project, private notes and progress", () => {
  const privateId = "private-identifier";
  const owner = install(initialDashboard, "home", {
    id: privateId,
    origin: "studio",
    addon: checklist,
  });
  const personal = {
    ...toggleStep(activeBoard(owner), privateId, 1),
    memo: "Private memo",
    project: "/private/project",
  };
  const snapshot = layoutSnapshot(personal, owner.library, "Studio");
  const augmented = { ...snapshot, memo: "Private memo", host: "my host" };
  const raw = exportLayout(augmented);
  for (const term of [
    privateId,
    "Private memo",
    "/private/project",
    "progress",
    "my host",
    'studio"',
  ])
    expect(raw).not.toContain(term);
  const parsed = readGalleryFile(bytes(raw));
  if (parsed.format !== "t3-dashboard") throw new Error("Missing layout");
  let sequence = 0;
  const next = () => String(++sequence);
  const peer = installLayout(initialDashboard, parsed, "receiver-project", next);
  const board = activeBoard(peer);
  expect(board.name).toBe("Studio");
  expect(board.memo).toBe("");
  expect(board.project).toBe("receiver-project");
  expect(board.progress).toEqual([]);
  expect(board.cards.slice(0, -1)).toEqual(activeBoard(initialDashboard).cards);
  expect(peer.library).toEqual([{ id: "2", origin: "import", addon: checklist }]);
  expect(installLayout(peer, parsed, null, next).library).toHaveLength(1);
  expect(peer.boards[0]).toEqual(activeBoard(initialDashboard));
});

it("refuses unrecognized layouts and injected fields in nested cards", () => {
  const packet = layoutSnapshot(activeBoard(initialDashboard), [], "Tools");
  for (const invalid of [
    { ...packet, version: 3 },
    { ...packet, project: "somewhere" },
    { ...packet, cards: [] },
    { ...packet, cards: [{ widget: "unknown", wide: true }] },
    { ...packet, cards: [{ addon: note, wide: false, execute: true }] },
    { ...packet, cards: [{ addon: { ...note, extra: "ignored" }, wide: true }] },
    { ...packet, cards: [{ widget: "tools", wide: true, addon: note }] },
    { ...packet, name: "\u202eabc" },
    { ...packet, cards: Array.from({ length: 31 }, () => ({ widget: "recent", wide: false })) },
  ])
    expect(() => readGalleryFile(bytes(JSON.stringify(invalid)))).toThrow();
  expect(() => readGalleryFile(new ArrayBuffer(LAYOUT_FILE_LIMIT + 1))).toThrow();
});
