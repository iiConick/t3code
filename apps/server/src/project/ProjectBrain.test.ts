// oxlint-disable effecttsgo/node-builtin-import -- These fixtures exercise actual filesystem links, external writes and unavailable volumes.
import { expect, it } from "@effect/vitest";
import { ProjectId, ProviderInstanceId, ThreadId, type BrainLibrary } from "@t3tools/contracts";
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeOS from "node:os";
import { checkNotePath, projectBrainFiles } from "./brainFiles.ts";
import { historyPage, reviewContext, validateSuggestions } from "./ProjectBrain.ts";

it("pages searchable source text without exposing internal context or splitting Unicode characters", () => {
  const long = "x".repeat(11_999) + "🎧 MIX" + "z".repeat(20_000);
  const source = [
    {
      role: "user",
      createdAt: "",
      text: "<codex_internal_context>private</codex_internal_context>",
    },
    { role: "user", createdAt: "", text: "Mix" },
    ...Array.from({ length: 9 }, (_e, i) => ({
      role: "assistant" as const,
      createdAt: "",
      text: "Track " + i,
    })),
    { role: "assistant", createdAt: "", text: long },
  ] as const;
  const filtered = historyPage({ query: "mix", role: "assistant", page: 0 }, source);
  expect(filtered).toMatchObject({ total: 11, matches: 1, pages: 1 });
  expect(filtered.messages.map((m) => m.text).join("")).toBe(long);
  expect(filtered.messages[0]?.text.endsWith("🎧")).toBe(true);
  expect(historyPage({ query: "", role: "all", page: 0 }, source).messages).toHaveLength(8);
  expect(historyPage({ query: "", role: "all", page: 500 }, source)).toMatchObject({
    page: 1,
    pages: 2,
  });
  expect(historyPage({ query: "private", role: "all", page: 0 }, source).messages).toEqual([]);
});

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

const id = "afa5e61a-422a-43db-87bb-a8d9449848bb";
const step = { title: "Check export", thread: "", phase: "ready", task: "Review mono export" };
const mission = { id, goal: "Release readiness", steps: [step] };
const share = { action: "missionSave", projectId, mission } as const;

it("stores only consented mission fields in the local project and serializes updates", async () => {
  await fixture(async (state, store) => {
    const list = { action: "missionList", projectId } as const;
    expect(await store.missions(list)).toEqual([]);
    expect(await NodeFSP.readdir(state)).toEqual([]);
    const run = { ...step, phase: "running", thread: "chat", task: "", privateText: "never" };
    const [first, second] = await Promise.all([
      store.missions(share),
      projectBrainFiles(state, projectId).missions({
        ...share,
        mission: { ...mission, steps: [run] },
      }),
    ]);
    expect(first).toEqual([{ id, goal: mission.goal, updated: expect.any(String) }]);
    expect(await store.missions(list)).toEqual(second);
    const other = ProjectId.make("other");
    expect(await projectBrainFiles(state, other).missions({ ...list, projectId: other })).toEqual(
      [],
    );
    expect(await NodeFSP.readdir(state)).toEqual(["studio-missions"]);
    const digest = NodeCrypto.createHash("sha256").update(projectId).digest("hex").slice(0, 20);
    const file = NodePath.join(state, "studio-missions", digest, id + ".json");
    expect(JSON.parse(await NodeFSP.readFile(file, "utf8"))).toEqual({
      projectId,
      id,
      goal: mission.goal,
      updated: second[0]?.updated,
      steps: [{ ...step, thread: "chat", phase: "running", task: "" }],
    });
    expect(await store.missions({ action: "missionRemove", projectId, id })).toEqual([]);
    await expect(NodeFSP.stat(file)).rejects.toMatchObject({ code: "ENOENT" });
  });
});

it("rejects unsafe IDs, oversized or blocked instructions and linked mission files", async () => {
  await fixture(async (state, store) => {
    await expect(
      store.missions({ action: "missionRemove", projectId, id: "../escape" }),
    ).rejects.toThrow(/Invalid/);
    await expect(store.missions({ ...share, projectId: ProjectId.make("other") })).rejects.toThrow(
      /Invalid/,
    );
    for (const bad of [
      { ...step, task: "x".repeat(8001) },
      { ...step, thread: "running" },
      { ...step, phase: "blocked" },
    ]) {
      await expect(
        store.missions({ ...share, mission: { ...mission, steps: [bad] } }),
      ).rejects.toThrow();
    }
    await expect(
      store.missions({
        ...share,
        mission: { ...mission, steps: Array.from({ length: 14 }, () => step) },
      }),
    ).rejects.toThrow();
    expect(await NodeFSP.readdir(state)).toEqual([]);
    await store.missions(share);
    const digest = NodeCrypto.createHash("sha256").update(projectId).digest("hex").slice(0, 20);
    const file = NodePath.join(state, "studio-missions", digest, id + ".json");
    const linked = NodePath.join(state, "linked");
    await NodeFSP.link(file, linked);
    await expect(store.missions(share)).rejects.toThrow(/linked/);
    await expect(store.missions({ action: "missionRemove", projectId, id })).rejects.toThrow(
      /linked/,
    );
    expect(await NodeFSP.readFile(linked, "utf8")).toContain(step.task);
  });
});

