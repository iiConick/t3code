// oxlint-disable effecttsgo/node-builtin-import -- Verify the shared store's byte-level hash and actual local workspace containment.
import * as NodeCrypto from "node:crypto";
import * as NodePath from "node:path";
import * as Crypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { CommandId, EventId, ProjectId, ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as Schema from "effect/Schema";
import * as ProviderReplayHarness from "../../testkit/ProviderReplayHarness.ts";
import * as ServerConfig from "../config.ts";
import { EventSinkV2 } from "../orchestration-v2/EventSink.ts";
import { importedMessageEvents } from "../orchestration-v2/importedHistory.ts";
import * as ProviderAdapterRegistry from "../orchestration-v2/ProviderAdapterRegistry.ts";
import * as RuntimeLayer from "../orchestration-v2/runtimeLayer.ts";
import { ThreadManagementService } from "../orchestration-v2/ThreadManagementService.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as WorkspacePaths from "../workspace/WorkspacePaths.ts";
import { AgentSessionScanner } from "./AgentSessionScanner.ts";
import { ProjectEnrichmentService } from "./ProjectEnrichmentService.ts";
import { ProjectService } from "./ProjectService.ts";
import { makeDeviceChats } from "./deviceChats.ts";
import type { DeviceIO, Head } from "./deviceStore.ts";

const encode = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));
const hashOf = (body: unknown) =>
  NodeCrypto.createHash("sha256").update(encode(body)).digest("hex");
const empty = Effect.succeed({
  repositoryIdentity: null,
  faviconPath: null,
  repositoryIdentityResolved: true,
});
const layer = Layer.mergeAll(
  ProviderReplayHarness.layerWithRegistry(
    { name: "device-chats" },
    ProviderAdapterRegistry.layerFromAdapters([]),
    { runEffectWorker: false },
  ),
  RuntimeLayer.layerProjectService.pipe(
    Layer.provide(
      Layer.succeed(ProjectEnrichmentService, {
        peek: () => empty,
        request: () => Effect.void,
        getAvailable: () => empty,
        readRepositoryIdentity: () => Effect.succeed(null),
        invalidate: () => Effect.void,
        refreshRepositoryIdentity: () => Effect.void,
        subscribeChanges: Effect.die("No subscribers"),
      }),
    ),
    Layer.provide(WorkspacePaths.layer),
    Layer.provide(SqlitePersistence.layerMemory),
    Layer.provideMerge(ServerSettings.layerTest()),
    Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "device-chats-" })),
    Layer.provide(Layer.mergeAll(NodeServices.layer, Crypto.layer)),
  ),
  ProviderInstanceRegistry.layerEmpty,
  Layer.succeed(AgentSessionScanner, {
    scan: Effect.succeed({ candidates: [], scannedAt: "2026-01-01T00:00:00.000Z" }),
    scanForImport: Effect.succeed({ candidates: [], scannedAt: "2026-01-01T00:00:00.000Z" }),
    recentThreads: () => Stream.empty,
    readHistory: () => Effect.succeed(null),
  }),
);

function store(stateDir: string) {
  let count = 0;
  let reads = 0;
  const heads: Head[] = [];
  const objects = new Map<string, unknown>();
  const skipped: string[] = [];
  const add = (kind: string, key: string, body: unknown) => {
    const hash = hashOf(body);
    const head = { kind, key, device: "source", stamp: "r" + String(++count), hash };
    objects.set(hash, body);
    heads.push(head);
    return head;
  };
  const io: DeviceIO = {
    stateDir,
    space: "example",
    device: "receiver",
    local: {},
    list: (kind) => heads.filter((h) => h.kind === kind),
    read: (head) => {
      reads++;
      return Promise.resolve(objects.get(head.hash));
    },
    put: (kind, key, body, parents) => {
      for (const parent of parents) heads.splice(heads.indexOf(parent), 1);
      return Promise.resolve(add(kind, key, body));
    },
    skip: (reason) => skipped.push(reason),
  };
  const replace = (kind: string, key: string, body: unknown) => {
    const index = heads.findIndex((h) => h.kind === kind && h.key === key);
    if (index >= 0) heads.splice(index, 1);
    return add(kind, key, body);
  };
  return {
    io,
    replace,
    add,
    skipped,
    reads: () => reads,
    object: (head: Head) => objects.get(head.hash),
  };
}
const project = "a".repeat(64);
const chat = "b".repeat(64);
const info = { version: 1, title: "Audio", archived: false, pinned: false };
const createdAt = "2026-10-06T10:00:00.000Z";
const question = { role: "user", text: "Which mix?", createdAt } as const;
const reply = { role: "assistant", text: "The first one.", createdAt } as const;
const history = {
  version: 1,
  project,
  title: "Mix check",
  archived: true,
  createdAt,
  messages: [question],
  settled: true,
};

