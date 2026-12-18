import { expect, it, vi } from "vite-plus/test";
import type { DashboardAddon } from "@t3tools/contracts";
import {
  exportAddon,
  initialDashboard,
  install,
  replaceLocal,
  activeBoard,
} from "./dashboard.logic";
import {
  communityBody,
  galleryLink,
  GALLERY_API,
  listingId,
  PUBLIC_API,
  GALLERY_WEB,
  issueListing,
  issueUrl,
  pinnedLink,
  publicDraft,
  publicRisk,
} from "./community.logic";
import {
  fetchCommunity,
  mergePages,
  PAGE_SIZE,
  resolveListing,
  publishCommunity,
} from "./communityClient";

const sample: DashboardAddon = {
  kind: "skill",
  name: "Options & evidence",
  description: "Compare two proposals.",
  content: "Outline tradeoffs.\nDo not assume missing costs. 🧭",
};
function issue(number = 31, addon = sample) {
  return {
    number,
    repository_url: GALLERY_API,
    state: "open",
    created_at: "2026-03-22T10:21:15Z",
    labels: [],
    title: "Ignored",
    html_url: "https://example.org",
    user: { type: "User", login: "maker-7", id: 701 },
    body: communityBody(addon),
  };
}
it("round-trips a public draft with only the portable fields and no identifying state", () => {
  const personal = {
    ...sample,
    memo: "Private",
    project: "Secret project",
    source: { publisher: "spoofed" },
    done: [0],
  };
  const draft = publicDraft(personal);
  const url = new URL(draft.href);
  expect(url.origin + url.pathname).toBe(GALLERY_WEB + "/issues/new");
  expect(url.searchParams.get("title")).toBe("[Skill] " + sample.name);
  expect(url.searchParams.get("body")).toBe(draft.body);
  expect(draft.body).not.toMatch(/Private|Secret|spoofed|done/);
  const item = issueListing({ ...issue(), body: draft.body.replaceAll("\n", "\r\n") });
  expect(item?.addon).toEqual(sample);
  expect(item?.source).toMatchObject({ number: 31, publisher: "maker-7", publisherId: 701 });
  expect(issueUrl(31)).toBe(GALLERY_WEB + "/issues/31");
  expect(publicDraft({ ...sample, name: "@other #4" }).base).not.toMatch(/%40|%23/);
  const long = publicDraft({ ...sample, content: "long example\n".repeat(2000) });
  expect(long.paste).toBe(true);
  expect(new URL(long.href).searchParams.has("body")).toBe(false);
  expect(issueListing({ ...issue(), body: long.body })?.addon.content).toHaveLength(26000);
});

it("accepts only single open human-authored public packages from the gallery", () => {
  const original = issue();
  const extra = original.body.replace('"kind":', '"actions": ["run"], "kind":');
  for (const replacement of [
    { state: "closed" },
    { repository_url: GALLERY_API + "-other" },
    { pull_request: {} },
    { created_at: "invalid" },
    { labels: [{ name: "Hidden" }] },
    { labels: [{ name: "spam" }] },
    { labels: [{ name: "invalid" }] },
    { user: null },
    { user: { ...original.user, login: "123/../../other" } },
    { user: { ...original.user, id: -1 } },
    { user: { ...original.user, type: "Bot" } },
    { body: extra },
    { body: original.body.replace('"version": 1', '"version": 2') },
    { body: "ordinary issue" },
    { body: original.body + "\n" + original.body },
    { body: "comment\n" + original.body },
    { body: original.body.replace('"skill"', '"widget"') },
    { body: original.body.replace('"skill"', '"script"') },
    { body: original.body.replace('"version": 1', '"version": 1, "publisher":"admin"') },
    { body: communityBody({ ...sample, content: "\u202ehidden" }) },
    { body: communityBody({ ...sample, kind: "checklist", content: "Task\n".repeat(33) }) },
    { body: communityBody({ ...sample, content: "a".repeat(48001) }) },
    { body: null },
    { body: "x".repeat(65000) },
  ])
    expect(issueListing({ ...original, ...replacement })).toBeNull();
  expect(issueListing(null)).toBeNull();
});

