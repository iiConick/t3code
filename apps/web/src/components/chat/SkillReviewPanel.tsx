import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useGT } from "gt-react";
import {
  ArrowLeftIcon,
  CheckIcon,
  HistoryIcon,
  LoaderCircleIcon,
  BookOpenCheckIcon,
} from "lucide-react";
import type {
  SkillDocument,
  SkillDraft,
  SkillReviewContext,
  SkillStudioInput,
  SkillStudioResult,
  SkillStudioState,
  ThreadId,
} from "@t3tools/contracts";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { TextChanges } from "./TextChanges";
import type { SkillSource } from "./SkillStudio";

const hint = "text-xs leading-relaxed text-muted-foreground";
const excerpt =
  "max-h-32 select-text overflow-y-auto rounded-md bg-muted/40 p-2.5 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere";
const blank: SkillReviewContext = { examples: [], notes: "" };
type Review = Extract<SkillStudioResult, { action: "review" }>;
type Request = (input: SkillStudioInput, signal: AbortSignal) => Promise<SkillStudioResult>;

function Changes({ original, draft }: { original: SkillDocument; draft: SkillDraft }) {
  const gt = useGT();
  return (
    <div className="grid min-w-0 gap-2">
      {original.description !== draft.description ? (
        <>
          <span className="text-xs font-medium">{gt`When to use it`}</span>
          <TextChanges before={original.description} after={draft.description} />
        </>
      ) : null}
      {original.instructions !== draft.instructions ? (
        <>
          <span className="text-xs font-medium">{gt`Instructions`}</span>
          <div className="flex max-h-64 min-h-0">
            <TextChanges before={original.instructions} after={draft.instructions} />
          </div>
        </>
      ) : null}
    </div>
  );
}

function Examples({ source, context }: { source: SkillSource; context: SkillReviewContext }) {
  const gt = useGT();
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium">
        {source.role === "user" ? gt`Selected prompt` : gt`Selected reply`}
      </p>
      <blockquote className={excerpt}>{source.text}</blockquote>
      {context.examples.length ? (
        <details>
          <summary className="cursor-pointer text-sm">
            {gt`Nearby messages`} ({context.examples.length})
          </summary>
          <div className="mt-2 max-h-52 space-y-2 overflow-y-auto">
            {context.examples.map((item) => (
              <blockquote key={item.id} className={excerpt}>
                <span className="block text-xs font-medium text-muted-foreground">
                  {item.role === "user" ? gt`Prompt` : gt`Reply`}
                </span>
                {item.text}
              </blockquote>
            ))}
          </div>
        </details>
      ) : null}
      {context.notes ? (
        <details>
          <summary className="cursor-pointer text-sm">{gt`Project notes`}</summary>
          <blockquote className={excerpt}>{context.notes}</blockquote>
        </details>
      ) : null}
    </div>
  );
}

