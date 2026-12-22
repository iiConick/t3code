import {
  createContext,
  lazy,
  Suspense,
  use,
  useEffect,
  useEffectEvent,
  useState,
  type ReactNode,
} from "react";
import { useAtomValue } from "@effect/atom-react";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { useReplyReview, type ReplyReview } from "./useReplyReview";
import {
  BotIcon,
  BrainIcon,
  LayersIcon,
  ListPlusIcon,
  NotebookPenIcon,
  PinIcon,
  XIcon,
} from "lucide-react";
import { randomUUID } from "~/lib/utils";
import { useGT } from "gt-react";
import {
  BRAIN_TRAY_LIMIT,
  WS_METHODS,
  type BrainStatus,
  type MessageId,
  type ProjectBrainInput,
  type ScopedProjectRef,
  type ThreadId,
  type ModelSelection,
} from "@t3tools/contracts";
import {
  createEnvironmentRpcCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { connectionAtomRuntime } from "~/connection/runtime";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { toastManager } from "../ui/toast";
import {
  resolveTray,
  estimatedTokens,
  pinnedContext,
  sessionHandoff,
  type BrainClip,
  type BrainTab,
} from "./projectBrain.logic";

const Dialog = lazy(() => import("./BrainDialog"));
const brainCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:project-brain",
  tag: WS_METHODS.projectBrain,
});
type Capture = (text: string, label: string, messageId?: MessageId) => void;
interface Actions {
  historyAvailable: boolean;
  readPins: () => Promise<string | null>;
  hideHandoff: (() => void) | null;
  instruction: string | undefined;
  readTray: () => Promise<string>;
  open: (tab: BrainTab) => void;
  capture: Capture | null;
  addNote?: ((text: string, label: string) => Promise<boolean>) | undefined;
  dismiss: () => void;
  count: number;
  stale: number;
  pins: string;
  pinned: BrainStatus["pinned"];
  skipPin: (path: string) => void;
  restorePins: (() => void) | null;
  review: ReplyReview;
}
const BrainContext = createContext<Actions | null>(null);
export function useBrainActions() {
  return use(BrainContext);
}
export function useCaptureContext() {
  return use(BrainContext)?.capture ?? null;
}

