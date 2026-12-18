import * as NodeTest from "node:test";
import { BlobPreconditionFailedError } from "@vercel/blob";
import { createStore } from "../storage.mjs";
import * as NodeAssert from "node:assert/strict";
import * as NodeCrypto from "node:crypto";
import { galleryHandler } from "../handler.mjs";
import { commit, emptyRegistry, moderate } from "../registry.mjs";
import { readPackage, packageOf, listingPath, validateAddon } from "../public/package.js";

NodeTest.test(
  "a private GET with a weak ETag can only update the corresponding strong version",
  async () => {
    let current = '"revision1"';
    let reads = 0;
    const writes = [];
    const storage = createStore({
      async get() {
        return {
          statusCode: 200,
          blob: { size: 2, etag: "W/" + current },
          stream: new Response("{}").body,
        };
      },
      async head() {
        reads++;
        return { etag: current };
      },
      async put(path, data, options) {
        writes.push({ path, data, options });
        if (options.ifMatch !== current) throw new BlobPreconditionFailedError();
      },
    });
    const { etag } = await storage.load();
    NodeAssert.equal(await storage.save("first", etag), true);
    NodeAssert.equal(writes[0].options.ifMatch, current);
    NodeAssert.equal(writes[0].options.access, "private");
    NodeAssert.equal(writes[0].options.allowOverwrite, true);
    current = '"revision2"';
    NodeAssert.equal(await storage.save("stale", etag), false);
    NodeAssert.equal(writes.length, 1);
    NodeAssert.equal(await storage.save("race", '"revision1"'), false);
    NodeAssert.equal(writes.length, 2);
    NodeAssert.equal(reads, 2);
    NodeAssert.equal(await storage.save("ok", current), true);
    NodeAssert.equal(reads, 2);
  },
);

function harness() {
  let saved = null;
  let revision = 0;
  const db = {
    async load() {
      return structuredClone(saved);
    },
    async save(data, etag) {
      if ((saved?.etag ?? null) !== etag) return false;
      saved = { state: JSON.parse(data), etag: String(++revision) };
      return true;
    },
  };
  const handle = galleryHandler(db);
  const call = async (query = "", init = {}) =>
    handle(new Request("http://test.invalid/api/gallery" + query, init));
  const post = (input, key, ip = "192.0.2.6") =>
    call("", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-vercel-forwarded-for": ip,
        Authorization: "Bearer " + key,
      },
      body: JSON.stringify(input),
    });
  return { db, call, post };
}
const owner = () => NodeCrypto.randomBytes(32).toString("hex");
const addon = {
  name: "Quick comparison",
  kind: "skill",
  content: "Compare two drafts. Summarize important differences.",
  description: "A concise review.",
};
const listing = (name = addon.name) => ({
  action: "publish",
  addon: { ...addon, name },
  confirm: true,
});
const manage = (action, { number, id }) => ({ action, number, id });

