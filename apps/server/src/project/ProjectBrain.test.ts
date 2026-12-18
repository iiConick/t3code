// oxlint-disable effecttsgo/node-builtin-import -- These fixtures exercise actual filesystem links, external writes and unavailable volumes.
import { expect, it } from "@effect/vitest";
import { ProjectId, ProviderInstanceId, ThreadId, type BrainLibrary } from "@t3tools/contracts";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeOS from "node:os";
import { checkNotePath, projectBrainFiles } from "./brainFiles.ts";
import { reviewContext, validateSuggestions } from "./ProjectBrain.ts";

const projectId = ProjectId.make("demosynth");
const threadId = ThreadId.make("chat");
const edit = {
  action: "save",
  projectId,
  version: "",
  path: "Decisions/音楽.md",
  body: "# Audio\nUse 48 kHz.",
  pinned: true,
  revision: null,
} as const;
const review = {
  action: "review",
  projectId,
  version: "",
  threadId,
  useChat: true,
  useTray: true,
  modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "test" },
  guidance: "",
} as const;
const clip = {
  kind: "clip",
  id: "first-clip",
  label: "Excerpt",
  text: "Private clip",
  source: threadId,
  enabled: true,
} as const;
const tray = { items: [clip], collections: [{ name: "Launch", items: [clip] }] };
async function fixture(
  run: (state: string, store: ReturnType<typeof projectBrainFiles>) => Promise<void>,
) {
  const state = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t3-brain-"));
  try {
    await run(state, projectBrainFiles(state, projectId));
  } finally {
    await NodeFSP.rm(state, { recursive: true, force: true });
  }
}

it("serializes captures without loading an offline mount and de-duplicates the same excerpt", async () => {
  await fixture(async (state, store) => {
    const mount = NodePath.join(state, "offline");
    await NodeFSP.mkdir(mount);
    await store.update({
      action: "connect",
      projectId,
      connection: { kind: "onedrive", folder: mount },
      copy: false,
      version: "",
    });
    await NodeFSP.rename(mount, mount + ".missing");
    const result = await Promise.all([
      store.append(clip),
      store.append({ ...clip, id: "new", text: "More" }),
      store.append(clip),
    ]);
    expect(result).toEqual([
      { duplicate: false, count: 1 },
      { duplicate: false, count: 2 },
      { duplicate: true, count: 2 },
    ]);
    expect((await store.status(false)).itemCount).toBe(2);
    expect((await store.load()).unavailable).toBeTruthy();
  });
});

it("keeps pins and collections across chats, isolates projects, and detects external changes", async () => {
  await fixture(async (state, store) => {
    expect((await store.load()).notes).toEqual([]);
    expect(await NodeFSP.readdir(state)).toEqual([]);
    const saved = await store.update(edit);
    const next = await store.update({ action: "tray", projectId, version: saved.version, tray });
    const secondChat = projectBrainFiles(state, projectId);
    expect((await secondChat.load()).tray).toEqual(tray);
    expect((await projectBrainFiles(state, "other").load()).notes).toEqual([]);
    expect((await secondChat.status(false)).pinned).toHaveLength(0);
    expect((await secondChat.status(true)).pinned).toEqual(saved.notes);
    await expect(
      secondChat.update({ action: "tray", projectId, version: saved.version, tray }),
    ).rejects.toThrow(/changed/);
    const location = NodePath.join(saved.root, "Notes", edit.path);
    await NodeFSP.writeFile(location, "Changed outside T3");
    expect(await secondChat.status(true)).toEqual({ itemCount: 1, pinned: [], stale: 1 });
    await expect(
      store.update({ ...edit, version: next.version, revision: saved.notes[0]!.revision }),
    ).rejects.toThrow(/changed/);
    expect(await NodeFSP.readFile(location, "utf8")).toBe("Changed outside T3");
    const loaded = await store.load();
    const archived = await store.update({
      action: "archive",
      projectId,
      path: edit.path,
      version: loaded.version,
      revision: loaded.notes[0]!.revision,
    });
    expect(archived.archive).toEqual([edit.path]);
    expect(archived.pins).toEqual([]);
    expect(archived.notes).toEqual([]);
    const restored = await store.update({
      action: "restore",
      projectId,
      path: edit.path,
      version: archived.version,
    });
    expect(restored.notes).toEqual([expect.objectContaining({ body: "Changed outside T3" })]);
  });
});
it("reconnects a synced notebook from another T3 installation without sharing private tray data", async () => {
  await fixture(async (state, store) => {
    const folder = NodePath.join(state, "My Drive");
    await NodeFSP.mkdir(folder);
    const local = await store.update(edit);
    const connect = {
      action: "connect",
      projectId,
      version: local.version,
      connection: { kind: "google-drive", folder },
      copy: true,
    } as const;
    const cloud = await store.update(connect);
    await store.append(clip);
    const second = projectBrainFiles(state, "project-on-laptop");
    const pick = {
      ...connect,
      copy: false,
      version: "",
      connection: { ...connect.connection, existing: true },
    };
    await expect(second.update(pick)).rejects.toThrow(/README.md/);
    const attached = await second.update({
      ...pick,
      connection: { ...pick.connection, folder: cloud.root },
    });
    expect(attached.notes[0]!.body).toBe(edit.body);
    expect(attached.tray.items).toHaveLength(0);
    expect(attached.pins).toEqual([]);
    await second.update({
      ...edit,
      version: attached.version,
      body: "Synced externally",
      revision: attached.notes[0]!.revision,
      pinned: false,
    });
    expect((await store.load()).notes[0]?.body).toBe("Synced externally");
    expect((await store.status(true)).stale).toBe(1);
    const back = await store.update({
      ...connect,
      version: (await store.load()).version,
      copy: false,
      connection: local.connection,
    });
    expect(back.recent?.[0]?.folder).toBe(folder);
    const forgotten = await store.update({
      projectId,
      version: back.version,
      action: "forget",
      folder,
    });
    expect(forgotten.recent).toEqual([]);
    expect((await second.load()).notes).toHaveLength(1);
  });
});