it("binds a shared link to repository, issue, publisher ID and the exact add-on text", () => {
  const original = issue();
  const item = issueListing(original)!;
  const url = pinnedLink(item.source);
  expect(url).toMatch(/#t3-addon-[a-f0-9]{64}$/);
  expect(galleryLink(url)).toEqual({ number: original.number, id: item.source.id });
  expect(galleryLink("#31")).toEqual({ number: 31 });
  expect(galleryLink(issueUrl(31) + "/")).toEqual({ number: 31 });
  expect(
    issueListing({ ...original, user: { ...original.user, login: "renamed" } })?.source.id,
  ).toBe(item.source.id);
  for (const changed of [
    issue(32),
    { ...original, user: { ...original.user, id: 1 } },
    issue(31, { ...sample, content: sample.content + "!" }),
    issue(31, { ...sample, description: "Updated" }),
  ])
    expect(issueListing(changed)?.source.id).not.toBe(item.source.id);
  for (const bad of [
    "#-1",
    "#0",
    "#1.5",
    "#42/../12",
    "#9007199254740992",
    url.replace("https:", "http:"),
    url.replace("github.com", "github.com@other.test"),
    url.replace(".com/", ".com.fake/"),
    url.replace("/issues/", "/pull/"),
    url + "?extra",
    url.slice(0, -1),
    url.replace("#t3-addon-", "#"),
    GALLERY_WEB + "/issues/%2e%2e",
    "https://example.org",
  ])
    expect(galleryLink(bad)).toBeNull();
});

it("screens both outbound drafts and inbound listings for likely private material", () => {
  for (const content of [
    "ghp_" + "a".repeat(30),
    "Bearer " + "x".repeat(20),
    "password = " + "demo".repeat(4),
    "https://user:demo@example.org",
    "-----BEGIN PRIVATE KEY-----",
  ]) {
    const addon = { ...sample, content };
    expect(publicRisk(addon)).toBe("secret");
    expect(issueListing(issue(1, addon))).toBeNull();
  }
  for (const path of ["C:\\Users\\Test Account\\docs", "/Users/test/path", "/home/test/private"]) {
    expect(publicRisk({ ...sample, description: path })).toBe("path");
  }
  expect(
    publicRisk({ ...sample, content: "Use <HOME> or $HOME and remove the API key." }),
  ).toBeNull();
  expect(publicRisk({ ...sample, content: "a".repeat(48000) })).toBeNull();
  expect(publicRisk({ ...sample, content: '\n"'.repeat(18000) })).toBe("size");
});

it("keeps provenance private across edits and preserves both versions as independent copies", () => {
  const first = issueListing(issue())!;
  const second = issueListing(issue(31, { ...sample, content: "Revised" }))!;
  const target = activeBoard(initialDashboard).id;
  const save = install(initialDashboard, target, { ...first, id: "old", origin: "import" });
  const edit = replaceLocal(save, "old", { ...first.addon, name: "My personal version" });
  const next = install(edit, target, { ...second, id: "new", origin: "import" });
  const again = install(next, target, { ...second, id: "duplicate", origin: "import" });
  expect(again.library).toHaveLength(2);
  expect(again.library[1]?.source).toEqual(first.source);
  expect(again.library[1]?.addon.name).toBe("My personal version");
  expect(exportAddon(again.library[0]!.addon)).not.toMatch(/maker-7|publisher|source/);
  expect(activeBoard(again).cards.filter((card) => card.id === "new")).toHaveLength(1);
});

it("uses anonymous bounded reads and never follows listing URLs or Link header targets", async () => {
  using get = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      Response.json([issue(1), { ...issue(2), state: "closed" }, issue(3), { title: "feedback" }], {
        headers: { Link: '<https://example.org/more>; rel="next"' },
      }),
    )
    .mockResolvedValueOnce(Response.json([issue(3, { ...sample, name: "New name" }), issue(4)]))
    .mockResolvedValueOnce(Response.json(issue(1)));
  const first = await fetchCommunity(1);
  const second = await fetchCommunity(2);
  expect(first.entries.map((i) => i.source.number)).toEqual([1, 3]);
  expect(first.more).toBe(true);
  expect(second.more).toBe(false);
  const all = mergePages(first.entries, second.entries);
  expect(all.map((i) => i.source.number)).toEqual([1, 3, 4]);
  expect(all[1]?.addon.name).toBe("New name");
  expect(await resolveListing(first.entries[0]!.source)).toEqual(first.entries[0]);
  expect(get.mock.calls[1]?.[0]).toBe(
    GALLERY_API +
      "/issues?state=open&sort=created&direction=desc&per_page=" +
      PAGE_SIZE +
      "&page=2",
  );
  expect(get.mock.calls[2]?.[0]).toBe(GALLERY_API + "/issues/1");
  for (const [address, options] of get.mock.calls) {
    expect(String(address).startsWith(GALLERY_API + "/issues")).toBe(true);
    expect(options).toMatchObject({
      credentials: "omit",
      referrerPolicy: "no-referrer",
      mode: "cors",
      redirect: "error",
      cache: "no-store",
    });
    expect(new Headers(options?.headers).has("authorization")).toBe(false);
  }
});
it("fails closed on changed, missing and malformed responses before install", async () => {
  const item = issueListing(issue())!;
  using get = vi.spyOn(globalThis, "fetch");
  for (const [response, code] of [
    [Response.json(issue(31, { ...sample, content: "Changed" })), "changed"],
    [Response.json(issue(32)), "missing"],
    [Response.json({ ...issue(), state: "closed" }), "missing"],
    [new Response(null, { status: 404 }), "missing"],
    [new Response(null, { status: 410 }), "missing"],
    [new Response(null, { status: 429 }), "rate"],
    [new Response(null, { status: 403, headers: { "x-ratelimit-remaining": "0" } }), "rate"],
    [new Response(null, { status: 500 }), "unavailable"],
    [new Response("[not json]"), "invalid"],
    [new Response("{}", { headers: { "content-length": "400001" } }), "invalid"],
    [new Response(" ".repeat(400001) + "{}"), "invalid"],
    [new Response(new Uint8Array([0xff])), "invalid"],
  ] as const) {
    get.mockResolvedValueOnce(response);
    await expect(resolveListing(item.source)).rejects.toMatchObject({ code });
  }
  get
    .mockResolvedValueOnce(Response.json({ items: [] }))
    .mockResolvedValueOnce(Response.json(Array.from({ length: PAGE_SIZE + 1 }, () => issue())));
  await expect(fetchCommunity(1)).rejects.toMatchObject({ code: "invalid" });
  await expect(fetchCommunity(2)).rejects.toMatchObject({ code: "invalid" });
  get.mockClear();
  await expect(resolveListing({ number: Number.NaN })).rejects.toMatchObject({ code: "invalid" });
  await expect(fetchCommunity(-1)).rejects.toMatchObject({ code: "invalid" });
  expect(get).not.toHaveBeenCalled();
});