NodeTest.test(
  "returns anonymous paginated, credential-free data and verifies a pinned version",
  async () => {
    const { db, call, post } = harness();
    const token = owner();
    const preflight = await call("", { method: "OPTIONS" });
    NodeAssert.equal(preflight.status, 204);
    NodeAssert.equal(preflight.headers.get("access-control-allow-origin"), "*");
    NodeAssert.equal(preflight.headers.get("access-control-allow-credentials"), null);
    const initial = await (await call()).json();
    NodeAssert.equal(initial.entries.length, 6);
    for (const entry of initial.entries) NodeAssert.equal(validateAddon(entry.addon), null);
    const first = await post(listing(), token);
    NodeAssert.equal(first.status, 200);
    const item = await first.json();
    NodeAssert.equal(item.source.number, 7);
    NodeAssert.match(item.source.publisher, /^maker-[a-f0-9]{12}$/);
    NodeAssert.equal(
      item.source.id,
      NodeCrypto.createHash("sha256")
        .update(
          JSON.stringify([
            "t3-community-gallery:v1",
            7,
            item.source.publisherId,
            addon.kind,
            addon.name,
            addon.description,
            addon.content,
          ]),
        )
        .digest("hex"),
    );
    NodeAssert.equal(listingPath(item.source), "/add-ons/7#t3-addon-" + item.source.id);
    const again = await post(listing(), token);
    NodeAssert.deepEqual(await again.json(), item);
    NodeAssert.equal((await post(listing(), owner())).status, 409);
    const other = await (await call("?number=7")).json();
    NodeAssert.deepEqual(other, item);
    const feed = await (await call("?page=1")).json();
    NodeAssert.deepEqual(feed.entries[0], item);
    NodeAssert.equal(feed.entries.length, 7);
    const raw = JSON.stringify(await db.load());
    NodeAssert.ok(!raw.includes(token));
    NodeAssert.ok(!raw.includes("192.0.2.6"));
    NodeAssert.doesNotMatch(
      JSON.stringify(feed),
      /owner|budget|reports|network|contentId|salt|access_token/,
    );
    NodeAssert.deepEqual(readPackage(JSON.stringify(packageOf(item.addon))), addon);
  },
);
NodeTest.test(
  "the starter dashboard contains only active originals and omits private and creator data",
  async () => {
    const { db, call, post } = harness();
    const feed = await (await call()).json();
    const lookalike = await post(listing("Evidence map"), owner());
    NodeAssert.equal(lookalike.status, 200);
    const response = await call("?starter=1");
    NodeAssert.equal(response.status, 200);
    NodeAssert.equal(
      response.headers.get("content-disposition"),
      'attachment; filename="community-starters.t3dashboard.json"',
    );
    const body = await response.json();
    NodeAssert.deepEqual(body, {
      format: "t3-dashboard",
      version: 1,
      name: "Community starters",
      theme: "engineering",
      cards: feed.entries.map((row) => ({ addon: row.addon, wide: false })),
    });
    for (const row of feed.entries) {
      await commit(db, (state) => moderate(state, row.source.number));
      const count = feed.entries.filter((x) => x.source.number < row.source.number).length;
      const next = await call("?starter=1");
      if (count === 0) NodeAssert.equal(next.status, 404);
      else NodeAssert.equal((await next.json()).cards.length, count);
    }
    NodeAssert.equal((await (await call()).json()).entries.length, 1);
  },
);

