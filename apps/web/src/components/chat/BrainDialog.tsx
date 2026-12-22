import { lazy, Suspense, useEffect, useEffectEvent, useRef, useState } from "react";
import { useGT } from "gt-react";
import {
  BrainIcon,
  BotIcon,
  DatabaseIcon,
  CloudSyncIcon,
  FileTextIcon,
  HistoryIcon,
  LayersIcon,
  LoaderCircleIcon,
  RefreshCwIcon,
  XIcon,
} from "lucide-react";
import type {
  BrainLibrary,
  BrainStatus,
  ModelSelection,
  ProjectBrainInput,
  ProjectBrainResult,
  StudioMissionInput,
  ScopedProjectRef,
  ThreadId,
} from "@t3tools/contracts";
import { Button } from "../ui/button";
import { Dialog, DialogPopup, DialogTitle, DialogDescription } from "../ui/dialog";
import {
  brainStatus,
  type BrainClip,
  type BrainTab,
  type SessionHandoff,
} from "./projectBrain.logic";
import { BrainHistory } from "./BrainHistory";
import { BrainNotes } from "./BrainNotes";
import { ContextTray } from "./ContextTray";
import { BrainStorage } from "./BrainStorage";
import type { ReplyReview } from "./useReplyReview";
import { BrainLibrarian } from "./BrainLibrarian";

const BrainSync = lazy(() => import("./BrainSync"));

interface Props {
  readSkills?: boolean;
  installSkills?: boolean;
  projectName: string;
  project: ScopedProjectRef;
  initial: BrainTab;
  historyAvailable?: boolean;
  handoff?: SessionHandoff | null;
  hideHandoff?: () => void;
  threadId: ThreadId | null;
  model: ModelSelection | null;
  write: boolean;
  request: (input: ProjectBrainInput, signal: AbortSignal) => Promise<ProjectBrainResult>;
  update: (status: BrainStatus) => void;
  follow?: ReplyReview | undefined;
  openSource?: (clip: BrainClip) => void;
  insert: (text: string) => boolean;
  close: () => void;
}
type WithoutTarget<T> = T extends unknown ? Omit<T, "projectId" | "version"> : never;
type DialogInput = Exclude<ProjectBrainInput, StudioMissionInput | { action: "clip" }>;
type Command = WithoutTarget<Exclude<DialogInput, { action: "status" | "load" }>>;
export interface BrainView extends Pick<
  Props,
  | "project"
  | "threadId"
  | "write"
  | "model"
  | "follow"
  | "readSkills"
  | "installSkills"
  | "handoff"
  | "hideHandoff"
> {
  library: BrainLibrary;
  busy: boolean;
  go: (tab: BrainTab, seed?: BrainClip) => void;
  send: (command: Command) => Promise<ProjectBrainResult | null>;
  insert: (text: string) => void;
  openSource: (clip: BrainClip) => void;
  dirty: (dirty: boolean) => void;
  leave: (next: () => void) => void;
  error: (message: string) => void;
}