it("keeps hosted links separate from GitHub and refuses spoofed or altered public records", async () => {
  const source = {
    number: 12,
    publisherId: 1,
    publisher: "gallery",
    channel: "gallery" as const,
    createdAt: "2026-01-12T13:14:15Z",
    id: listingId(12, 1, sample, "gallery"),
  };
  const url = pinnedLink(source);
  expect(galleryLink(url)).toEqual({ number: 12, channel: "gallery", id: source.id });
  expect(galleryLink("#12", "gallery")).toEqual({ number: 12, channel: "gallery" });
  expect(galleryLink(url.replace(".vercel.app", ".vercel.app.other"))).toBeNull();
  expect(galleryLink(url + "a")).toBeNull();
  expect(galleryLink(url.replace("https:", "http:"))).toBeNull();
  expect(source.id).not.toBe(listingId(12, 1, sample));
  const row = { source, addon: sample };
  const { kind, name, description } = sample;
  const summary = { source, addon: { kind, name, description } };
  using get = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ entries: [summary], more: false }))
    .mockResolvedValueOnce(Response.json(row));
  expect((await fetchCommunity(1, undefined, "gallery")).entries).toEqual([summary]);
  expect(await resolveListing(source)).toEqual(row);
  expect(get.mock.calls.map(([url]) => url)).toEqual([
    PUBLIC_API + "?index=1",
    PUBLIC_API + "?number=12",
  ]);
  get.mockResolvedValueOnce(Response.json(row));
  await expect(publishCommunity(sample, "a".repeat(64))).rejects.toMatchObject({ code: "changed" });
  for (const entries of [
    [row],
    [summary, summary],
    [{ ...summary, source: { ...source, owner: "secret" } }],
    [{ ...summary, source: { ...source, publisher: "other" } }],
    [{ ...summary, addon: { ...summary.addon, description: "bad\u0000" } }],
  ]) {
    get.mockResolvedValueOnce(Response.json({ entries, more: false }));
    await expect(fetchCommunity(1, undefined, "gallery")).rejects.toMatchObject({
      code: "invalid",
    });
  }
  for (const invalid of [
    { ...row, addon: { ...sample, content: "New instructions" } },
    { ...row, source: { ...source, publisher: "other" } },
    { ...row, source: { ...source, channel: undefined } },
    { ...row, owner: "private" },
    { ...row, addon: { ...sample, script: "no" } },
  ]) {
    get.mockResolvedValueOnce(Response.json(invalid));
    await expect(resolveListing(source)).rejects.toMatchObject({ code: "invalid" });
  }
});