it.effect(
  "imports an archived conversation, updates only its missing suffix, mirrors renames and avoids re-reading unchanged history",
  () =>
    Effect.gen(function* () {
      const sync = yield* makeDeviceChats;
      const threads = yield* ThreadManagementService;
      const projects = yield* ProjectService;
      const { stateDir } = yield* ServerConfig.ServerConfig;
      const { io, replace, reads, skipped, object } = store(stateDir);
      replace("project", project, info);
      replace("chat", chat, history);
      const roots = yield* sync(io);
      assert.deepEqual(skipped, []);
      assert.lengthOf(roots, 1);
      assert.equal(roots[0]!.key, project);
      assert.isTrue(
        roots[0]!.root.startsWith(NodePath.join(stateDir, "device-projects") + NodePath.sep),
      );
      const first = yield* threads.getShellSnapshot();
      assert.lengthOf(first.archivedThreads, 1);
      const mirror = first.archivedThreads[0]!;
      assert.equal(mirror.historyOrigin, "v1_import");
      assert.equal(mirror.settledOverride, "settled");
      assert.isNull(mirror.activeProviderThreadId);
      assert.equal(mirror.runtimeMode, "approval-required");
      const before = reads();
      yield* sync(io);
      assert.equal(reads(), before);
      replace("project", project, { ...info, title: "Studio", pinned: true });
      replace("chat", chat, {
        ...history,
        archived: false,
        title: "Mix notes",
        settled: false,
        messages: [question, reply],
      });
      yield* sync(io);
      const after = yield* threads.getShellSnapshot();
      assert.lengthOf(after.threads, 1);
      assert.equal(after.threads[0]!.id, mirror.id);
      assert.equal(after.threads[0]!.title, "Mix notes");
      assert.isNull(after.threads[0]!.settledOverride);
      assert.isNull(after.threads[0]!.settledAt);
      const record = yield* threads.getThreadRecords(mirror.id, ["messages", "runs", "turnItems"]);
      assert.lengthOf(record.runs, 0);
      assert.deepEqual(
        record.messages.map((m) => m.text),
        [question.text, reply.text],
      );
      assert.deepEqual(
        record.turnItems.map((m) => m.type),
        ["user_message", "assistant_message"],
      );
      const shell = (yield* projects.listShells())[0]!;
      assert.equal(shell.title, "Studio");
      assert.isNotNull(shell.pinnedAt);
      yield* projects.update({
        projectId: shell.id,
        commandId: CommandId.make("rename"),
        title: "Music",
      });
      yield* sync(io);
      assert.deepEqual(object(io.list("project")[0]!), { ...info, title: "Music", pinned: true });
      assert.deepEqual(skipped, []);
    }).pipe(Effect.provide(layer)),
);

