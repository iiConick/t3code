// oxlint-disable effecttsgo/node-builtin-import -- Synthetic hosts use real skill directories, exclusive file creation and Windows-compatible junctions.
import { expect, it } from "@effect/vitest";
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { syncDeviceSkills } from "./deviceSkills.ts";
import { connect, startPass, type DeviceIO, type Head, type Binding } from "./deviceStore.ts";
import { openSkill, saveSkill } from "./skillFiles.ts";

const name = "check-claims";
const template = {
  name,
  action: "save",
  scope: "project",
  description: "Verify claims.",
  revision: null,
} as const;
function workspace(root: string) {
  let heads: Head[] = [];
  const bodies = new Map<string, unknown>();
  let publications = 0;
  async function host(device: string, projectKey = "paper") {
    const project = NodePath.join(root, device);
    await NodeFSP.mkdir(project);
    const personal = NodePath.join(project, "home");
    const roots = { project, personal };
    const warnings: string[] = [];
    const io: DeviceIO = {
      device,
      space: "sample",
      stateDir: project,
      local: {},
      list: (kind) => heads.filter((head) => head.kind === kind),
      read: async (head) => bodies.get(head.hash),
      put: async (kind, key, body, parents) => {
        const hash = NodeCrypto.createHash("sha256").update(JSON.stringify(body)).digest("hex");
        const head = { kind, key, hash, device, stamp: String(++publications) };
        heads = heads.filter((item) => !parents.includes(item));
        heads.push(head);
        bodies.set(hash, body);
        return head;
      },
      skip: (reason) => {
        warnings.push(reason);
      },
    };
    const sync = () =>
      syncDeviceSkills(io, [{ root: project, personal, key: projectKey }], personal);
    const read = () => openSkill(roots, "project", name);
    const edit = async (instructions: string) => {
      const { revision } = await read();
      return saveSkill(roots, { ...template, revision, instructions });
    };
    const create = (instructions: string) => saveSkill(roots, { ...template, instructions });
    const dir = NodePath.join(project, ".agents", "skills", name);
    return { io, roots, project, personal, sync, read, edit, create, dir, warnings };
  }
  return { host, count: () => publications };
}
async function hosts(cleanup: (f: () => Promise<void>) => void) {
  const root = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "device-skills-"));
  cleanup(() => NodeFSP.rm(root, { recursive: true, force: true }));
  const shared = workspace(root);
  return { ...shared, a: await shared.host("a"), b: await shared.host("b") };
}

it("syncs Markdown skills bidirectionally, isolates projects and never republishes unchanged skills", async ({
  onTestFinished,
}) => {
  const { a, b, host, count } = await hosts(onTestFinished);
  const c = await host("c", "music");
  await a.create("Local instructions.");
  await saveSkill(a.roots, { ...template, scope: "personal", instructions: "Across projects." });
  await a.sync();
  await b.sync();
  await c.sync();
  expect((await b.read()).instructions).toBe("Local instructions.");
  expect((await openSkill(c.roots, "personal", name)).instructions).toBe("Across projects.");
  await expect(c.read()).rejects.toThrow();
  expect(count()).toBe(2);
  await b.edit("Updated from B.");
  await b.sync();
  await a.sync();
  await b.sync();
  expect((await a.read()).instructions).toBe("Updated from B.");
  expect(count()).toBe(3);
  expect([...a.warnings, ...b.warnings, ...c.warnings]).toEqual([]);
});

it("keeps custom provider homes separate and supports personal skills with zero projects", async ({
  onTestFinished,
}) => {
  const { a, b, count } = await hosts(onTestFinished);
  const custom = (project: string) => NodePath.join(project, "provider");
  await saveSkill(
    { project: a.project, personal: custom(a.project) },
    { ...template, scope: "personal", instructions: "Provider only." },
  );
  await saveSkill(a.roots, { ...template, scope: "personal", instructions: "Default." });
  for (const device of [a, b]) {
    await syncDeviceSkills(device.io, [], device.personal);
    await syncDeviceSkills(
      device.io,
      [{ root: device.project, key: "sample", personal: custom(device.project) }],
      device.personal,
    );
  }
  expect((await openSkill(b.roots, "personal", name)).instructions).toBe("Default.");
  expect(
    (await openSkill({ ...b.roots, personal: custom(b.project) }, "personal", name)).instructions,
  ).toBe("Provider only.");
  expect(count()).toBe(2);
});

it("archives both divergent edits as inert files and only publishes after a new local edit", async ({
  onTestFinished,
}) => {
  const { a, b, count } = await hosts(onTestFinished);
  await a.create("Base.");
  await a.sync();
  await b.sync();
  await a.edit("A chose this.");
  await b.edit("B chose\n\nthis.");
  await a.sync();
  await b.sync();
  await b.sync();
  expect(count()).toBe(2);
  expect((await b.read()).instructions).toBe("B chose\n\nthis.");
  const path = NodePath.join(b.project, "skill-conflicts");
  const files = await NodeFSP.readdir(path);
  expect(files).toHaveLength(2);
  expect(files.every((file) => file.endsWith(".txt"))).toBe(true);
  const texts = await Promise.all(
    files.map((file) => NodeFSP.readFile(NodePath.join(path, file), "utf8")),
  );
  expect(texts.join("")).toContain("A chose this.");
  expect(texts.join("")).toContain("B chose\n\nthis.");
  expect(b.warnings.join(" ")).toContain("conflict");
  await b.edit("Merged version.");
  await b.sync();
  await a.sync();
  expect((await a.read()).instructions).toBe("Merged version.");
  expect(count()).toBe(3);
});