export function useProjectBrain(input: {
  project: ScopedProjectRef | null;
  threadId: ThreadId | null;
  routeKey: string;
  providers: readonly ProviderInstanceEntry[];
  newChat: boolean;
  finished: string | null;
  messages?: Parameters<typeof sessionHandoff>[0];
}) {
  const { project, routeKey, newChat, threadId } = input;
  const gt = useGT();
  const env = project?.environmentId ?? null;
  const read = useAtomValue(brainCommand.permissionAtom(env, { action: "load" }));
  const manage = useAtomValue(brainCommand.permissionAtom(env, { action: "review" }));
  const write = useAtomValue(brainCommand.permissionAtom(env, { action: "save" }));
  const readSkills = useAtomValue(brainCommand.permissionAtom(env, { action: "syncSkills" }));
  const installSkills = useAtomValue(brainCommand.permissionAtom(env, { action: "syncInstall" }));
  const historyAvailable = Boolean(
    threadId?.startsWith("import:codex:") ||
    input.providers.some(
      (p) => p.driverKind === "codex" && threadId?.startsWith("import:" + p.instanceId + ":"),
    ),
  );
  const run = useAtomCommand(brainCommand, { reportFailure: false });
  const key = project && read ? JSON.stringify([env, project.projectId, routeKey, threadId]) : "";
  const [snapshot, setSnapshot] = useState<{ key: string; value: BrainStatus } | null>(null);
  const [opened, setOpened] = useState<{ key: string; tab: BrainTab } | null>(null);
  const [dismissed, setDismissed] = useState("");
  const [hiddenHandoff, setHiddenHandoff] = useState("");
  const [skipped, setSkipped] = useState<{ key: string; paths: readonly string[] } | null>(null);
  if (skipped && skipped.key !== key) setSkipped(null);
  if (opened && opened.key !== key) setOpened(null);
  if (dismissed && dismissed !== key) setDismissed("");
  const status = snapshot?.key === key ? snapshot.value : null;
  async function request(data: ProjectBrainInput, signal?: AbortSignal) {
    if (!env || !key || project?.projectId !== data.projectId)
      throw new Error(gt`Open a project first`);
    const result = await run({ environmentId: env, input: data }, signal ? { signal } : {});
    if (result._tag === "Failure") throw squashAtomCommandFailure(result);
    return result.value;
  }
  const review = useReplyReview(manage && write && threadId ? key : "", input.finished, request);
  const fetchStatus = useEffectEvent((signal: AbortSignal, includePins: boolean) =>
    project
      ? request({ action: "status", projectId: project.projectId, includePins }, signal)
      : null,
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Load the tray count and approved pins only on navigation.
  useEffect(() => {
    const controller = new AbortController();
    if (key)
      void fetchStatus(controller.signal, newChat)?.then(
        (result) => {
          if (!controller.signal.aborted && result.action === "status")
            setSnapshot({ key, value: result.status });
        },
        () => undefined,
      );
    return () => controller.abort();
  }, [key, newChat]);
  const pinned =
    newChat && status && dismissed !== key
      ? status.pinned.filter((note) => !skipped?.paths.includes(note.path))
      : [];
  const pins = pinnedContext(pinned);
  const handoff =
    threadId && write && input.messages && !newChat
      ? sessionHandoff(input.messages, input.finished)
      : null;
  const hideHandoff = () => setHiddenHandoff(key + handoff?.path);
  async function readPins() {
    if (!project || !key || !newChat || dismissed === key || (status && !pinned.length)) return "";
    try {
      const result = await request({
        action: "status",
        projectId: project.projectId,
        includePins: true,
      });
      if (result.action !== "status") throw new Error(gt`Couldn’t read pinned notes.`);
      const fresh = result.status;
      setSnapshot({ key, value: fresh });
      const next = pinnedContext(
        fresh.pinned.filter((note) => !skipped?.paths.includes(note.path)),
      );
      if (status && next !== pins) {
        toastManager.add({
          type: "warning",
          title: gt`Pinned notes changed. Review them and send again.`,
        });
        return null;
      }
      return next;
    } catch {
      toastManager.add({ type: "warning", title: gt`Couldn’t read pinned notes.` });
      // A known preview must not be sent after a failed check. The user can still skip it.
      return pins ? null : "";
    }
  }
  async function capture(text: string, label: string, messageId?: MessageId) {
    if (!project || !key || !write || !text.trim()) return false;
    if (text.length > BRAIN_TRAY_LIMIT) {
      toastManager.add({ type: "warning", title: gt`Select a shorter excerpt` });
      return false;
    }
    try {
      const result = await request({
        action: "clip",
        projectId: project.projectId,
        clip: {
          kind: "clip",
          id: randomUUID(),
          label: label.slice(0, 140),
          text,
          source: messageId ? threadId : null,
          ...(messageId ? { messageId } : {}),
          enabled: true,
        },
      });
      if (result.action === "clip") {
        setSnapshot((prior) => ({
          key,
          value: {
            ...(prior?.key === key ? prior.value : { pinned: [], stale: 0 }),
            itemCount: result.count,
          },
        }));
        if (result.duplicate) setOpened({ key, tab: "tray" });
        return true;
      }
    } catch (e) {
      toastManager.add({
        type: "error",
        title: gt`Couldn’t add context`,
        description: e instanceof Error ? e.message : String(e),
      });
    }
    return false;
  }
  const actions: Actions | null = key
    ? {
        historyAvailable,
        readPins,
        hideHandoff: handoff && hiddenHandoff !== key + handoff.path ? hideHandoff : null,
        instruction: handoff?.instruction,
        open: (tab) => setOpened({ key, tab }),
        readTray: async () => {
          if (!project) throw new Error(gt`Open a project first`);
          const result = await request({ action: "load", projectId: project.projectId });
          if (result.action !== "library") throw new Error(gt`The tray could not be read.`);
          const tray = resolveTray(result.library.tray, result.library.notes);
          if (!tray.count || tray.missing || tray.overBudget)
            throw new Error(gt`Check enabled items and missing notes in the tray first.`);
          return tray.text;
        },
        addNote: write ? capture : undefined,
        capture: write
          ? (text, label, messageId) => {
              void capture(text, label, messageId);
            }
          : null,
        review,
        dismiss: () => setDismissed(key),
        pinned,
        skipPin: (path) => setSkipped((prior) => ({ key, paths: [...(prior?.paths ?? []), path] })),
        restorePins:
          newChat && (skipped?.paths.length || (key && dismissed === key))
            ? () => {
                setSkipped(null);
                setDismissed("");
              }
            : null,
        count: status?.itemCount ?? 0,
        stale: newChat && dismissed !== key ? (status?.stale ?? 0) : 0,
        pins,
      }
    : null;
  return {
    actions,
    pins,
    readPins:
      key && newChat && (!status || pinned.length > 0) && dismissed !== key ? readPins : undefined,
    key,
    dialog:
      project && key && opened?.key === key
        ? {
            project,
            threadId,
            historyAvailable,
            handoff,
            hideHandoff,
            initial: opened.tab,
            follow: {
              ...review,
              enqueue: (data: Parameters<ReplyReview["enqueue"]>[0]) => {
                review.enqueue(data);
                setOpened(null);
              },
            },
            write,
            manage,
            readSkills,
            installSkills,
            request,
            close: () => setOpened(null),
            update: (value: BrainStatus) => setSnapshot({ key, value }),
          }
        : null,
  };
}

export function ProjectBrainProvider({
  brain,
  projectName,
  model,
  insert,
  openSource,
  children,
}: {
  brain: ReturnType<typeof useProjectBrain>;
  projectName: string;
  model: ModelSelection | null;
  insert: (text: string) => boolean;
  openSource: (item: BrainClip) => void;
  children: ReactNode;
}) {
  return (
    <BrainContext value={brain.actions}>
      {children}
      {brain.dialog ? (
        <Suspense fallback={null}>
          <Dialog
            key={brain.key}
            {...brain.dialog}
            projectName={projectName}
            model={brain.dialog.manage ? model : null}
            insert={insert}
            openSource={openSource}
          />
        </Suspense>
      ) : null}
    </BrainContext>
  );
}

export function BrainButton() {
  const actions = use(BrainContext);
  const gt = useGT();
  if (!actions) return null;
  return (
    <Button
      type="button"
      variant="ghost-muted"
      size="sm"
      className="[-webkit-app-region:no-drag]"
      title={gt`Second Brain`}
      aria-label={gt`Second Brain`}
      onClick={() => actions.open("notes")}
    >
      <BrainIcon />
      <span>{gt`Second Brain`}</span>
    </Button>
  );
}

export function BrainComposerBar({
  reviewSkill,
  quiet,
  inline,
}: {
  inline?: boolean;
  reviewSkill?: ((text: string) => void) | undefined;
  quiet?: boolean | undefined;
}) {
  const actions = use(BrainContext);
  const gt = useGT();
  const job = actions?.review.job;
  if (
    !actions ||
    (!actions.count &&
      !actions.stale &&
      !actions.pins &&
      !job &&
      !actions.restorePins &&
      (!actions.hideHandoff || quiet))
  )
    return null;
  return (
    <div
      className={
        "flex flex-wrap items-center gap-1 text-xs text-muted-foreground" +
        (inline ? "" : " px-3 pt-2.5 pb-1")
      }
      aria-live="polite"
      data-testid="brain-composer-bar"
    >
      {actions.hideHandoff && !quiet && !job ? (
        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            size="xs"
            variant="ghost-muted"
            onClick={() => actions.open("handoff")}
          >
            <NotebookPenIcon />
            {gt`Review handoff`}
          </Button>
          {actions.instruction && reviewSkill ? (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => reviewSkill(actions.instruction!)}
            >
              {gt`Review skill`}
            </Button>
          ) : null}
          <Button
            type="button"
            size="xs"
            variant="ghost-muted"
            aria-label={gt`Dismiss handoff`}
            title={gt`Dismiss handoff`}
            onClick={actions.hideHandoff}
          >
            <XIcon />
          </Button>
        </div>
      ) : null}
      {actions.count > 0 ? (
        <Button type="button" size="xs" variant="outline" onClick={() => actions.open("tray")}>
          <LayersIcon />
          {gt`Context tray`}
          <span className="tabular-nums">{actions.count}</span>
        </Button>
      ) : null}
      {job ? (
        <div className="flex items-center gap-0.5">
          <Button type="button" size="xs" variant="outline" onClick={() => actions.open("review")}>
            <BotIcon />
            {job.phase === "waiting"
              ? gt`Review after reply`
              : job.phase === "running"
                ? gt`Reviewing…`
                : job.phase === "done"
                  ? gt`Review ready`
                  : gt`Review failed`}
          </Button>
          {job.phase === "waiting" || job.phase === "running" ? (
            <Button
              type="button"
              size="xs"
              variant="ghost-muted"
              title={gt`Cancel review`}
              aria-label={gt`Cancel review`}
              onClick={actions.review.cancel}
            >
              <XIcon />
            </Button>
          ) : null}
        </div>
      ) : null}
      {actions.restorePins ? (
        <Button type="button" variant="ghost-muted" size="xs" onClick={actions.restorePins}>
          <PinIcon />
          {gt`Restore pins`}
        </Button>
      ) : null}
      {actions.pins || actions.stale ? (
        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            size="xs"
            variant="ghost-muted"
            aria-label={actions.stale ? gt`Review changed pins` : gt`Pinned for first message`}
            onClick={() => actions.open("pins")}
          >
            <PinIcon />
            {actions.stale ? gt`Review changed pins` : gt`Pinned for first message`}
            {actions.pins ? (
              <span>
                ~{estimatedTokens(actions.pins)} {gt`tokens`}
              </span>
            ) : null}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="ghost-muted"
            aria-label={gt`Skip pins for this chat`}
            title={gt`Skip pins for this chat`}
            onClick={actions.dismiss}
          >
            <XIcon />
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function MessageContextButton({
  text,
  role,
  messageId,
}: {
  text: string;
  messageId: MessageId;
  role: "user" | "assistant";
}) {
  const capture = useCaptureContext();
  const gt = useGT();
  if (!capture || !text.trim()) return null;
  const label = role === "user" ? gt`Add prompt to context` : gt`Add reply to context`;
  return (
    <SharedTooltipTrigger
      label={label}
      render={
        <Button
          aria-label={label}
          type="button"
          size="xs"
          variant="ghost-muted"
          onClick={() => capture(text, role === "user" ? gt`Prompt` : gt`Reply`, messageId)}
        />
      }
    >
      <ListPlusIcon className="size-3" />
    </SharedTooltipTrigger>
  );
}
