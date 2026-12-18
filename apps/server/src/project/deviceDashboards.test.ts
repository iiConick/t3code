// oxlint-disable-next-line effecttsgo/node-builtin-import -- Match the device store's SHA-256 body identifiers without creating files.
import * as NodeCrypto from "node:crypto";
import { expect, it } from "@effect/vitest";
import * as Schema from "effect/Schema";
import {
  DashboardState,
  defaultDashboardWidgets,
  type Board,
  type LibraryItem,
} from "@t3tools/contracts";
import { syncDeviceDashboards } from "./deviceDashboards.ts";
import type { DeviceIO, Head } from "./deviceStore.ts";

const decode = Schema.decodeUnknownSync(Schema.fromJsonString(DashboardState));
const home: Board = {
  id: "home",
  name: "",
  project: null,
  memo: "",
  progress: [],
  cards: defaultDashboardWidgets.map((id) => ({ id, wide: id === "recent" })),
};
const addon: LibraryItem = {
  id: "example",
  origin: "custom",
  addon: {
    kind: "skill",
    name: "Check source",
    description: "Source review",
    content: "Read the article.",
  },
};
const base: DashboardState = { current: "home", landing: false, boards: [home], library: [] };
const shared: DashboardState = {
  ...base,
  library: [addon],
  boards: [
    {
      ...home,
      name: "Research",
      theme: "research",
      cards: [
        { id: "example", wide: true },
        { id: "scratch", wide: false },
      ],
    },
  ],
};

function cluster() {
  let heads: Head[] = [];
  const bodies = new Map<string, unknown>();
  let writes = 0;
  function device(name: string) {
    const warnings: string[] = [];
    const io: DeviceIO = {
      device: name,
      space: "workspace",
      stateDir: "",
      local: {},
      skip: (message) => warnings.push(message),
      list: (kind) => heads.filter((row) => row.kind === kind),
      read: (head) => Promise.resolve(bodies.get(head.hash)),
      put: (kind, key, body, parents) => {
        const hash = NodeCrypto.createHash("sha256").update(JSON.stringify(body)).digest("hex");
        const head = { kind, key, device: name, stamp: name + ":" + ++writes, hash };
        heads = heads.filter((h) => !parents.some((p) => h.stamp === p.stamp));
        heads.push(head);
        bodies.set(hash, body);
        return Promise.resolve(head);
      },
    };
    return {
      io,
      warnings,
      async sync(input?: DashboardState) {
        return decode(await syncDeviceDashboards(io, input ? JSON.stringify(input) : ""));
      },
    };
  }
  return {
    first: device("first"),
    second: device("second"),
    other: device("other"),
    bodies,
    writes: () => writes,
  };
}
it("syncs only layouts and library text, keeping local bindings and retrying until the response is acknowledged", async () => {
  const { first, second, other, bodies, writes } = cluster();
  const source = {
    ...shared,
    landing: true,
    boards: [
      {
        ...shared.boards[0]!,
        project: "private-project",
        memo: "private-note",
        progress: [{ id: "private-check", done: [1] }],
      },
    ],
    library: [
      {
        ...addon,
        source: {
          id: "a".repeat(64),
          number: 7,
          publisher: "private-publisher",
          publisherId: 1,
          createdAt: "2026-12-17",
        },
      },
    ],
  };
  expect(await first.sync(source)).toEqual(source);
  expect(JSON.stringify([...bodies.values()])).not.toContain("private-");
  expect(writes()).toBe(2);
  const local = { ...base, boards: [{ ...home, memo: "This computer", project: "local-binding" }] };
  const received = await second.sync(local);
  expect(received.boards[0]).toEqual({
    ...shared.boards[0],
    memo: "This computer",
    project: "local-binding",
  });
  expect(received.library).toEqual([{ ...addon, origin: "import" }]);
  expect(received.landing).toBe(false);
  expect(await second.sync(local)).toEqual(received);
  expect(await second.sync(received)).toEqual(received);
  expect((await other.sync()).boards).toEqual(shared.boards);
  expect(writes()).toBe(2);
  const changed = {
    ...received,
    library: [{ ...addon, addon: { ...addon.addon, content: "Cite the paper." } }],
  };
  await second.sync(changed);
  const pulled = await first.sync(source);
  expect(pulled.library[0]!.addon.content).toBe("Cite the paper.");
  expect(pulled.library[0]!.source).toBeUndefined();
  expect(pulled.boards[0]).toEqual(source.boards[0]);
  expect(writes()).toBe(3);
});
it("leaves identical concurrent heads alone and supersedes both with the next edit", async () => {
  const { first, second, other, writes } = cluster();
  await first.sync(base);
  const head = first.io.list("board")[0]!;
  await second.io.put("board", head.key, await first.io.read(head), []);
  expect((await other.sync()).boards[0]!.name).toBe("");
  expect(await first.sync(base)).toEqual(base);
  expect(writes()).toBe(2);
  await first.sync({ ...base, boards: [{ ...home, name: "Combined" }] });
  expect(other.io.list("board")).toHaveLength(1);
  expect((await other.sync()).boards[0]!.name).toBe("Combined");
  expect(writes()).toBe(3);
});