it.effect(
  "preserves independently edited histories as stable siblings, withholds credential text and omits private path metadata",
  () =>
    Effect.gen(function* () {
      const sync = yield* makeDeviceChats;
      const threads = yield* ThreadManagementService;
      const sink = yield* EventSinkV2;
      const { io, add, replace, skipped, object } = store(
        (yield* ServerConfig.ServerConfig).stateDir,
      );
      replace("project", project, info);
      const initial = { ...history, archived: false };
      add("chat", chat, { ...initial, messages: [question, reply] });
      add("chat", chat, {
        ...initial,
        messages: [question, { ...reply, text: "The second one." }],
      });
      yield* sync(io);
      yield* sync(io);
      assert.deepEqual(skipped, []);
      const snapshot = yield* threads.getShellSnapshot();
      assert.lengthOf(snapshot.threads, 2);
      assert.lengthOf(io.list("chat"), 2);
      const texts: string[] = [];
      for (const shell of snapshot.threads) {
        const records = yield* threads.getThreadRecords(shell.id, ["messages"]);
        texts.push(records.messages[1]!.text);
      }
      assert.deepEqual(texts.sort(), ["The first one.", "The second one."]);
      const shell = snapshot.threads[0]!;
      const { thread } = yield* threads.getThreadRecords(shell.id, []);
      const threadId = ThreadId.make("ordinary-native");
      const modelSelection = { instanceId: ProviderInstanceId.make("codex"), model: "test" };
      yield* sink.write({
        events: [
          {
            id: EventId.make("seed-created"),
            threadId,
            type: "thread.created",
            occurredAt: thread.createdAt,
            payload: {
              ...thread,
              id: threadId,
              modelSelection,
              historyOrigin: undefined,
              title: "C:\\Users\\private\\Audio",
              lineage: { ...thread.lineage, rootThreadId: threadId },
            },
          },
          ...[
            question,
            { ...reply, text: "<codex_internal_context>secret</codex_internal_context>" },
            { ...question, text: "api_key=" + "z".repeat(16) },
          ].flatMap((message, index) =>
            importedMessageEvents({ prefix: "seed", threadId, index, message }),
          ),
        ],
      });
      yield* sync(io);
      const exported = encode(io.list("chat").map(object));
      assert.notInclude(exported, "private");
      assert.notInclude(exported, "secret");
      assert.notInclude(exported, "z".repeat(16));
      assert.include(exported, "Sensitive message withheld");
      assert.lengthOf(skipped, 1);
      const native = io.list("chat").find((h) => h.key === io.local["chat:key:" + threadId])!;
      replace("chat", native.key, {
        ...initial,
        title: "Shared chat",
        messages: [
          question,
          { ...question, text: "[Sensitive message withheld by device sync]" },
          reply,
        ],
      });
      yield* sync(io);
      yield* sync(io);
      assert.lengthOf((yield* threads.getShellSnapshot()).threads, 4);
      assert.lengthOf(io.list("chat"), 3);
      assert.isNotNull(yield* threads.getThreadShell(threadId));
    }).pipe(Effect.provide(layer)),
);

it.effect("isolates malformed or missing projects and rejects injected metadata", () =>
  Effect.gen(function* () {
    const sync = yield* makeDeviceChats;
    const threads = yield* ThreadManagementService;
    const { io, replace, skipped } = store((yield* ServerConfig.ServerConfig).stateDir);
    replace("project", project, { ...info, workspaceRoot: "/redirect" });
    replace("chat", chat, history);
    assert.deepEqual(yield* sync(io), []);
    replace("project", project, info);
    replace("chat", chat, {
      ...history,
      projectId: ProjectId.make("arbitrary"),
      continuationPrompt: "execute",
    });
    yield* sync(io);
    assert.isAtLeast(skipped.length, 2);
    const snapshot = yield* threads.getShellSnapshot();
    assert.lengthOf(snapshot.threads, 0);
    assert.lengthOf(snapshot.archivedThreads, 0);
  }).pipe(Effect.provide(layer)),
);

const labels = [
  { ...history, archived: false, title: "Rhythm" },
  { ...history, archived: false, title: "Melody" },
] as const;
const maxHash = <A, B>(left: A, right: B) => (hashOf(left) > hashOf(right) ? left : right);