it("moves notes and retargets live links and pins without overwriting another file", async () => {
  await fixture(async (_state, store) => {
    const { version, notes } = await store.update(edit);
    const items = [{ kind: "note", path: edit.path, enabled: true }] as const;
    const cur = await store.update({
      action: "tray",
      projectId,
      version,
      tray: { items, collections: [{ name: "Music", items }] },
    });
    const moved = await store.update({
      ...edit,
      version: cur.version,
      previousPath: edit.path,
      path: "Audio/Playback.md",
      revision: notes[0]!.revision,
    });
    expect(moved.notes.map((note) => note.path)).toEqual(["Audio/Playback.md"]);
    expect(moved.tray.items[0]).toEqual({ ...items[0], path: "Audio/Playback.md" });
    expect(moved.tray.collections[0]?.items).toEqual(moved.tray.items);
    expect((await store.status(true)).pinned).toEqual(moved.notes);
    const created = await store.update({ ...edit, version: moved.version, pinned: false });
    await expect(
      store.update({
        ...edit,
        version: created.version,
        previousPath: "Audio/Playback.md",
        revision: notes[0]!.revision,
      }),
    ).rejects.toThrow(/exists/);
    expect((await store.load()).notes).toHaveLength(2);
  });
});

it("copies active notes only by opt-in and survives conflicts, missing mounts and reconnects", async () => {
  await fixture(async (state, store) => {
    const saved = await store.update(edit);
    const local = await store.update({ action: "tray", projectId, version: saved.version, tray });
    const folder = NodePath.join(state, "Drive");
    await NodeFSP.mkdir(folder);
    const connect = {
      action: "connect",
      projectId,
      version: local.version,
      connection: { kind: "google-drive", folder },
      copy: true,
    } as const;
    const cloud = await store.update(connect);
    expect(cloud.notes[0]?.body).toEqual(edit.body);
    expect(cloud.root.startsWith(folder)).toBe(true);
    expect(await NodeFSP.readdir(cloud.root)).toEqual(
      expect.arrayContaining(["Notes", "README.md"]),
    );
    expect(await NodeFSP.readdir(cloud.root)).not.toContain("settings.json");
    await NodeFSP.writeFile(NodePath.join(cloud.root, "Notes", edit.path), "Synced changes");
    expect((await store.load()).notes[0]?.body).toBe("Synced changes");
    const disconnect = { ...connect, version: cloud.version, connection: local.connection };
    await expect(store.update(disconnect)).rejects.toThrow(/different note/);
    await NodeFSP.rename(folder, folder + "-offline");
    expect((await store.load()).unavailable).toBeTruthy();
    const back = await store.update({ ...disconnect, copy: false });
    expect(back.notes[0]?.body).toBe(edit.body);
    expect(back.tray).toEqual(tray);
    expect(back.pins).toEqual([]);
    await NodeFSP.rename(folder + "-offline", folder);
    const reconnected = await store.update({ ...connect, version: back.version, copy: false });
    expect(reconnected.notes[0]?.body).toBe("Synced changes");
  });
});
it("refuses to silently displace notes at the active library limit and allows archiving to free space", async () => {
  await fixture(async (_state, store) => {
    const saved = await store.update(edit);
    const dir = NodePath.join(saved.root, "Notes");
    for (let i = 0; i < 20; i++)
      await NodeFSP.writeFile(NodePath.join(dir, i + ".md"), "a".repeat(48_000));
    const extra = {
      ...edit,
      pinned: false,
      version: saved.version,
      path: "New.md",
      body: "b".repeat(47_000),
    };
    await expect(store.update(extra)).rejects.toThrow(/Archive some notes/);
    expect(await NodeFSP.readdir(dir)).not.toContain("New.md");
    const full = await store.load();
    const first = full.notes.find((n) => n.path === "0.md")!;
    const archived = await store.update({
      action: "archive",
      projectId,
      version: full.version,
      path: first.path,
      revision: first.revision,
    });
    const next = await store.update({ ...extra, version: archived.version });
    expect(next.notes.some((n) => n.path === extra.path)).toBe(true);
    await expect(
      store.update({ action: "restore", projectId, version: next.version, path: first.path }),
    ).rejects.toThrow(/Archive some notes/);
    expect((await store.load()).archive).toEqual(["0.md"]);
  });
});