it("retains both versions after independent edits to a board and an add-on, without repeated conflict copies", async () => {
  const { first, second, other, writes } = cluster();
  await first.sync(shared);
  const prior = await second.sync();
  await second.sync(prior);
  const edit = (state: DashboardState, label: string) => ({
    ...state,
    boards: [{ ...state.boards[0]!, name: label }],
    library: [{ ...addon, addon: { ...addon.addon, content: label } }],
  });
  const left = await first.sync(edit(shared, "First"));
  const right = await second.sync(edit(prior, "Second"));
  expect(second.warnings.join(" ")).toContain("separate copies");
  expect(right.boards).toHaveLength(2);
  expect(right.boards.map((row) => row.name.split(" ")[0]).sort()).toEqual(["First", "Second"]);
  expect(right.library.map((row) => row.addon.content).sort()).toEqual(["First", "Second"]);
  const count = writes();
  const again = await first.sync(left);
  expect(again.boards).toEqual(right.boards);
  expect(await second.sync(right)).toEqual(right);
  expect((await other.sync()).boards).toEqual(right.boards);
  expect(writes()).toBe(count);
});
it("propagates deletion without losing another device’s private notes or reviving a deleted board", async () => {
  const { first, second, other, writes } = cluster();
  const state = { ...base, boards: [home, { ...home, id: "backup", name: "Extra" }] };
  await first.sync(state);
  await second.sync(state);
  await other.sync(state);
  await first.sync(base);
  expect(await second.sync(state)).toEqual(base);
  const privateState = { ...state, boards: [home, { ...state.boards[1]!, memo: "Personal" }] };
  const count = writes();
  expect(await other.sync(privateState)).toEqual(privateState);
  expect(await first.sync(base)).toEqual(base);
  expect(writes()).toBe(count);
});
it("rejects invalid or incomplete incoming boards before publishing or applying a partial result", async () => {
  const { first, second, writes } = cluster();
  const dangling = {
    kind: "board",
    name: "Example",
    theme: "default",
    cards: [{ id: "not-yet-arrived", wide: true }],
  };
  const head = await first.io.put("board", "b-remote", dangling, []);
  expect(await second.sync(base)).toEqual(base);
  expect(writes()).toBe(1);
  await first.io.put("board", "b-remote", { ...dangling, memo: "private data" }, [head]);
  expect(await second.sync(base)).toEqual(base);
  expect(writes()).toBe(2);
  expect(second.warnings).toHaveLength(2);
  expect(await syncDeviceDashboards(second.io, '{"invalid":true}')).toBe('{"invalid":true}');
});

it("matches completed checks by text when shared checklists change and keeps offline edits after deletion", async () => {
  const { first, second, other } = cluster();
  const list = (content: string) => ({
    ...shared,
    library: [{ ...addon, addon: { ...addon.addon, kind: "checklist" as const, content } }],
  });
  const firstVersion = list("Read\nWrite\nReview");
  const checked = {
    ...firstVersion,
    boards: [{ ...firstVersion.boards[0]!, progress: [{ id: "example", done: [0, 2] }] }],
  };
  await first.sync(firstVersion);
  await second.sync(checked);
  const updated = list("Review\nRead\nWrite");
  await first.sync(updated);
  const result = await second.sync(checked);
  expect(result.boards[0]!.progress).toEqual([{ id: "example", done: [1, 0] }]);
  await second.sync(result);
  await first.sync(base);
  const offline = { ...result, boards: [{ ...result.boards[0]!, name: "Offline" }] };
  const retained = await second.sync(offline);
  expect(retained.boards.some((board) => board.name.startsWith("Offline"))).toBe(true);
  expect((await other.sync()).library[0]!.addon.content).toBe("Review\nRead\nWrite");
});