it.effect.each([0, 1] as const)(
  "converges concurrent project and chat renames from local copy %i",
  (index) =>
    Effect.gen(function* () {
      const sync = yield* makeDeviceChats;
      const threads = yield* ThreadManagementService;
      const projects = yield* ProjectService;
      const { io, add, skipped, reads } = store((yield* ServerConfig.ServerConfig).stateDir);
      const names = [
        { ...info, title: "A" },
        { ...info, title: "B" },
      ] as const;
      const other = index === 0 ? 1 : 0;
      add("project", project, names[index]);
      add("chat", chat, labels[index]);
      yield* sync(io);
      add("project", project, names[other]);
      add("chat", chat, labels[other]);
      yield* sync(io);
      const agreedChat = maxHash(labels[0], labels[1]);
      const agreedProject = maxHash(names[0], names[1]);
      assert.equal((yield* projects.listShells())[0]!.title, agreedProject.title);
      const snapshot = yield* threads.getShellSnapshot();
      assert.lengthOf(snapshot.threads, 1);
      assert.equal(snapshot.threads[0]!.title, agreedChat.title);
      assert.equal(io.list("chat")[0]!.hash, hashOf(agreedChat));
      assert.equal(io.list("project")[0]!.hash, hashOf(agreedProject));
      // Two hosts can publish the same merge before receiving each other's heads.
      add("chat", chat, agreedChat);
      add("project", project, agreedProject);
      const before = reads();
      const stable = [...io.list("chat"), ...io.list("project")];
      yield* sync(io);
      assert.deepEqual([...io.list("chat"), ...io.list("project")], stable);
      assert.equal(reads(), before);
      assert.deepEqual(skipped, []);
    }).pipe(Effect.provide(layer)),
);

it.effect(
  "retries a failed publication without losing the primary binding or duplicating the fork",
  () =>
    Effect.gen(function* () {
      const sync = yield* makeDeviceChats;
      const threads = yield* ThreadManagementService;
      const { io, add, skipped } = store((yield* ServerConfig.ServerConfig).stateDir);
      const first = { ...history, archived: false, messages: [question, reply] };
      const second = { ...first, messages: [question, { ...reply, text: "Another edit." }] };
      const winner = maxHash(first, second);
      const sibling = winner === first ? second : first;
      add("project", project, info);
      add("chat", chat, sibling);
      yield* sync(io);
      const original = io.local["chat:id:" + chat]!;
      add("chat", chat, winner);
      yield* sync({
        ...io,
        put: (kind, key, data, parents) =>
          key === chat ? Promise.reject(new Error("Offline")) : io.put(kind, key, data, parents),
      });
      assert.lengthOf(skipped, 1);
      assert.equal(io.local["chat:id:" + chat], original);
      assert.equal(io.local["chat:key:" + original], chat);
      yield* sync(io);
      yield* sync(io);
      assert.lengthOf(skipped, 1);
      assert.lengthOf((yield* threads.getShellSnapshot()).threads, 2);
      assert.lengthOf(io.list("chat"), 2);
      assert.notEqual(io.local["chat:id:" + chat], original);
      const siblingKey = io.local["chat:key:" + original]!;
      assert.notEqual(siblingKey, chat);
      assert.equal(io.local["chat:id:" + siblingKey], original);
      assert.equal(io.list("chat").find((h) => h.key === siblingKey)?.hash, hashOf(sibling));
    }).pipe(Effect.provide(layer)),
);

it.effect(
  "refreshes an older settled thread on a new reply and preserves pending local metadata",
  () =>
    Effect.gen(function* () {
      const sync = yield* makeDeviceChats;
      const threads = yield* ThreadManagementService;
      const { io, replace, skipped, object } = store((yield* ServerConfig.ServerConfig).stateDir);
      const settled = { ...history, archived: false };
      replace("project", project, info);
      replace("chat", chat, settled);
      yield* sync(io);
      const before = (yield* threads.getShellSnapshot()).threads[0]!;
      replace("chat", chat, { ...settled, messages: [question, reply] });
      yield* sync(io);
      const after = (yield* threads.getShellSnapshot()).threads[0]!;
      assert.equal(after.id, before.id);
      assert.equal(after.settledOverride, "settled");
      assert.notDeepEqual(after.settledAt, before.settledAt);
      yield* threads.dispatch({
        type: "thread.metadata.update",
        commandId: CommandId.make("local-name"),
        threadId: after.id,
        title: "My recent mix",
      });
      yield* sync(io);
      assert.deepEqual(object(io.list("chat")[0]!), {
        ...settled,
        title: "My recent mix",
        messages: [question, reply],
      });
      assert.deepEqual(skipped, []);
    }).pipe(Effect.provide(layer)),
);