const layout = {
  version: 1,
  boards: [
    {
      format: "t3-dashboard",
      version: 1,
      name: "Daily",
      theme: "engineering",
      cards: [{ widget: "attention", wide: true }],
    },
  ],
  addons: [
    { kind: "checklist", name: "Prepare", description: "Check the work.", content: "Build\nTest" },
  ],
  workflows: [
    {
      goal: "Verify",
      steps: [
        { title: "Check", brief: "Read the change.", isolated: true, after: [] },
        { title: "Explain", brief: "Report the findings.", isolated: false, after: [0] },
      ],
    },
  ],
} as const;
const projectSkill = {
  name: "review",
  scope: "project",
  instructions: "Check the evidence.",
  description: "Review this change.",
} as const;
const personalSkill = { ...projectSkill, scope: "personal" } as const;
const publish = {
  action: "syncPublish",
  label: "Coding kit",
  skills: [projectSkill, personalSkill],
  data: JSON.stringify(layout),
} as const;
async function connected(state: string, store: ReturnType<typeof projectBrainFiles>) {
  const folder = NodePath.join(state, "Private");
  await NodeFSP.mkdir(folder);
  return store.update({
    action: "connect",
    projectId,
    version: "",
    copy: false,
    connection: { folder, kind: "onedrive" },
  });
}

it("shares only approved revisions with named projects and keeps pins and private notes separate", async () => {
  await fixture(async (state, owner) => {
    const folder = NodePath.join(state, "Notebook");
    await NodeFSP.mkdir(NodePath.join(folder, "Notes"), { recursive: true });
    await NodeFSP.writeFile(NodePath.join(folder, "README.md"), "# T3 project memory");
    const readerId = ProjectId.make("reader");
    const reader = projectBrainFiles(state, readerId);
    const unrelated = projectBrainFiles(state, "unrelated");
    const connection = { kind: "folder", existing: true, folder } as const;
    const mount = { projectId, action: "connect", version: "", connection, copy: false } as const;
    const first = await owner.update(mount);
    await NodeFSP.writeFile(
      NodePath.join(state, "second-brain", "sharing.json"),
      JSON.stringify({
        owner: projectId,
        folder,
        readers: [{ projectId: readerId, title: "Reader" }],
      }),
    );
    const personal = await owner.update({ ...edit, body: "Private", version: first.version });
    expect(personal.shareTargets).toEqual(["Reader"]);
    const shared = { ...edit, pinned: false, path: "Tips.md", body: "Review", share: true };
    const result = await owner.update({ ...shared, version: personal.version });
    expect((await reader.load()).sharedNotes?.map((item) => item.body)).toEqual(["Review"]);
    expect((await reader.load()).notes).toEqual([]);
    expect((await reader.status(true)).pinned).toEqual([]);
    expect((await unrelated.load()).sharedNotes).toBeUndefined();
    await expect(reader.update({ ...mount, projectId: readerId })).rejects.toThrow(/own project/);
    await expect(reader.update({ ...shared, projectId: readerId })).rejects.toThrow(/Sharing/);
    const path = NodePath.join(folder, "Notes", shared.path);
    await NodeFSP.writeFile(path, "Unapproved");
    expect((await reader.load()).sharedNotes).toEqual([]);
    await NodeFSP.writeFile(path, shared.body);
    const revision = result.sharedRevisions![0]!.revision;
    const revoked = await owner.update({
      ...shared,
      version: result.version,
      revision,
      share: false,
    });
    expect((await reader.load()).sharedNotes ?? []).toEqual([]);
    const approved = await owner.update({ ...shared, version: revoked.version, revision });
    await owner.update({
      projectId,
      action: "archive",
      path: shared.path,
      version: approved.version,
      revision,
    });
    expect((await reader.load()).sharedNotes ?? []).toEqual([]);
    expect((await owner.load()).sharedRevisions).toEqual([]);
  });
});

