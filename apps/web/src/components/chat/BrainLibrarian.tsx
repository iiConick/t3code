import { useState } from "react";
import { useGT } from "gt-react";
import {
  BotIcon,
  CheckIcon,
  ChevronRightIcon,
  FileTextIcon,
  LayersIcon,
  LoaderCircleIcon,
  MessagesSquareIcon,
} from "lucide-react";
import type { ProjectBrainResult, ThreadId } from "@t3tools/contracts";
import { formatThreadLink } from "@t3tools/shared/threadLinks";
import type { BrainView } from "./BrainDialog";
import { BrainNoteEditor } from "./BrainNotes";
import { resolveTray } from "./projectBrain.logic";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";

type Review = Extract<ProjectBrainResult, { action: "review" }>;
const hint = "text-xs leading-relaxed text-muted-foreground";
export function BrainLibrarian({ view }: { view: BrainView }) {
  const gt = useGT();
  const { model, library, threadId, write, busy, follow } = view;
  const job = follow?.job;
  const tray = resolveTray(library.tray, library.notes);
  const [useChat, setChat] = useState(threadId !== null);
  const [useTray, setTray] = useState(false);
  const [useNotes, setNotes] = useState(
    library.notes.length > 0 &&
      !library.shareTargets?.length &&
      (library.connection.kind === "local" || library.pins.length > 0),
  );
  const [guidance, setGuidance] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [index, setIndex] = useState(0);
  const [saved, setSaved] = useState(0);
  const [editing, setEditing] = useState(false);
  const proposal = review?.proposals[index];
  const blocked =
    !model ||
    !write ||
    busy ||
    library.unavailable ||
    (useTray && (tray.missing || tray.overBudget)) ||
    !(useChat || (useTray && tray.count) || guidance.trim() || (useNotes && library.notes.length));
  async function start(afterReply = false) {
    if (blocked || !model || job) return;
    const request = {
      action: "review" as const,
      modelSelection: model,
      notes: library.notes
        .filter(
          (note) =>
            useNotes ||
            (useTray &&
              library.tray.items.some(
                (item) => item.kind === "note" && item.enabled && item.path === note.path,
              )),
        )
        .map(({ path, revision }) => ({ path, revision })),
      threadId,
      useChat,
      useTray,
      guidance,
    };
    if (afterReply) {
      follow?.enqueue({ ...request, projectId: view.project.projectId, version: library.version });
      return;
    }
    const result = await view.send(request);
    if (result?.action === "review") accept(result, useChat, useTray);
  }
  function accept(result: Review, includeChat: boolean, includeTray: boolean) {
    const sources = new Set<ThreadId>();
    if (threadId && includeChat) sources.add(threadId);
    if (includeTray)
      for (const item of library.tray.items) {
        if (item.enabled && item.kind === "clip" && item.source) sources.add(item.source);
      }
    const proposals = result.proposals.map((change) => {
      const links = Array.from(sources, (id) =>
        formatThreadLink(
          { environmentId: view.project.environmentId, threadId: id },
          gt`Source chat`,
        ),
      ).filter((link) => !change.body.includes(link));
      const body = links.length ? change.body + "\n\n" + links.join(" · ") : change.body;
      return { ...change, body };
    });
    setReview({ ...result, proposals });
    setSaved(0);
    setIndex(0);
    setEditing(false);
    view.dirty(proposals.length > 0);
  }
  function next(approved: boolean) {
    if (!review) return;
    if (approved) setSaved(saved + 1);
    setIndex(index + 1);
    setEditing(false);
    view.dirty(index + 1 < review.proposals.length);
  }
  if (follow && job) {
    const stale =
      library.version !== job.input.version ||
      job.input.notes.some(
        ({ path, revision }) =>
          !library.notes.some((n) => n.path === path && n.revision === revision),
      );
    const pending = job.phase === "waiting" || job.phase === "running";
    return (
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-4 p-5 text-center">
        {job.phase === "running" ? (
          <LoaderCircleIcon className="size-6 animate-spin text-primary" />
        ) : (
          <BotIcon className="size-6 text-primary" />
        )}
        <h3 className="font-semibold">
          {job.phase === "waiting"
            ? gt`Review after reply`
            : job.phase === "running"
              ? gt`Reviewing…`
              : job.phase === "failed"
                ? gt`Review failed`
                : gt`Review ready`}
        </h3>
        <p className="text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere text-muted-foreground">
          {job.phase === "failed"
            ? job.error
            : stale
              ? gt`Project context changed. Start a new review.`
              : job.phase === "done"
                ? job.review.summary
                : gt`The librarian will review the next reply once. Keep this chat open.`}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={follow.cancel}>
            {pending
              ? gt`Cancel review`
              : job.phase === "failed" || stale
                ? gt`New review`
                : gt`Discard`}
          </Button>
          {job.phase === "done" && !stale ? (
            <Button
              type="button"
              size="sm"
              data-brain-primary
              onClick={() => {
                accept(job.review, job.input.useChat, job.input.useTray);
                follow.cancel();
              }}
            >{gt`View review`}</Button>
          ) : null}
        </div>
      </div>
    );
  }
  if (review && editing && proposal)
    return (
      <BrainNoteEditor
        key={proposal.path}
        view={view}
        initial={proposal}
        back={() => setEditing(false)}
        skip={() => next(false)}
        done={() => next(true)}
      >
        {gt`Review suggestion`} · {index + 1}/{review.proposals.length}
      </BrainNoteEditor>
    );
  if (review)
    return (
      <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
        <div className="flex items-center gap-2 font-medium">
          <BotIcon className="size-5 text-primary" />
          {proposal ? gt`Proposed changes` : gt`Review complete`}
        </div>
        <p className="text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">
          {review.summary}
        </p>
        {proposal ? (
          <div className="divide-y rounded-xl border">
            {review.proposals.slice(index).map((change, i) => (
              <div key={change.path} className="flex items-start gap-3 p-3">
                <FileTextIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate text-sm font-medium">{change.path}</p>
                  <p className={hint}>{change.reason}</p>
                </div>
                <Button
                  size="sm"
                  type="button"
                  variant="outline"
                  aria-label={gt`Review` + " " + change.path}
                  onClick={() => {
                    const reordered = review.proposals
                      .toSpliced(index + i, 1)
                      .toSpliced(index, 0, change);
                    setReview({ ...review, proposals: reordered });
                    setEditing(true);
                  }}
                >
                  {gt`Review`}
                  <ChevronRightIcon />
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm">
            <CheckIcon className="size-4 text-success" />
            {gt`Notes saved`} · {saved}
          </p>
        )}
        <footer className="mt-auto flex flex-wrap justify-end gap-2 border-t pt-3">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              view.leave(() => {
                setReview(null);
                setEditing(false);
              })
            }
          >{gt`New review`}</Button>
          {proposal ? (
            <Button type="button" size="sm" data-brain-primary onClick={() => setEditing(true)}>
              {gt`Review suggestion`} · {index + 1}/{review.proposals.length}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={() => view.go("notes")}
            >{gt`View notes`}</Button>
          )}
        </footer>
      </div>
    );
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 p-4 sm:p-5">
      <div className="space-y-1">
        <h3 className="flex items-center gap-2 font-semibold">
          <BotIcon className="size-5 text-primary" />
          {gt`Review project memory`}
        </h3>
        <p className="text-sm leading-relaxed text-muted-foreground">{gt`Find decisions, stale facts and open questions. Review each proposed file before saving.`}</p>
      </div>
      <div className="divide-y rounded-xl border text-sm">
        <label className="flex items-center gap-3 px-3 py-2.5">
          <FileTextIcon className="size-4 text-muted-foreground" />
          <span className="min-w-0 flex-1">
            {gt`Include project notes`} · {library.notes.length}
            <span className={"block " + hint}>
              {useNotes
                ? gt`Up to 64,000 characters, starting with selected and pinned notes.`
                : gt`To share specific notes, add them to the tray and include it below.`}
            </span>
          </span>
          <input
            type="checkbox"
            aria-label={gt`Include project notes`}
            checked={useNotes}
            className="accent-primary"
            disabled={busy || !library.notes.length}
            onChange={(e) => setNotes(e.target.checked)}
          />
        </label>
        <label className="flex items-center gap-3 px-3 py-2.5">
          <MessagesSquareIcon className="size-4 text-muted-foreground" />
          <span className="min-w-0 flex-1">
            {gt`Include recent conversation`}
            <span className={"block " + hint}>
              {threadId
                ? gt`Up to 24 recent messages from this chat.`
                : gt`Start a chat to include its messages.`}
            </span>
          </span>
          <input
            type="checkbox"
            aria-label={gt`Include recent conversation`}
            checked={useChat}
            className="accent-primary"
            disabled={busy || !threadId}
            onChange={(e) => setChat(e.target.checked)}
          />
        </label>
        <label className="flex items-center gap-3 px-3 py-2.5">
          <LayersIcon className="size-4 text-muted-foreground" />
          <span className="min-w-0 flex-1">
            {gt`Include enabled tray items`} · {tray.count}
            {useTray && (tray.missing || tray.overBudget) ? (
              <span
                className={"block " + hint}
              >{gt`Check missing or oversized tray items first.`}</span>
            ) : null}
          </span>
          <input
            type="checkbox"
            aria-label={gt`Include enabled tray items`}
            checked={useTray}
            className="accent-primary"
            disabled={busy || !tray.count}
            onChange={(e) => setTray(e.target.checked)}
          />
        </label>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {gt`Focus (optional)`}
        <Textarea
          rows={3}
          maxLength={2000}
          disabled={busy}
          value={guidance}
          onChange={(e) => {
            setGuidance(e.target.value);
            view.dirty(Boolean(e.target.value));
          }}
          placeholder={gt`For example, update the launch plan and flag unresolved decisions.`}
        />
      </label>
      <footer className="mt-auto flex flex-wrap items-center gap-3 border-t pt-3">
        <div className={"min-w-40 flex-1 " + hint}>
          {model && write ? (
            <>
              <span className="block font-medium text-foreground">Codex · {model.model}</span>
              {gt`Runs a separate read-only agent with these sources. Uses your Codex allowance.`}
            </>
          ) : write ? (
            gt`Enable a Codex model to run the librarian.`
          ) : (
            gt`This connection has read-only file access.`
          )}
        </div>
        {follow && useChat && threadId && model && write ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={Boolean(blocked)}
            title={gt`The librarian will review the next reply once. Keep this chat open.`}
            onClick={() => void start(true)}
          >{gt`After next reply`}</Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          data-brain-primary
          disabled={Boolean(blocked)}
          onClick={() => void start()}
        >
          {busy ? <LoaderCircleIcon className="animate-spin" /> : <BotIcon />}
          {busy ? gt`Reviewing…` : gt`Start review`}
        </Button>
      </footer>
    </div>
  );
}