NodeTest.test(
  "only the creator can withdraw a listing and the original URL is never recycled",
  async () => {
    const { call, post } = harness();
    const key = owner();
    const original = await (await post(listing(), key)).json();
    const remove = manage("unlist", original.source);
    NodeAssert.equal((await post(remove, owner())).status, 403);
    NodeAssert.equal((await post({ ...remove, id: "0".repeat(64) }, key)).status, 409);
    NodeAssert.equal((await call("?number=7")).status, 200);
    NodeAssert.equal((await post(remove, key)).status, 200);
    NodeAssert.equal((await call("?number=7")).status, 404);
    NodeAssert.equal((await post(remove, key)).status, 404);
    const copy = await (await post(listing(), key)).json();
    NodeAssert.equal(copy.source.number, 8);
    NodeAssert.notEqual(original.source.id, copy.source.id);
  },
);
NodeTest.test(
  "only allows reviewed plain text, never accepts identity or board state",
  async () => {
    const { call, post, db } = harness();
    for (const patch of [
      { confirm: false },
      { confirm: 1 },
      { creator: "gallery" },
      { action: "ban" },
      { action: "report", id: {} },
      { key: owner() },
      ...[
        { kind: "script" },
        { name: "a\nb" },
        { name: " " },
        { description: "x".repeat(1025) },
        { instructions: "other" },
        { content: "x".repeat(48001) },
        { content: "\u202eright-to-left" },
        { content: "/Users/Test Name/private" },
        { content: "C:\\Users\\Example\\private" },
        { content: "ghp_" + "b".repeat(25) },
        { content: "api_key = " + "z".repeat(20) },
        { content: "-----BEGIN PRIVATE KEY-----" },
        { kind: "checklist", content: "a\n".repeat(33) },
        { kind: "checklist", content: "a".repeat(241) },
        { source: "x" },
        { name: null },
        { done: [1] },
        { project: "z" },
        { url: "https://example.org" },
        { memo: "secret" },
      ].map((item) => ({ addon: { ...addon, ...item } })),
    ]) {
      const result = await post({ ...listing(), ...patch }, owner());
      NodeAssert.ok([400, 422].includes(result.status));
    }
    NodeAssert.equal((await post(listing(), "short")).status, 403);
    NodeAssert.equal((await call("", { method: "POST", body: "{}" })).status, 403);
    NodeAssert.equal((await call("", { method: "PUT" })).status, 405);
    NodeAssert.equal(
      (
        await call("", {
          method: "POST",
          headers: { Authorization: "Bearer " + owner() },
          body: "{}",
        })
      ).status,
      415,
    );
    NodeAssert.equal((await post({ body: "x".repeat(260000) }, owner())).status, 413);
    for (const query of [
      "?bad=1",
      "?number=0",
      "?number=-1",
      "?page=abc",
      "?page=1&page=1",
      "?page=1&number=1",
      "?index=0",
      "?index=1&number=1",
      "?starter=1&page=1",
      "?starter=2",
      "?index=1&index=1",
    ])
      NodeAssert.equal((await call(query)).status, 400);
    NodeAssert.equal(await db.load(), null);
  },
);
NodeTest.test(
  "conditional writes preserve parallel submissions and support pagination",
  async () => {
    const { call, post } = harness();
    const uploads = await Promise.all(
      Array.from({ length: 4 }, (_, i) => post(listing("Draft " + i), owner())),
    );
    NodeAssert.ok(uploads.every((r) => r.ok));
    const numbers = await Promise.all(uploads.map(async (r) => (await r.json()).source.number));
    NodeAssert.equal(new Set(numbers).size, 4);
    for (let i = 4; i < 20; i++)
      NodeAssert.equal((await post(listing("Draft " + i), owner(), "192.0.2." + i)).status, 200);
    const first = await (await call()).json();
    const last = await (await call("?page=2")).json();
    NodeAssert.ok(first.more);
    NodeAssert.ok(!last.more);
    NodeAssert.equal(first.entries.length, 20);
    NodeAssert.equal(last.entries.length, 6);
    const index = await (await call("?index=1")).json();
    const summaries = [...first.entries, ...last.entries].map(
      ({ addon: { kind, name, description }, source }) => ({
        addon: { kind, name, description },
        source,
      }),
    );
    NodeAssert.deepEqual(index, { entries: summaries, more: false });
    NodeAssert.ok(!JSON.stringify(index).includes(addon.content));
    NodeAssert.deepEqual(
      new Set([...first.entries, ...last.entries].map((v) => v.source.number)).size,
      26,
    );
  },
);
NodeTest.test(
  "limits writes per network and creator while leaving withdrawal available",
  async () => {
    const { post } = harness();
    const publisher = owner();
    let latest;
    for (let i = 0; i < 6; i++) {
      const res = await post(listing("Post " + i), publisher);
      NodeAssert.equal(res.status, 200);
      latest = await res.json();
    }
    NodeAssert.equal((await post(listing("Next"), owner())).status, 429);
    NodeAssert.equal((await post(listing("Next"), publisher, "192.0.2.7")).status, 429);
    NodeAssert.equal((await post(manage("unlist", latest.source), publisher)).status, 200);
  },
);
NodeTest.test(
  "reports are private and idempotent and only project storage operators can moderate",
  async () => {
    const { call, post, db } = harness();
    const ownerKey = owner(),
      reporter = owner();
    const { source } = await (await post(listing(), ownerKey)).json();
    for (let i = 0; i < 8; i++)
      NodeAssert.equal((await post(manage("report", source), reporter)).status, 200);
    NodeAssert.equal((await db.load()).state.rows[0].reports.length, 1);
    NodeAssert.equal((await call("?number=7")).status, 200);
    NodeAssert.equal((await post(manage("remove", source), ownerKey)).status, 400);
    await commit(db, (s) => moderate(s, source.number, true));
    NodeAssert.equal((await call("?number=7")).status, 404);
    NodeAssert.equal((await post(listing("Other"), ownerKey)).status, 403);
    NodeAssert.equal((await post(listing(), owner())).status, 403);
  },
);
NodeTest.test(
  "storage failures and contention fail closed, without leaking internal details",
  async () => {
    const bad = galleryHandler({
      async load() {
        throw new Error("private failed path");
      },
    });
    const result = await bad(new Request("http://test.invalid/api/gallery"));
    NodeAssert.equal(result.status, 503);
    NodeAssert.deepEqual(await result.json(), { error: "unavailable" });
    const db = {
      async load() {
        return { state: emptyRegistry(), etag: "a" };
      },
      async save() {
        return false;
      },
    };
    await NodeAssert.rejects(
      commit(db, () => ({ dirty: true })),
      { code: "busy" },
    );
  },
);