it("previews a private snapshot across projects on two hosts, adding selected skills once", async () => {
  await fixture(async (state, source) => {
    const { root, version } = await connected(state, source);
    const dest = NodePath.join(state, "destination");
    await NodeFSP.mkdir(dest);
    const roots = { project: dest, personal: NodePath.join(dest, ".codex") };
    const receiverId = ProjectId.make("another-device");
    const receiver = projectBrainFiles(dest, receiverId);
    const received = await receiver.update({
      action: "connect",
      projectId: receiverId,
      version: "",
      copy: false,
      connection: { folder: root, kind: "onedrive", existing: true },
    });
    const first = await source.sync({ ...publish, version, projectId }, roots);
    if (first.action !== "sync") throw new Error("Missing list");
    const item = first.snapshots[0]!;
    expect(item).toMatchObject({ skillCount: 2, label: "Coding kit", hasData: true });
    expect(await receiver.sync({ action: "syncList", projectId: receiverId }, roots)).toEqual(
      first,
    );
    const target = {
      id: item.id,
      revision: item.revision,
      projectId: receiverId,
      version: received.version,
    };
    const opened = await receiver.sync({ ...target, action: "syncOpen" }, roots);
    if (opened.action !== "snapshot") throw new Error("Missing snapshot");
    expect(JSON.parse(opened.data)).toEqual(layout);
    expect(opened.skills).toEqual(publish.skills);
    expect(await receiver.load()).toEqual(received);
    expect(await NodeFSP.readdir(dest)).toEqual(["second-brain"]);
    const install = {
      ...target,
      action: "syncInstall",
      selected: [{ name: projectSkill.name, scope: projectSkill.scope }],
    } as const;
    expect(await receiver.sync(install, roots)).toEqual({
      action: "syncInstall",
      added: 1,
      skipped: 0,
    });
    const path = NodePath.join(dest, ".agents", "skills", projectSkill.name, "SKILL.md");
    expect(await NodeFSP.readFile(path, "utf8")).toContain(projectSkill.instructions);
    expect(await receiver.sync({ action: "syncSkills", projectId: receiverId }, roots)).toEqual({
      action: "syncSkills",
      skills: [projectSkill],
      skipped: 0,
    });
    await NodeFSP.writeFile(path, "Local edits");
    expect(await receiver.sync(install, roots)).toEqual({
      action: "syncInstall",
      added: 0,
      skipped: 1,
    });
    expect(await NodeFSP.readFile(path, "utf8")).toBe("Local edits");
    await expect(NodeFSP.stat(roots.personal)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(
      receiver.sync({ ...install, selected: [{ scope: "personal", name: "other" }] }, roots),
    ).rejects.toThrow(/Select/);
    await expect(receiver.sync({ ...install, version: "stale" }, roots)).rejects.toThrow(/changed/);
    const file = NodePath.join(root, "Snapshots", item.id + ".json");
    const contents = await NodeFSP.readFile(file, "utf8");
    expect(contents).not.toContain(state);
    expect(contents).not.toContain(projectId);
    await NodeFSP.writeFile(file, contents.replace("Coding kit", "Changed kit"));
    await expect(receiver.sync(install, roots)).rejects.toThrow(/changed/);
    await expect(receiver.sync({ ...target, action: "syncRemove" }, roots)).rejects.toThrow(
      /changed/,
    );
    const list = await receiver.sync({ action: "syncList", projectId: receiverId }, roots);
    if (list.action !== "sync") throw new Error("Missing list");
    expect(
      await receiver.sync(
        { ...target, action: "syncRemove", revision: list.snapshots[0]!.revision },
        roots,
      ),
    ).toEqual({ action: "sync", snapshots: [], skipped: 0 });
    expect(await NodeFSP.readFile(path, "utf8")).toBe("Local edits");
  });
});

it("shares only simple skill files and never installs into a folder containing scripts", async () => {
  await fixture(async (state, store) => {
    const roots = { project: state, personal: NodePath.join(state, ".codex") };
    const { root, version } = await connected(state, store);
    const make = async (name: string, body: string, extra = "") => {
      const directory = NodePath.join(state, ".agents", "skills", name);
      await NodeFSP.mkdir(directory, { recursive: true });
      await NodeFSP.writeFile(
        NodePath.join(directory, "SKILL.md"),
        "---\nname: " + name + "\ndescription: Review a mix.\n" + extra + "---\n\n" + body + "\n",
      );
      return directory;
    };
    await make("restricted", "Check levels.", "allowed-tools: Read\n");
    await make("private", "OPENAI_API_KEY=" + "x".repeat(20));
    const bundle = await make("bundle", "Use the included tool.");
    await NodeFSP.mkdir(NodePath.join(bundle, "scripts"));
    await make("mix", "Check levels.");
    expect(await store.sync({ action: "syncSkills", projectId }, roots)).toEqual({
      action: "syncSkills",
      skills: [
        {
          name: "mix",
          scope: "project",
          description: "Review a mix.",
          instructions: "Check levels.",
        },
      ],
      skipped: 3,
    });
    const send = { ...publish, projectId, version, data: "", skills: [projectSkill] };
    const result = await store.sync(send, roots);
    if (result.action !== "sync") throw new Error("Missing snapshot");
    const { id, revision, hasData } = result.snapshots[0]!;
    expect(hasData).toBe(false);
    const target = NodePath.join(state, ".agents", "skills", projectSkill.name);
    await NodeFSP.mkdir(NodePath.join(target, "scripts"), { recursive: true });
    expect(
      await store.sync(
        { action: "syncInstall", projectId, version, id, revision, selected: [projectSkill] },
        roots,
      ),
    ).toEqual({ action: "syncInstall", added: 0, skipped: 1 });
    expect(await NodeFSP.readdir(target)).toEqual(["scripts"]);
    await NodeFSP.writeFile(NodePath.join(root, "README.md"), "# Different folder");
    await expect(store.sync(send, roots)).rejects.toThrow(/README/);
  });
});

it("rejects private fields, credentials, invalid workflows and linked snapshot folders", async () => {
  await fixture(async (state, store) => {
    const roots = { project: state, personal: NodePath.join(state, ".codex") };
    await expect(store.sync({ action: "syncList", projectId }, roots)).rejects.toThrow(/Connect/);
    const { root, version } = await connected(state, store);
    const send = { ...publish, projectId, version };
    for (const data of [
      { ...layout, projectId: "local" },
      { ...layout, boards: [{ ...layout.boards[0], memo: "private memo" }] },
      {
        ...layout,
        boards: [
          { ...layout.boards[0], cards: [{ widget: "attention", wide: true, thread: "private" }] },
        ],
      },
      {
        ...layout,
        workflows: [{ goal: "Hello", steps: [{ ...layout.workflows[0].steps[0], after: [0] }] }],
      },
      { ...layout, workflows: [{ ...layout.workflows[0], goal: "apiKey=" + "a".repeat(16) }] },
    ])
      await expect(store.sync({ ...send, data: JSON.stringify(data) }, roots)).rejects.toThrow();
    await expect(
      store.sync({ ...send, skills: [{ ...projectSkill, name: "../private" }] }, roots),
    ).rejects.toThrow();
    await expect(
      store.sync(
        { ...send, skills: [{ ...projectSkill, instructions: "Bearer " + "x".repeat(48) }] },
        roots,
      ),
    ).rejects.toThrow(/credential/);
    await expect(
      store.sync({ ...send, skills: [projectSkill, projectSkill] }, roots),
    ).rejects.toThrow(/once/);
    await expect(store.sync({ ...send, data: "💡".repeat(260000) }, roots)).rejects.toThrow(/1 MB/);
    expect(await NodeFSP.readdir(root)).toEqual(expect.arrayContaining(["Notes", "README.md"]));
    await expect(NodeFSP.stat(NodePath.join(root, "Snapshots"))).rejects.toMatchObject({
      code: "ENOENT",
    });
    const outside = NodePath.join(state, "outside");
    await NodeFSP.mkdir(outside);
    await NodeFSP.symlink(outside, NodePath.join(root, "Snapshots"), "junction");
    await expect(store.sync(send, roots)).rejects.toThrow(/link/);
    expect(await NodeFSP.readdir(outside)).toEqual([]);
  });
});

it("keeps simultaneous snapshots distinct and ignores malformed or linked local files", async () => {
  await fixture(async (state, store) => {
    const roots = { project: state, personal: NodePath.join(state, ".codex") };
    const { root, version } = await connected(state, store);
    const send = { ...publish, projectId, version };
    const [, result] = await Promise.all([
      store.sync(send, roots),
      store.sync({ ...send, skills: [] }, roots),
    ]);
    if (result.action !== "sync") throw new Error("Missing summaries");
    expect(new Set(result.snapshots.map((s) => s.id)).size).toBe(2);
    const folder = NodePath.join(root, "Snapshots");
    const first = result.snapshots[0]!;
    await NodeFSP.link(NodePath.join(folder, first.id + ".json"), NodePath.join(state, "outside"));
    await NodeFSP.writeFile(NodePath.join(folder, "wrong-id.json"), "{}");
    expect(await store.sync({ action: "syncList", projectId }, roots)).toEqual({
      action: "sync",
      snapshots: [result.snapshots[1]],
      skipped: 2,
    });
    await expect(
      store.sync(
        { action: "syncRemove", id: first.id, projectId, version, revision: first.revision },
        roots,
      ),
    ).rejects.toThrow(/linked/);
    await expect(
      store.sync(
        { action: "syncOpen", id: "..", projectId, version, revision: first.revision },
        roots,
      ),
    ).rejects.toThrow(/Invalid/);
  });
});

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