export function SkillReviewPanel({
  skill,
  state,
  model,
  source,
  threadId,
  local,
  request,
  edit,
  save,
  back,
  saving,
}: {
  skill: SkillDocument;
  state: SkillStudioState;
  model: string | null;
  source: SkillSource | null;
  threadId: ThreadId | null;
  local?: {
    hidden: readonly string[];
    history: readonly { revision: string; instructions: string }[];
  };
  request: Request | null;
  edit: (draft: SkillDraft) => void;
  save: (draft: SkillDraft, hiddenId?: string) => void;
  back: () => void;
  saving: boolean;
}) {
  const gt = useGT();
  const [guidance, setGuidance] = useState("");
  const [nearby, setNearby] = useState(true);
  const [notes, setNotes] = useState(false);
  const [preview, setPreview] = useState<SkillReviewContext | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [version, setVersion] = useState<SkillDraft | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const requestPreview = useEffectEvent((signal: AbortSignal) => {
    if (!source || !request || !threadId) return;
    void request(
      {
        action: "preview",
        threadId,
        messageId: source.messageId,
        context: nearby,
        projectNotes: notes,
      },
      signal,
    ).then(
      (result) => {
        if (!signal.aborted && result.action === "preview") setPreview(result.context);
      },
      (cause: unknown) => {
        if (!signal.aborted)
          setError(cause instanceof Error ? cause.message : gt`Could not load the preview.`);
      },
    );
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Preview only the selected host data and abort it on navigation or a context change.
  useEffect(() => {
    const controller = new AbortController();
    if (source && (nearby || notes)) requestPreview(controller.signal);
    return () => controller.abort();
  }, [source, nearby, notes]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- A reviewer belongs to one open skill and must stop when its panel closes.
  useEffect(() => () => active.current?.abort(), [active]);
  const context = nearby || notes ? preview : blank;
  const busy = saving || pending;
  const proposal = review?.review;
  const draft =
    version ??
    (proposal?.decision === "change"
      ? { instructions: proposal.instructions, description: proposal.description }
      : null);
  async function start(input: SkillStudioInput) {
    if (!request || active.current) return;
    const control = new AbortController();
    active.current = control;
    setPending(true);
    setError("");
    try {
      const result = await request(input, control.signal);
      if (control.signal.aborted) return;
      if (result.action === "version") setVersion(result.draft);
      if (result.action === "review")
        setReview(
          local?.hidden.includes(result.id) && result.review?.decision === "change"
            ? { ...result, review: null }
            : result,
        );
      top.current?.scrollIntoView({ block: "nearest" });
    } catch (cause) {
      if (!control.signal.aborted)
        setError(
          cause instanceof Error
            ? cause.message
            : gt`Could not reach the skill manager. Try again.`,
        );
    } finally {
      if (active.current === control) {
        active.current = null;
        setPending(false);
      }
    }
  }
  function reviewSelection() {
    if (!source || !context || !model || !threadId) return;
    const example = {
      reviewer: model,
      threadId,
      guidance,
      sourceRole: source.role,
      selection: source.text,
      context,
    };
    void start(
      local
        ? {
            action: "reviewLocal",
            ...example,
            name: skill.name,
            instructions: skill.instructions,
            learning: state.learning,
          }
        : {
            action: "review",
            ...example,
            scope: skill.scope,
            name: skill.name,
            revision: skill.revision,
            version: state.version,
          },
    );
  }
  return (
    <div className="space-y-4">
      <div ref={top} className="flex flex-wrap items-center justify-between gap-2">
        <code className="break-all text-sm font-medium">
          {local ? skill.name : "$" + skill.name}
        </code>
        <Button variant="ghost-muted" size="sm" disabled={saving} onClick={back}>
          <ArrowLeftIcon />
          {gt`Edit skill`}
        </Button>
      </div>
      {review || version ? (
        <div className="space-y-3">
          {review ? (
            <div className="space-y-2">
              <p className="text-sm font-medium">
                {!proposal
                  ? gt`This suggestion is hidden.`
                  : proposal.decision === "covered"
                    ? gt`Already in this skill`
                    : proposal.decision === "unchanged"
                      ? gt`No change recommended`
                      : gt`Proposed changes`}
              </p>
              {proposal ? (
                <>
                  <p className="select-text text-sm leading-relaxed">{proposal.reason}</p>
                  {proposal.evidence ? (
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-muted-foreground">{gt`Evidence`}</p>
                      <blockquote className={excerpt + " border-l-2 border-primary/40"}>
                        {proposal.evidence}
                      </blockquote>
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : null}
          {draft ? <Changes original={skill} draft={draft} /> : null}
          <div className="flex flex-wrap justify-end gap-2">
            {review && draft ? (
              <Button
                variant="ghost-muted"
                size="sm"
                disabled={busy}
                onClick={() => save(skill, review.id)}
              >{gt`Never suggest this again`}</Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                if (version) setVersion(null);
                else back();
              }}
            >
              {version ? gt`Back to history` : gt`Dismiss`}
            </Button>
            {draft ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => edit(draft)}
                >{gt`Edit first`}</Button>
                <Button size="sm" disabled={busy} onClick={() => save(draft)}>
                  <CheckIcon />
                  {version ? gt`Restore version` : gt`Accept and save`}
                </Button>
              </>
            ) : null}
          </div>
        </div>
      ) : source ? (
        <>
          <Examples source={source} context={context ?? blank} />
          <div className="grid gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={nearby}
                disabled={busy}
                onChange={(e) => {
                  setError("");
                  setPreview(null);
                  setNearby(e.target.checked);
                }}
              />
              {gt`Include nearby messages`}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={notes}
                disabled={busy}
                onChange={(e) => {
                  setError("");
                  setPreview(null);
                  setNotes(e.target.checked);
                }}
              />
              {gt`Attach project notes`}
            </label>
            <details className="text-sm">
              <summary className="cursor-pointer">{gt`Current skill`}</summary>
              <blockquote className={excerpt}>
                {[state.learning.focus, skill.description, skill.instructions]
                  .filter(Boolean)
                  .join("\n\n")}
              </blockquote>
            </details>
          </div>
          <label className="grid gap-1.5 text-sm font-medium">
            {gt`What should change?`}
            <Textarea
              value={guidance}
              disabled={busy}
              rows={2}
              maxLength={2000}
              placeholder={gt`Optional. Tell the reviewer what to keep for next time.`}
              onChange={(e) => setGuidance(e.target.value)}
            />
          </label>
          <p className={hint}>
            <code>{model}</code> ·{" "}
            {gt`This read-only agent uses your model allowance. Review the draft before saving.`}
          </p>
          <div className="flex justify-end gap-2">
            {pending ? (
              <Button
                variant="outline"
                onClick={() => {
                  active.current?.abort();
                  active.current = null;
                  setPending(false);
                }}
              >{gt`Cancel`}</Button>
            ) : null}
            <Button
              disabled={busy || !context || !model || source.text.length > 48000}
              onClick={reviewSelection}
            >
              {pending || (!context && !error) ? (
                <LoaderCircleIcon className="animate-spin" />
              ) : (
                <BookOpenCheckIcon />
              )}
              {gt`Review suggestion`}
            </Button>
          </div>
          {source.text.length > 48000 ? (
            <p
              role="alert"
              className="text-sm text-destructive"
            >{gt`Select less than 48,000 characters to make a skill.`}</p>
          ) : null}
        </>
      ) : (
        <div className="space-y-2">
          <p
            className={hint}
          >{gt`Compare a previous version with the current file. Restoring it also saves the current version.`}</p>
          {state.history.map((item) => (
            <div className="flex flex-wrap items-center gap-2 border-b py-2" key={item.revision}>
              <HistoryIcon className="size-4 text-muted-foreground" />
              <span className="mr-auto text-sm">{new Date(item.savedAt).toLocaleString()}</span>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  const saved = local?.history.find((h) => h.revision === item.revision);
                  if (saved)
                    setVersion({
                      description: skill.description,
                      instructions: saved.instructions,
                    });
                  else if (!local && threadId)
                    void start({
                      action: "version",
                      threadId,
                      scope: skill.scope,
                      name: skill.name,
                      revision: item.revision,
                    });
                }}
              >{gt({ context: "compare a saved skill version" })`Compare`}</Button>
            </div>
          ))}
        </div>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
