// oxlint-disable effecttsgo/node-builtin-import -- Private device workspaces require checked non-recursive mkdir and lstat. The store uses SHA-256 JSON identities.
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import {
  CommandId,
  DEFAULT_MODEL,
  DeviceSyncError,
  EventId,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  isListedThreadLineage,
  isLiveSubagentShell,
  type ModelSelection,
  type OrchestrationProjectShell,
  type OrchestrationV2AppThread,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2ThreadShell,
} from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { EventSinkV2 } from "../orchestration-v2/EventSink.ts";
import { ThreadCommandExecutor } from "../orchestration-v2/ThreadCommandExecutor.ts";
import { ThreadManagementService } from "../orchestration-v2/ThreadManagementService.ts";
import { importedMessageEvents } from "../orchestration-v2/importedHistory.ts";
import { ProviderInstanceRegistry } from "../provider/ProviderInstanceRegistry.ts";
import { ServerSettingsService } from "../serverSettings.ts";
import { AgentSessionScanner } from "./AgentSessionScanner.ts";
import { ProjectService } from "./ProjectService.ts";
import { credential } from "./brainSync.ts";
import type { DeviceIO, Head } from "./deviceStore.ts";

export type DeviceProject = { key: string; root: string; personal: string };
type Binding = DeviceProject & { id: ProjectId; model: ModelSelection };
type Shell = OrchestrationV2ThreadShell;
const hash = (text: string) => NodeCrypto.createHash("sha256").update(text).digest("hex");
const encode = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));
const digest = (value: unknown) => hash(encode(value));
const attempt = <A>(work: () => Promise<A>) =>
  Effect.tryPromise({
    try: work,
    catch: () => new DeviceSyncError({ detail: "Could not read or write the shared item." }),
  });