it("does not import simultaneous heads as active skills or follow a recovery junction", async ({
  onTestFinished,
}) => {
  const { a, b } = await hosts(onTestFinished);
  await a.create("First.");
  await a.sync();
  const first = a.io.list("skill")[0]!;
  await a.io.put(
    "skill",
    first.key,
    { scope: "project", name, description: template.description, instructions: "Second." },
    [],
  );
  await NodeFSP.symlink(a.project, NodePath.join(b.project, "skill-conflicts"), "junction");
  await b.sync();
  await expect(b.read()).rejects.toThrow();
  expect(await NodeFSP.readdir(a.project)).toEqual([".agents"]);
  expect(b.warnings.join(" ")).toContain("conflict");
});

it("keeps linked, custom, bundled and credential-like files local and refuses to merge into an existing bundle", async ({
  onTestFinished,
}) => {
  const { a, b, count } = await hosts(onTestFinished);
  await a.create("Portable.");
  await saveSkill(a.roots, {
    ...template,
    name: "hidden-token",
    instructions: "password=abcdef12345678",
  });
  await saveSkill(a.roots, {
    ...template,
    name: "with-config",
    instructions: "Keep restrictions.",
  });
  const skills = NodePath.dirname(a.dir);
  const file = NodePath.join(skills, "with-config", "SKILL.md");
  await NodeFSP.writeFile(
    file,
    (await NodeFSP.readFile(file, "utf8")).replace("name:", "tools: []\nname:"),
  );
  await NodeFSP.symlink(a.dir, NodePath.join(skills, "linked"), "junction");
  await b.create("Keep this bundle.");
  await NodeFSP.writeFile(NodePath.join(b.dir, "script.sh"), "echo demo");
  await b.sync();
  expect(count()).toBe(0);
  await a.sync();
  await b.sync();
  expect(count()).toBe(1);
  expect((await b.read()).instructions).toBe("Keep this bundle.");
  expect(a.warnings.length).toBeGreaterThan(0);
  expect(b.warnings.length).toBeGreaterThan(0);
});

it("does not undo local removals or overwrite edits made during a download", async ({
  onTestFinished,
}) => {
  const { a, b } = await hosts(onTestFinished);
  await a.create("Initial.");
  await a.sync();
  await b.sync();
  await a.edit("From peer.");
  await a.sync();
  const read = b.io.read;
  b.io.read = async (head) => {
    await b.edit("Updated while downloading.");
    return read(head);
  };
  await b.sync();
  expect((await b.read()).instructions).toBe("Updated while downloading.");
  expect(b.warnings.length).toBeGreaterThan(0);
  b.io.read = read;
  await NodeFSP.rm(b.dir, { recursive: true });
  await b.sync();
  await a.sync();
  await expect(b.read()).rejects.toThrow();
  expect((await a.read()).instructions).toBe("From peer.");
});

it("rejects malformed remote paths, wrong scope and secret-like text before installation", async ({
  onTestFinished,
}) => {
  const { a, b } = await hosts(onTestFinished);
  await a.create("Safe.");
  await a.sync();
  const first = a.io.list("skill")[0]!;
  for (const change of [
    { name: "../outside" },
    { scope: "personal" },
    { instructions: "password=abcdefghijk123" },
    { extra: "unsupported" },
  ]) {
    await a.io.put(
      "skill",
      first.key,
      { scope: "project", name, description: "Test", instructions: "Safe.", ...change },
      a.io.list("skill"),
    );
    await b.sync();
  }
  expect(b.warnings).toHaveLength(4);
  expect(await NodeFSP.readdir(b.project)).toEqual([]);
});

it("handles concurrent offline edits with real encrypted device journals", async ({
  onTestFinished,
}) => {
  const { a, b, host } = await hosts(onTestFinished);
  const options = {
    folder: (await host("cloud")).project,
    profile: "test",
    skills: true,
    dashboards: false,
  };
  const one = await connect(a.project, { ...options, mode: "create", code: "" });
  const two = await connect(b.project, { ...options, mode: "join", code: one.secret });
  const run = async (device: typeof a, config: Binding) => {
    const { io, finish } = await startPass(device.project, config);
    await syncDeviceSkills(
      io,
      [{ key: "f".repeat(64), root: device.project, personal: device.personal }],
      device.personal,
    );
    return finish;
  };
  const pass = async (device: typeof a, config: Binding) => (await run(device, config))();
  await a.create("First draft.");
  expect((await pass(a, one)).shared).toBe(1);
  await pass(b, two);
  expect((await b.read()).instructions).toBe("First draft.");
  await a.edit("A changed it offline.");
  await b.edit("B changed it offline.");
  const publishA = await run(a, one);
  const publishB = await run(b, two);
  await publishA();
  await publishB();
  expect((await pass(a, one)).warnings.join(" ")).toContain("conflict");
  expect((await pass(b, two)).warnings.join(" ")).toContain("conflict");
  expect((await a.read()).instructions).toBe("A changed it offline.");
  expect((await b.read()).instructions).toBe("B changed it offline.");
  await a.edit("A and B agreed.");
  await pass(a, one);
  await pass(b, two);
  expect((await b.read()).instructions).toBe("A and B agreed.");
  expect((await pass(a, one)).shared).toBe(0);
});