export default function BrainDialog(props: Props) {
  const gt = useGT();
  const [tab, setTab] = useState(props.initial);
  const [seed, setSeed] = useState<BrainClip | undefined>(undefined);
  const [library, setLibrary] = useState<BrainLibrary | null>(null);
  const [busy, setBusy] = useState<Command["action"] | "load" | null>("load");
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [discard, setDiscard] = useState<(() => void) | null>(null);
  const current = useRef<AbortController | null>(null);
  const scroll = useRef<HTMLDivElement | null>(null);
  const projectId = props.project.projectId;

  async function request(input: DialogInput) {
    if (current.current) return null;
    const controller = new AbortController();
    current.current = controller;
    setBusy(input.action === "status" ? "load" : input.action);
    setError("");
    try {
      const result = await props.request(input, controller.signal);
      if (controller.signal.aborted) return null;
      if (result.action === "library") {
        setLibrary(result.library);
        props.update(brainStatus(result.library));
      }
      return result;
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : String(cause));
      return null;
    } finally {
      if (current.current === controller) {
        current.current = null;
        setBusy(null);
      }
    }
  }
  const fetchLibrary = useEffectEvent((signal: AbortSignal) =>
    props.request({ action: "load", projectId }, signal),
  );
  const onLoaded = useEffectEvent((value: BrainLibrary) => props.update(brainStatus(value)));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Read Markdown on open and cancel outstanding RPCs when leaving.
  useEffect(() => {
    const controller = new AbortController();
    void fetchLibrary(controller.signal).then(
      (result) => {
        if (controller.signal.aborted || result.action !== "library") return;
        setLibrary(result.library);
        onLoaded(result.library);
        setBusy(null);
      },
      (e: unknown) => {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : String(e));
          setBusy(null);
        }
      },
    );
    return () => {
      controller.abort();
      current.current?.abort();
      current.current = null;
    };
  }, [current]);
  function leave(next: () => void) {
    if (busy && busy !== "review" && busy !== "history" && busy !== "load") return;
    if (dirty) {
      setDiscard(() => next);
      return;
    }
    setError("");
    next();
  }
  function go(next: BrainTab, clip?: BrainClip) {
    setDirty(false);
    setError("");
    setSeed(clip);
    setTab(next);
    scroll.current?.scrollTo(0, 0);
  }
  const view: BrainView | null = library
    ? {
        project: props.project,
        readSkills: props.readSkills ?? false,
        installSkills: props.installSkills ?? false,
        threadId: props.threadId,
        ...(props.handoff ? { handoff: props.handoff } : {}),
        ...(props.hideHandoff ? { hideHandoff: props.hideHandoff } : {}),
        write: props.write,
        follow: props.follow,
        model: props.model,
        library,
        busy: busy !== null,
        go,
        leave,
        dirty: setDirty,
        openSource: (clip) => {
          props.close();
          props.openSource?.(clip);
        },
        error: setError,
        send: (command) =>
          request(
            command.action === "history" ||
              command.action === "syncList" ||
              command.action === "syncSkills"
              ? { ...command, projectId }
              : { ...command, projectId, version: library.version },
          ),
        insert: (text) => {
          if (props.insert(text)) props.close();
          else setError(gt`Open the composer before inserting context.`);
        },
      }
    : null;
  const nav = [
    ["notes", gt`Notes`, FileTextIcon],
    ["tray", gt`Context tray`, LayersIcon],
    ["review", gt`Librarian`, BotIcon],
    ...((props.historyAvailable ?? props.threadId?.startsWith("import:codex:"))
      ? [["history", gt`History`, HistoryIcon] as const]
      : []),
    ["storage", gt`Storage`, DatabaseIcon],
    ["sync", gt`Sync`, CloudSyncIcon],
  ] as const;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (open) return;
        if (discard) setDiscard(null);
        else leave(props.close);
      }}
    >
      <DialogPopup
        className="h-[min(88dvh,674px)] max-w-[810px] overflow-hidden"
        onKeyDown={(event) => {
          if (
            (event.ctrlKey || event.metaKey) &&
            event.key === "Enter" &&
            !event.nativeEvent.isComposing &&
            !busy &&
            !discard
          ) {
            event.preventDefault();
            event.currentTarget.querySelector<HTMLButtonElement>("[data-brain-primary]")?.click();
          }
        }}
      >
        <header className="flex shrink-0 items-center gap-3 px-4 pt-4 pr-12 pb-3 sm:px-5 sm:pr-14">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <BrainIcon className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <DialogTitle>{gt`Second Brain`}</DialogTitle>
            <DialogDescription>
              <span className="block truncate">{props.projectName}</span>
              <span className="hidden sm:block">{gt`Save notes here. Use the context tray to share selected passages with this chat.`}</span>
            </DialogDescription>
          </div>
          {busy === "review" || busy === "history" ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                current.current?.abort();
                current.current = null;
                setBusy(null);
              }}
            >
              {busy === "history" ? gt`Cancel search` : gt`Cancel review`}
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost-muted"
              size="icon-sm"
              disabled={Boolean(busy)}
              title={gt`Refresh from disk`}
              aria-label={gt`Refresh from disk`}
              onClick={() =>
                leave(() => {
                  void request({ action: "load", projectId });
                  setSeed(undefined);
                  setLibrary(null);
                  setBusy("load");
                })
              }
            >
              {busy ? <LoaderCircleIcon className="animate-spin" /> : <RefreshCwIcon />}
            </Button>
          )}
        </header>
        <nav className="flex shrink-0 items-center justify-between gap-1 overflow-x-auto border-b px-3 pb-2 sm:justify-start sm:px-5">
          {nav.map(([id, label, Icon]) => {
            const active = id === tab || (id === "notes" && (tab === "pins" || tab === "handoff"));
            return (
              <Button
                type="button"
                size="sm"
                variant={active ? "outline" : "ghost-muted"}
                key={id}
                disabled={Boolean(busy)}
                aria-pressed={active}
                aria-label={label}
                title={label}
                onClick={() => {
                  if (id !== tab) leave(() => go(id));
                }}
              >
                <Icon />
                <span className="hidden sm:inline">{label}</span>
                <span className="sm:hidden">{active ? label : null}</span>
                {id === "tray" && library?.tray.items.length ? (
                  <span className="tabular-nums">{library.tray.items.length}</span>
                ) : null}
              </Button>
            );
          })}
        </nav>
        {discard ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 border-b bg-muted/50 px-5 py-2 text-sm"
          >
            <span className="flex-1">{gt`Discard unsaved changes?`}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setDiscard(null)}
            >{gt`Keep editing`}</Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => {
                setDiscard(null);
                setDirty(false);
                setError("");
                discard();
              }}
            >{gt`Discard`}</Button>
          </div>
        ) : null}
        {error || library?.unavailable ? (
          <div
            role="alert"
            className="flex max-h-28 shrink-0 items-center gap-2 overflow-y-auto border-b bg-destructive/5 px-5 py-2 text-sm text-destructive"
          >
            <span className="min-w-0 flex-1 break-words">{error || library?.unavailable}</span>
            {error ? (
              <Button
                type="button"
                size="icon-sm"
                variant="ghost-muted"
                aria-label={gt`Dismiss`}
                onClick={() => setError("")}
              >
                <XIcon />
              </Button>
            ) : null}
          </div>
        ) : null}
        <div
          ref={scroll}
          className="scrollbar-gutter-both flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain"
          inert={Boolean(discard)}
        >
          {library ? (
            tab === "history" && props.threadId ? (
              <BrainHistory view={view!} threadId={props.threadId} />
            ) : tab === "sync" ? (
              <Suspense
                fallback={<p role="status" className="m-auto text-sm">{gt`Opening sync…`}</p>}
              >
                <BrainSync view={view!} />
              </Suspense>
            ) : tab === "storage" ? (
              <BrainStorage view={view!} />
            ) : tab === "tray" ? (
              <ContextTray view={view!} />
            ) : tab === "review" ? (
              <BrainLibrarian view={view!} />
            ) : (
              <BrainNotes
                key={tab}
                view={view!}
                pinsOnly={tab === "pins"}
                reviewHandoff={tab === "handoff"}
                seed={seed}
              />
            )
          ) : busy ? (
            <div className="m-auto">
              <LoaderCircleIcon className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : null}
        </div>
      </DialogPopup>
    </Dialog>
  );
}