it("rejects traversal, linked files, oversized pins and concurrent overwrites", async () => {
  for (const path of [
    "../a.md",
    "/a.md",
    "e:\\a.md",
    "a/./b.md",
    "a//b.md",
    "CON.md",
    "x.md:stream",
    "a.md/../x.md",
    "a.txt",
    ".a.md",
  ])
    expect(() => checkNotePath(path)).toThrow();
  await fixture(async (state, store) => {
    const outcomes = await Promise.allSettled([store.update(edit), store.update(edit)]);
    expect(outcomes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const saved = await store.load();
    await expect(store.update({ ...edit, version: saved.version })).rejects.toThrow(/exists/);
    await expect(
      store.update({ ...edit, path: "huge.md", body: "a".repeat(16100), version: saved.version }),
    ).rejects.toThrow(/16,000/);
    const outside = NodePath.join(state, "outside");
    await NodeFSP.mkdir(outside);
    await NodeFSP.writeFile(NodePath.join(outside, "secret.md"), "outside");
    const dir = NodePath.join(saved.root, "Notes");
    await NodeFSP.symlink(outside, NodePath.join(dir, "escape"), "junction");
    await NodeFSP.link(NodePath.join(outside, "secret.md"), NodePath.join(dir, "other.md"));
    expect((await store.load()).notes).toHaveLength(1);
    await expect(
      store.update({ ...edit, version: saved.version, path: "escape/new.md" }),
    ).rejects.toThrow(/link/);
    await expect(
      store.update({ ...edit, version: saved.version, path: "other.md" }),
    ).rejects.toThrow(/linked/);
    expect(await NodeFSP.readdir(outside)).toEqual(["secret.md"]);
  });
});
it("gives the librarian only opted-in sources and binds proposals to the versions it actually saw", async () => {
  await fixture(async (_state, store) => {
    const saved = await store.update(edit);
    const library: BrainLibrary = {
      ...saved,
      tray,
      notes: [
        ...saved.notes,
        { ...saved.notes[0]!, path: "Large.md", body: "b".repeat(47000) },
        { ...saved.notes[0]!, path: "Last.md", body: "c".repeat(45000) },
      ],
    };
    const line = {
      role: "user",
      text: "Keep this",
      streaming: false,
    } as const;
    const lines = [line, { ...line, text: "Omit unfinished", streaming: true }];
    const notes = library.notes.map(({ path, revision }) => ({ path, revision }));
    const { prompt, editable } = reviewContext({ ...review, notes }, "DemoSynth", library, lines);
    expect(prompt).toContain("Keep this");
    expect(prompt).not.toContain("Omit unfinished");
    expect(prompt).toContain(clip.text);
    const limited = reviewContext(
      { ...review, notes: [], useChat: false, useTray: false },
      "T",
      library,
      lines,
    );
    expect(limited.prompt).not.toContain("Keep this");
    expect(limited.prompt).not.toContain(clip.text);
    expect(limited.prompt).not.toContain(edit.path);
    expect(limited.prompt).not.toContain(edit.body);
    expect(limited.editable.size).toBe(0);
    const chosen = reviewContext({ ...review, notes: notes.slice(0, 1) }, "T", library, lines);
    expect(chosen.prompt).toContain(edit.path);
    expect(chosen.prompt).not.toContain("Large.md");
    expect(() =>
      reviewContext(
        { ...review, notes: [{ path: edit.path, revision: "old" }] },
        "T",
        library,
        lines,
      ),
    ).toThrow(/selected note changed/);
    const change = { previousPath: "", path: edit.path, body: "Updated", reason: "Agreed" };
    const result = (path: string) =>
      validateSuggestions({ summary: "Review", changes: [{ ...change, path }] }, library, editable);
    expect(result(edit.path).proposals[0]?.revision).toEqual(saved.notes[0]?.revision);
    expect(result("Other.md").proposals[0]?.revision).toBeNull();
    expect(() => result("Last.md")).toThrow(/ambiguous/);
    expect(() => result("../escape.md")).toThrow();
    const move = (path: string) =>
      validateSuggestions(
        {
          summary: "Organize",
          changes: [{ ...change, path, previousPath: edit.path }],
        },
        library,
        editable,
      );
    expect(move("Audio/Playback.md").proposals[0]?.previousPath).toBe(edit.path);
    expect(() => move("Large.md")).toThrow(/ambiguous/);
  });
});
