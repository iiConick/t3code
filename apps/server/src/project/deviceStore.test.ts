// oxlint-disable effecttsgo/node-builtin-import -- Simulate two independent computers sharing only encrypted files and swap the files between passes.
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeOS from "node:os";
import * as Effect from "effect/Effect";
import { expect, it } from "@effect/vitest";
import { binding, connect, startPass, unlinkDevice } from "./deviceStore.ts";
import { createDeviceHandler } from "./deviceSync.ts";

const profile = "1".repeat(64);
async function setup() {
  const dir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "ii-sync-"));
  const [left, right, folder] = ["one", "two", "shared"].map((p) => NodePath.join(dir, p)) as [
    string,
    string,
    string,
  ];
  for (const d of [left, right, folder]) await NodeFSP.mkdir(d);
  const cfg = {
    folder,
    profile,
    skills: true,
    dashboards: true,
    mode: "create" as const,
    code: "",
  };
  return {
    left,
    right,
    folder,
    cfg,
    async [Symbol.asyncDispose]() {
      await NodeFSP.rm(dir, { recursive: true, force: true });
    },
  };
}
it("protects data, detects tampering and handles delayed delivery and reconnect", async () => {
  await using t = await setup();
  const a = await connect(t.left, t.cfg);
  await expect(
    connect(t.right, { ...t.cfg, mode: "join", code: "a".repeat(42) + "A" }),
  ).rejects.toThrow(/sync key/);
  const b = await connect(t.right, { ...t.cfg, mode: "join", code: a.secret });
  const first = await startPass(t.left, a);
  await first.io.put("chat", "one", { text: "Private test content" }, []);
  await first.finish();
  const files = await NodeFSP.readdir(a.folder);
  for (const name of files) {
    const data = await NodeFSP.readFile(NodePath.join(a.folder, name));
    expect(data.includes("Private test content") || data.includes(a.secret)).toBe(false);
  }
  const blob = NodePath.join(
    a.folder,
    files.find((n) => n.endsWith(".blob"))!,
  );
  const content = await NodeFSP.readFile(blob);
  const alias = NodePath.join(t.folder, "linked-blob");
  await NodeFSP.link(blob, alias);
  await expect(first.io.read(first.io.list("chat")[0]!)).rejects.toThrow();
  await NodeFSP.unlink(alias);
  const other = await startPass(t.right, b);
  const entry = other.io.list("chat")[0]!;
  await NodeFSP.unlink(blob);
  await expect(other.io.read(entry)).rejects.toThrow();
  await NodeFSP.writeFile(blob, Buffer.concat([content, Buffer.from("changed")]));
  await expect(other.io.read(entry)).rejects.toThrow();
  await NodeFSP.writeFile(blob, content);
  expect(await other.io.read(entry)).toEqual({ text: "Private test content" });
  await other.finish();
  await unlinkDevice(t.right);
  expect(await binding(t.right)).toBeNull();
  const reconnected = await connect(t.right, { ...t.cfg, mode: "join", code: a.secret });
  expect(reconnected.device).toBe(b.device);
  expect((await startPass(t.right, reconnected)).io.list("chat")).toHaveLength(1);
});
it("retains both offline edits and converges when a new version supersedes both", async () => {
  await using t = await setup();
  const a = await connect(t.left, t.cfg);
  const b = await connect(t.right, { ...t.cfg, mode: "join", code: a.secret });
  const first = await startPass(t.left, a);
  await first.io.put("chat", "one", "shared", []);
  await first.finish();
  const left = await startPass(t.left, a);
  const right = await startPass(t.right, b);
  await left.io.put("chat", "one", "left", left.io.list("chat"));
  await right.io.put("chat", "one", "right", right.io.list("chat"));
  await Promise.all([left.finish(), right.finish()]);
  const next = await startPass(t.left, a);
  const both = next.io.list("chat");
  expect(both).toHaveLength(2);
  expect((await Promise.all(both.map(next.io.read))).sort()).toEqual(["left", "right"]);
  await next.io.put("chat", "one", "resolved", both);
  await next.finish();
  const again = await startPass(t.right, b);
  expect(again.io.list("chat")).toHaveLength(1);
  expect(await again.io.read(again.io.list("chat")[0]!)).toBe("resolved");
});
it.effect(
  "restricts pairing to the desktop owner and applies dashboard edits to the other profile without copying local scratch text",
  () =>
    Effect.gen(function* () {
      const t = yield* Effect.acquireDisposable(Effect.promise(setup));
      const owner = (dir: string, subject = "desktop-bootstrap") =>
        createDeviceHandler(subject, dir, NodePath.join(dir, "codex"), () => Effect.succeed([]));
      const a = owner(t.left);
      const b = owner(t.right);
      const config = { ...t.cfg, action: "configure" as const, skills: false };
      const { code } = yield* a(config);
      expect(code).toHaveLength(43);
      expect((yield* a({ action: "status", profile })).code).toBeUndefined();
      expect((yield* a({ action: "status", profile: "2".repeat(64) })).status).toBe("other");
      const denied = yield* Effect.flip(
        owner(t.left, "one-time-token")({ action: "key", profile }),
      );
      expect(denied.detail).toMatch(/local desktop/);
      yield* b({ ...config, mode: "join", code: code! });
      const request = { action: "run" as const, profile, dashboard: "" };
      const updated = JSON.stringify({
        current: "home",
        landing: false,
        library: [],
        boards: [
          {
            name: "Lab",
            id: "home",
            project: null,
            memo: "Local paper notes",
            progress: [],
            cards: [{ id: "tools", wide: false }],
          },
        ],
      });
      yield* a({ ...request, dashboard: updated });
      yield* b({ action: "pause", profile });
      expect((yield* b(request)).status).toBe("paused");
      yield* b({ action: "resume", profile });
      const received = yield* b(request);
      expect(received.dashboard).toContain("Lab");
      expect(received.dashboard).not.toContain("Local paper notes");
      const repeated = yield* b({ ...request, dashboard: received.dashboard! });
      expect(repeated.dashboard).toBeUndefined();
      expect((yield* a({ ...request, dashboard: updated })).dashboard).toBeUndefined();
    }).pipe(Effect.scoped),
);