const id = /^[a-f0-9]{64}$/;
const safeTitle = (text: string, fallback: string) => {
  const name = text.trim().replace(/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/gu, " ");
  return !name ||
    name.length > 512 ||
    credential.test(name) ||
    /(?:[a-z]:[\\/]|\\\\|(?:^|\s|["'(])\/[^/\s]|~[\\/])/i.test(name)
    ? fallback
    : name;
};
const title = Schema.String.check(
  Schema.isMaxLength(512),
  Schema.makeFilter((s) => !!s && safeTitle(s, "") === s),
);
const date = Schema.String.check(
  Schema.isMaxLength(30),
  Schema.makeFilter((s) => Option.exists(DateTime.make(s), (t) => DateTime.formatIso(t) === s)),
);
const projectSchema = Schema.Struct({
  version: Schema.Literal(1),
  title,
  archived: Schema.Boolean,
  pinned: Schema.Boolean,
});
const MAX_MESSAGES = 30_000;
const messageSchema = Schema.Struct({
  role: Schema.Literals(["user", "assistant"]),
  text: Schema.String.check(
    Schema.isMaxLength(8_000_000),
    Schema.makeFilter(
      (text) => !!text.trim() && !text.includes("\0") && !credential.test(text) && !hidden(text),
    ),
  ),
  createdAt: date,
});
const chatSchema = Schema.Struct({
  version: Schema.Literal(1),
  project: Schema.String.check(Schema.isPattern(id)),
  title,
  archived: Schema.Boolean,
  createdAt: date,
  messages: Schema.Array(messageSchema).check(Schema.isMaxLength(MAX_MESSAGES)),
  settled: Schema.optional(Schema.Boolean),
});
type Chat = typeof chatSchema.Type;
type Message = typeof messageSchema.Type;
const projectData = Schema.decodeUnknownOption(projectSchema);
const chatData = Schema.decodeUnknownOption(chatSchema);
const strict = { onExcessProperty: "error" } as const;
function hidden(text: string) {
  return /^\s*(?:<(?:codex_internal_context|environment_context|permissions instructions|developer_instructions|tool_result|tool_call|system-reminder|turn_aborted)\b|# AGENTS\.md instructions for )/i.test(
    text,
  );
}

function groups(io: DeviceIO, kind: "project" | "chat") {
  const map = new Map<string, Head[]>();
  for (const head of io.list(kind)) {
    if (!id.test(head.key)) {
      io.skip("Invalid project or chat key.");
      continue;
    }
    const entries = map.get(head.key) ?? [];
    entries.push(head);
    map.set(head.key, entries);
  }
  // Device stamps contain device identifiers and counters, not cross-host timestamps.
  for (const entries of map.values())
    entries.sort((a, b) => (a.hash === b.hash ? 0 : a.hash < b.hash ? 1 : -1));
  return map;
}

// Simultaneous merges can legitimately produce concurrent heads with identical
// content. Leave them alone until a real edit supersedes them together.
const shared = (parents: readonly Head[], hash: string) =>
  parents.length > 0 && parents.every((head) => head.hash === hash);

// Only the salted digest, never a local path, leaves this device. An unrelated checkout
// outside the home folder cannot match solely because it has a similar project name.
function projectKey(io: DeviceIO, shell: OrchestrationProjectShell, home: string) {
  const saved = io.local["project:key:" + shell.id];
  if (saved && id.test(saved)) return saved;
  // Recover the binding if the local journal was interrupted after creating this project.
  const prefix = "device-" + hash(io.space).slice(0, 12) + "-";
  const recovered = shell.id.slice(prefix.length);
  if (shell.id.startsWith(prefix) && id.test(recovered)) return recovered;
  const rel = NodePath.relative(home, shell.workspaceRoot);
  const hint =
    rel && !rel.startsWith("..") && !NodePath.isAbsolute(rel)
      ? "home:" + rel.split(NodePath.sep).join("/").normalize("NFC")
      : "id:" + shell.id;
  const key = hash(io.space + ":project:" + hint);
  const previous = io.local["project:id:" + key];
  return previous && previous !== shell.id ? hash(io.space + ":project:" + shell.id) : key;
}

async function workspace(io: DeviceIO, key: string) {
  const base = await NodeFSP.realpath(io.stateDir);
  let root = base;
  for (const part of ["device-projects", hash(io.space + ":" + key).slice(0, 32)]) {
    root = NodePath.join(root, part);
    await NodeFSP.mkdir(root, { mode: 0o700 }).catch((e: unknown) => {
      if (!(e instanceof Error && "code" in e && e.code === "EEXIST")) throw e;
    });
    const info = await NodeFSP.lstat(root);
    if (
      !info.isDirectory() ||
      info.isSymbolicLink() ||
      NodePath.relative(root, await NodeFSP.realpath(root))
    )
      throw new Error("Invalid device workspace.");
  }
  return root;
}

const projectBody = (shell: OrchestrationProjectShell) => ({
  version: 1 as const,
  title: safeTitle(shell.title, "Shared project"),
  archived: shell.archivedAt != null,
  pinned: shell.pinnedAt != null,
});

const syncProjects = Effect.fn("DeviceChats.projects")(function* (
  io: DeviceIO,
  projects: ProjectService["Service"],
  home: string,
  personal: string,
  fallback: ModelSelection,
) {
  const heads = groups(io, "project");
  const local = new Map<string, OrchestrationProjectShell>();
  for (const shell of yield* projects.listShells()) {
    const key = projectKey(io, shell, home);
    local.set(key, shell);
    if (!heads.has(key)) heads.set(key, []);
  }
  const bindings = new Map<string, Binding>();
  for (const [key, parents] of heads) {
    yield* Effect.gen(function* () {
      let shell = local.get(key);
      const previous = io.local["project:hash:" + key];
      if (!shell && io.local["project:id:" + key]) return; // A local removal stays local.
      const head = parents[0];
      const current = shell && projectBody(shell);
      const currentHash = current && digest(current);
      const changedHere =
        current &&
        previous &&
        previous !== currentHash &&
        !parents.some((parent) => parent.hash === currentHash);
      let body = current;
      if (head && !changedHere && currentHash !== head.hash) {
        body = Option.getOrUndefined(projectData(yield* attempt(() => io.read(head)), strict));
        if (!body) return io.skip("Invalid shared project metadata.");
      }
      if (!body) return;
      if (!shell) {
        const projectId = ProjectId.make("device-" + hash(io.space).slice(0, 12) + "-" + key);
        const existing = yield* projects.getById(projectId, { includeDeleted: true });
        if (Option.isSome(existing) && existing.value.deletedAt !== null) return;
        const workspaceRoot = yield* attempt(() => workspace(io, key));
        const created = yield* projects.bootstrap({
          projectId,
          workspaceRoot,
          title: body.title,
          commandId: CommandId.make("device-create-" + projectId),
        });
        if (created.project.id !== projectId)
          return io.skip("A device workspace is already in use.");
        shell = Option.getOrUndefined(yield* projects.getShell(projectId));
        if (!shell) return io.skip("A project is not ready.");
      }
      if (digest(projectBody(shell)) !== digest(body)) {
        const live = Option.getOrUndefined(yield* projects.getShell(shell.id));
        if (!live || digest(projectBody(live)) !== digest(projectBody(shell))) return;
        yield* projects.update({
          projectId: shell.id,
          commandId: CommandId.make("device-meta-" + NodeCrypto.randomUUID()),
          ...(body.title !== safeTitle(shell.title, "Shared project") ? { title: body.title } : {}),
          ...(body.archived !== (shell.archivedAt != null) ? { archived: body.archived } : {}),
          ...(body.pinned !== (shell.pinnedAt != null) ? { pinned: body.pinned } : {}),
        });
      }
      if (!shared(parents, digest(body))) {
        yield* attempt(() => io.put("project", key, body, parents));
      }
      io.local["project:hash:" + key] = digest(body);
      io.local["project:id:" + key] = shell.id;
      io.local["project:key:" + shell.id] = key;
      bindings.set(key, {
        key,
        root: shell.workspaceRoot,
        personal,
        id: shell.id,
        model: shell.defaultModelSelection ?? fallback,
      });
    }).pipe(
      Effect.catch(() =>
        Effect.sync(() =>
          io.skip("Could not sync a project. Check its local workspace and shared folder."),
        ),
      ),
    );
  }
  return bindings;
});

const busy = (shell: Shell) =>
  shell.activeRunId !== null ||
  isLiveSubagentShell(shell) ||
  !!shell.runningSubagentCount ||
  !!shell.pendingGuestMessageCount ||
  !!shell.titleRegeneration ||
  shell.handoff?.state === "pending" ||
  shell.handoff?.state === "departing";
const stamp = (shell: Shell) =>
  digest([
    shell.projectId,
    shell.title,
    DateTime.formatIso(shell.updatedAt),
    shell.itemCount,
    shell.visibleItemCount,
    shell.archivedAt !== null,
    shell.settledOverride === "settled",
    shell.latestRunId,
    shell.latestVisibleMessage?.id,
    shell.latestVisibleMessage && DateTime.formatIso(shell.latestVisibleMessage.updatedAt),
  ]);
// Opening an old local branch updates the shell timestamp but is not an edit.
const contentStamp = (shell: Shell) =>
  digest([
    shell.projectId,
    shell.title,
    shell.itemCount,
    shell.visibleItemCount,
    shell.latestRunId,
    shell.latestVisibleMessage?.id,
    shell.latestVisibleMessage && DateTime.formatIso(shell.latestVisibleMessage.updatedAt),
  ]);
const same = (a: Message, b: Message) =>
  a.role === b.role && a.text === b.text && a.createdAt === b.createdAt;
const prefix = (a: Chat, b: Chat) =>
  a.messages.length <= b.messages.length && a.messages.every((m, i) => same(m, b.messages[i]!));
const privatePlaceholder = "[Sensitive message withheld by device sync]";
const attachment = "[Attachment available only on the original device]";

const transcript = Effect.fn("DeviceChats.transcript")(function* (
  io: DeviceIO,
  shell: Shell,
  project: string,
  threads: ThreadManagementService["Service"],
  scanner: AgentSessionScanner["Service"],
) {
  const { messages, runs, thread } = yield* threads.getProjectThreadRecords(
    { projectId: shell.projectId, threadId: shell.id },
    ["messages", "runs"],
    { messageRoles: ["user", "assistant"], recentMessageLimit: MAX_MESSAGES + 1 },
  );
  if (messages.length > MAX_MESSAGES || messages.some((m) => m.streaming)) return;
  const omitted = new Set(
    runs
      .filter((r) => r.status === "rolled_back" || (r.status === "cancelled" && !r.startedAt))
      .map((r) => r.id),
  );
  const visible = messages.filter(
    (m) =>
      !m.notification &&
      !m.idleCompaction &&
      !m.delegatedCompletion &&
      !m.workflowScript &&
      !m.senderThreadId &&
      !(m.runId && omitted.has(m.runId)),
  );
  let lines: Message[] = visible.flatMap((m) => {
    if (m.role === "system") return [];
    const text = m.attachments.length ? (m.text ? m.text + "\n\n" : "") + attachment : m.text;
    return [{ role: m.role, text, createdAt: DateTime.formatIso(m.createdAt) }];
  });
  // A Codex import stores its first message and newest 199 messages. Restore the missing
  // middle only if the original transcript still matches both ends of that exact window.
  const base = visible.filter((m) => m.runId === null);
  if (
    shell.id.startsWith("import:") &&
    thread.historyOrigin === "v1_import" &&
    base.length === 200
  ) {
    const original = yield* scanner.readHistory(shell.id).pipe(Effect.orElseSucceed(() => null));
    if (
      original &&
      original.messages.length > base.length &&
      base.every((m, i) => {
        const candidate =
          original.messages[i === 0 ? 0 : original.messages.length - base.length + i];
        return m === visible[i] && candidate?.text === m.text && candidate.role === m.role;
      })
    ) {
      lines = [
        ...original.messages.map((m) => ({
          role: m.role,
          text: m.text,
          createdAt: DateTime.formatIso(DateTime.makeUnsafe(m.createdAt)),
        })),
        ...lines.slice(base.length),
      ];
    } else if (!original || original.missingBase || original.messages.length !== base.length) {
      io.skip("One imported chat could sync only its visible T3 history.");
    }
  }
  let redacted = false;
  const safe = lines
    .filter((m) => m.text.trim() && !m.text.includes("\0") && !hidden(m.text))
    .map((m) => {
      if (!credential.test(m.text)) return m;
      redacted = true;
      return { ...m, text: privatePlaceholder };
    });
  if (redacted) io.skip("Credential-like messages were withheld from shared history.");
  const body: Chat = {
    version: 1,
    project,
    title: safeTitle(thread.title, "Shared chat"),
    archived: thread.archivedAt !== null,
    createdAt: DateTime.formatIso(thread.createdAt),
    messages: safe,
    settled: thread.settledOverride === "settled",
  };
  if (
    safe.length > MAX_MESSAGES ||
    safe.some((m) => m.text.length > 8_000_000) ||
    Buffer.byteLength(encode(body)) > 31_000_000
  )
    return;
  return body;
});

function createThread(threadId: ThreadId, project: Binding, body: Chat): OrchestrationV2AppThread {
  const createdAt = DateTime.makeUnsafe(body.createdAt);
  const updatedAt = DateTime.makeUnsafe(body.messages.at(-1)?.createdAt ?? body.createdAt);
  return {
    createdBy: "system",
    creationSource: "server",
    id: threadId,
    projectId: project.id,
    title: body.title,
    providerInstanceId: project.model.instanceId,
    modelSelection: project.model,
    runtimeMode: "approval-required",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    activeProviderThreadId: null,
    historyOrigin: "v1_import",
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: threadId },
    forkedFrom: null,
    createdAt,
    updatedAt,
    archivedAt: body.archived ? updatedAt : null,
    settledAt: body.settled ? updatedAt : null,
    settledOverride: body.settled ? "settled" : null,
    unsettledAt: null,
    snoozedAt: null,
    snoozedUntil: null,
    pinnedAt: null,
    pinOrderKey: null,
    activeOrderKey: null,
    lastVisitedAt: null,
    deletedAt: null,
  };
}

const eventPrefix = "device-history:v1";
function history(threadId: ThreadId, body: Chat, start: number) {
  return body.messages.slice(start).flatMap((message, i) =>
    importedMessageEvents({
      prefix: eventPrefix,
      threadId,
      index: start + i,
      message,
    }),
  );
}

type Engine = {
  threads: ThreadManagementService["Service"];
  scanner: AgentSessionScanner["Service"];
  sink: EventSinkV2["Service"];
  commands: ThreadCommandExecutor["Service"];
};
const mirrorPrefix = (io: DeviceIO) => "device-sync:" + hash(io.space).slice(0, 12) + ":";

// A native provider does not know the turns written on another host. Keep its original
// thread intact and open a fresh, resumable import when a continuation needs those turns.
const land = Effect.fn("DeviceChats.land")(function* (
  engine: Engine,
  io: DeviceIO,
  key: string,
  project: Binding,
  body: Chat,
  shell: Shell | undefined,
  local: Chat | undefined,
) {
  const { commands, sink, threads } = engine;
  if (shell && local && digest(local) === digest(body)) return shell;
  if (shell && local && prefix(local, body) && shell.projectId === project.id) {
    const updated = yield* commands.withLock(
      shell.id,
      Effect.gen(function* () {
        const fresh = yield* threads.getThreadShell(shell.id);
        if (!fresh || stamp(fresh) !== stamp(shell) || busy(fresh)) return "retry" as const;
        const { thread, runs } = yield* threads.getProjectThreadRecords(
          { threadId: shell.id, projectId: project.id },
          ["runs"],
        );
        if (
          runs.some((r) =>
            ["queued", "preparing", "starting", "running", "waiting"].includes(r.status),
          )
        )
          return "retry" as const;
        const extend = local.messages.length < body.messages.length;
        if (
          extend &&
          (!thread.id.startsWith(mirrorPrefix(io)) ||
            thread.historyOrigin !== "v1_import" ||
            runs.length ||
            thread.activeProviderThreadId !== null)
        )
          return "fork" as const;
        const archiveChanged = !!thread.archivedAt !== body.archived;
        // An archive command can cancel work, close a share or stop PR watchers. Do not do
        // that on a remote device's behalf. Only mirror simple idle archive transitions.
        if (
          archiveChanged &&
          (thread.guestShare || thread.pullRequests?.length || thread.limitRecovery)
        )
          return "retry" as const;
        const now = yield* DateTime.now;
        // Keep device-local pin and snooze choices. Newly arrived replies move to
        // the visible end of the settled shelf if the source was already settled.
        const wasSettled = thread.settledOverride === "settled";
        const settled = (body.settled ?? wasSettled) && !thread.pinnedAt && !thread.snoozedUntil;
        const placement = settled
          ? {
              settledOverride: "settled" as const,
              settledAt: extend ? now : (thread.settledAt ?? now),
              unsettledAt: null,
            }
          : wasSettled
            ? { settledOverride: null, settledAt: null, unsettledAt: now }
            : {};
        const meta: OrchestrationV2DomainEvent = {
          id: EventId.make(eventPrefix + ":" + NodeCrypto.randomUUID()),
          threadId: shell.id,
          type: archiveChanged
            ? body.archived
              ? "thread.archived"
              : "thread.unarchived"
            : "thread.metadata-updated",
          occurredAt: now,
          providerInstanceId: thread.providerInstanceId,
          payload: {
            ...thread,
            ...placement,
            // Keep the original local label when the remote copy carries a privacy placeholder.
            title: body.title === local.title ? thread.title : body.title,
            archivedAt: body.archived ? (thread.archivedAt ?? now) : null,
            updatedAt: now,
          },
        };
        yield* sink.write({ events: [...history(shell.id, body, local.messages.length), meta] });
        return yield* threads.getThreadShell(shell.id);
      }),
    );
    if (updated !== "fork") return updated === "retry" ? null : updated;
  }
  const threadId = ThreadId.make(
    mirrorPrefix(io) + key + (shell ? ":" + digest(body).slice(0, 20) : ""),
  );
  return yield* commands.withLock(
    threadId,
    Effect.gen(function* () {
      // A previous pass may have committed before its private ledger was persisted.
      const existing = yield* threads.getThreadShell(threadId);
      if (existing) {
        if (busy(existing) || existing.projectId !== project.id) return null;
        const saved = yield* transcript(io, existing, body.project, threads, engine.scanner);
        return saved && digest(saved) === digest(body) ? existing : null;
      }
      const thread = createThread(threadId, project, body);
      yield* sink.write({
        events: [
          {
            id: EventId.make(eventPrefix + ":created:" + threadId),
            type: "thread.created",
            threadId,
            occurredAt: thread.createdAt,
            providerInstanceId: thread.providerInstanceId,
            payload: thread,
          },
          ...history(threadId, body, 0),
        ],
      });
      return yield* threads.getThreadShell(threadId);
    }),
  );
});

const branchKey = (key: string, data: Chat) => hash("alternate:" + key + ":" + digest(data));
const bind = (io: DeviceIO, key: string, shell: Shell, value: Chat) => {
  io.local["chat:id:" + key] = shell.id;
  io.local["chat:key:" + shell.id] = key;
  io.local["chat:stamp:" + key] = stamp(shell);
  io.local["chat:hash:" + key] = digest(value);
};

const syncOne = Effect.fn("DeviceChats.one")(function* (
  io: DeviceIO,
  engine: Engine,
  bindings: Map<string, Binding>,
  projects: Map<ProjectId, Binding>,
  heads: Map<string, Head[]>,
  key: string,
  shell: Shell | undefined,
) {
  const parents = heads.get(key) ?? [];
  const previous = io.local["chat:hash:" + key];
  if (!shell && io.local["chat:id:" + key]) return;
  if (shell && busy(shell)) return;
  if (
    shell &&
    previous &&
    shared(parents, previous) &&
    io.local["chat:stamp:" + key] === stamp(shell)
  )
    return;
  const binding = shell && projects.get(shell.projectId);
  if (shell && !binding) return;
  const local =
    shell && binding
      ? yield* transcript(io, shell, binding.key, engine.threads, engine.scanner)
      : undefined;
  if (shell && !local) return io.skip("One large or unfinished chat could not sync.");
  const localHash = local && digest(local);
  const seen = new Set<string>();
  const candidates = new Map<string, Chat>();
  // Retain only complete branches. A prefix of two independent replies is not a
  // third reply. Sort by hash above so equivalent transcripts agree on metadata.
  function consider(hash: string, candidate: Chat, pending: boolean) {
    for (const [otherHash, other] of candidates) {
      const ahead = prefix(other, candidate);
      if (prefix(candidate, other) && !(ahead && pending)) return;
      if (ahead) {
        candidates.delete(otherHash);
        break;
      }
    }
    candidates.set(hash, candidate);
  }
  for (const head of parents) {
    if (seen.has(head.hash)) continue;
    seen.add(head.hash);
    const remote =
      local && localHash === head.hash
        ? local
        : Option.getOrUndefined(chatData(yield* attempt(() => io.read(head)), strict));
    if (!remote || !bindings.has(remote.project))
      return io.skip("A chat or its project has not arrived yet.");
    consider(head.hash, remote, false);
  }
  if (local && localHash && !seen.has(localHash)) {
    // v1 originally had no settled flag. Its addition alone is not a local edit.
    const pending =
      !!previous &&
      previous !== localHash &&
      (parents.every((head) => head.hash === previous) ||
        previous !== digest({ ...local, settled: undefined }));
    consider(localHash, local, pending);
  }
  const bestHash = [...candidates.keys()].sort().at(-1);
  if (!bestHash) return;
  const body = candidates.get(bestHash)!;
  const project = bindings.get(body.project);
  if (!project) return;
  const saved = yield* land(engine, io, key, project, body, shell, local);
  if (!saved) return io.skip("A changed or busy chat will be retried.");

  // Save every independent branch before superseding its head. Defer all ledger
  // edits until the primary write has succeeded, so a retry still finds the original.
  let localSibling: string | undefined;
  const published: Head[] = [];
  for (const [bodyHash, alternate] of candidates) {
    if (bodyHash === bestHash) continue;
    const sibling = branchKey(key, alternate);
    if (!heads.has(sibling)) {
      published.push(yield* attempt(() => io.put("chat", sibling, alternate, [])));
    }
    if (bodyHash === localHash && !io.local["chat:id:" + sibling]) localSibling = sibling;
  }
  if (!shared(parents, bestHash)) {
    yield* attempt(() => io.put("chat", key, body, parents));
  }
  for (const next of published) heads.set(next.key, [next]);
  if (shell && saved.id !== shell.id) {
    if (local && localSibling) bind(io, localSibling, shell, local);
    else {
      io.local["chat:retired:" + shell.id] = contentStamp(shell);
      io.local["chat:key:" + shell.id] = hash(io.space + ":continuation:" + shell.id);
    }
  }
  bind(io, key, saved, body);
});

const syncChatHistory = Effect.fn("DeviceChats.history")(function* (
  io: DeviceIO,
  engine: Engine,
  bindings: Map<string, Binding>,
) {
  const projects = new Map([...bindings.values()].map((b) => [b.id, b]));
  const heads = groups(io, "chat");
  const snapshot = yield* engine.threads.getShellSnapshot();
  const local = new Map<string, Shell>();
  const prefixId = mirrorPrefix(io);
  for (const shell of [...snapshot.threads, ...snapshot.archivedThreads]) {
    if (
      !projects.has(shell.projectId) ||
      !isListedThreadLineage(shell.lineage) ||
      shell.delegatedFrom ||
      shell.deletedAt !== null
    )
      continue;
    const retired = io.local["chat:retired:" + shell.id];
    if (retired && retired === contentStamp(shell)) continue;
    const derived = shell.id.startsWith(prefixId)
      ? shell.id.slice(prefixId.length, prefixId.length + 64)
      : "";
    const key =
      io.local["chat:key:" + shell.id] ??
      (id.test(derived) ? derived : hash(io.space + ":chat:" + shell.id));
    if (!id.test(key)) continue;
    if (!heads.has(key)) heads.set(key, []);
    // A failed publication may leave both the original and its freshly committed
    // continuation on disk. Complete the retry from the last durable binding.
    if (!local.has(key) || io.local["chat:id:" + key] === shell.id) local.set(key, shell);
  }
  for (const key of heads.keys()) {
    yield* syncOne(io, engine, bindings, projects, heads, key, local.get(key)).pipe(
      Effect.catch(() =>
        Effect.sync(() =>
          io.skip("A chat could not be read or safely imported. It will be retried."),
        ),
      ),
    );
  }
});

export const makeDeviceChats = Effect.gen(function* () {
  const projects = yield* ProjectService;
  const home = yield* HostProcess.HomeDirectory;
  const settings = yield* ServerSettingsService;
  const instances = yield* ProviderInstanceRegistry;
  const engine: Engine = {
    threads: yield* ThreadManagementService,
    scanner: yield* AgentSessionScanner,
    sink: yield* EventSinkV2,
    commands: yield* ThreadCommandExecutor,
  };
  return (io: DeviceIO) =>
    Effect.gen(function* () {
      const primary = ProviderInstanceId.make("codex");
      const instance = yield* instances.getInstance(primary);
      const personal = instance?.skillHomePath ?? NodePath.join(home, ".codex");
      const fallback = (yield* settings.getSettings).defaultModelSelection ?? {
        instanceId: primary,
        model: DEFAULT_MODEL,
      };
      const bindings = yield* syncProjects(io, projects, home, personal, fallback);
      yield* syncChatHistory(io, engine, bindings);
      return [...bindings.values()].map(({ key, root, personal }) => ({ key, root, personal }));
    });
});
