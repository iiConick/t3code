import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { useAtomValue } from "@effect/atom-react";
import {
  CheckIcon,
  ChevronDownIcon,
  LayersIcon,
  LightbulbIcon,
  LoaderCircleIcon,
  PencilLineIcon,
  Undo2Icon,
  XIcon,
} from "lucide-react";
import { useGT } from "gt-react";
import type {
  ClarificationStyle,
  ComposerSkill,
  EnvironmentId,
  ModelSelection,
  ProjectId,
  ServerProviderSkill,
  SkillStudioInput,
  SkillStudioResult,
  ThreadId,
} from "@t3tools/contracts";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useAtomCommand } from "~/state/use-atom-command";
import type { ProviderInstanceEntry } from "~/providerInstances";
import { Button } from "../ui/button";
import { Dialog, DialogDescription, DialogPopup, DialogTitle } from "../ui/dialog";
import { Textarea } from "../ui/textarea";
import { studioCommand } from "./SkillStudio";
import { selectedSkills, selectedLearning, subscribeToSkills } from "./companion/skills";
import { useBrainActions } from "./ProjectBrain";
import { librarianModel } from "./projectBrain.logic";
import { ComposerBanner } from "./ComposerBanner";
import {
  composerHint,
  datasetNames,
  draftSkills,
  editablePrompt,
  preservesComposerReferences,
  removeSkillMention,
  savedFormat,
} from "./composerAssistance.logic";

type FileInfo = { readonly id: string; readonly name: string };
type Props = {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  threadId: ThreadId | null;
  modelSelection: ModelSelection;
  providers: readonly ProviderInstanceEntry[];
  skills: readonly ServerProviderSkill[];
  files: readonly FileInfo[];
  images: readonly FileInfo[];
  prompt: string;
  passive: boolean;
  clarification: ClarificationStyle;
  open: boolean;
  close: () => void;
  replace: (original: string, next: string) => boolean;
};
type Request = (
  input: Extract<SkillStudioInput, { action: "enhance" | "sources" }>,
  signal: AbortSignal,
) => Promise<SkillStudioResult>;
type Source = { label: string; text: string; remove?: () => void };
const textStyle = "select-text text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere";
const hintStyle = "text-xs leading-relaxed text-muted-foreground";

function SourceList({
  sources,
  selection,
}: {
  sources: readonly Source[];
  selection?:
    | { excluded: readonly string[]; disabled: boolean; toggle: (label: string) => void }
    | undefined;
}) {
  const gt = useGT();
  return (
    <div className="max-h-44 space-y-1 overflow-auto rounded-md bg-muted/40 px-3 py-2">
      {sources.map(({ label, text, remove }) => (
        <div key={label} className="flex min-w-0 items-start gap-2">
          {selection ? (
            <input
              type="checkbox"
              className="mt-1.5 accent-primary"
              aria-label={label}
              checked={!selection.excluded.includes(label)}
              disabled={selection.disabled}
              onChange={() => selection.toggle(label)}
            />
          ) : null}
          <details className="min-w-0 flex-1">
            <summary className="cursor-pointer py-1 text-xs font-medium wrap-anywhere">
              {label}
            </summary>
            <div className={textStyle + " pb-2"}>{text}</div>
          </details>
          {remove ? (
            <Button
              type="button"
              size="icon-xs"
              variant="ghost-muted"
              onClick={remove}
              aria-label={gt`Remove ${{ name: label }}`}
            >
              <XIcon />
            </Button>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function EnhanceDialog({
  prompt,
  model,
  projectId,
  threadId,
  clarification,
  loading,
  sources,
  files,
  request,
  close,
  apply,
}: {
  prompt: string;
  model: ModelSelection | null;
  projectId: ProjectId;
  threadId: ThreadId | null;
  clarification: ClarificationStyle;
  loading: boolean;
  sources: readonly Source[];
  files: readonly FileInfo[];
  request: Request | null;
  close: () => void;
  apply: (before: string, next: string) => boolean;
}) {
  const gt = useGT();
  const [snapshot] = useState(() => ({ raw: prompt, ...editablePrompt(prompt) }));
  const original = snapshot.text;
  const [excluded, setExcluded] = useState<readonly string[]>([]);
  const [revised, setRevised] = useState(original);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [generated, setGenerated] = useState<{ prompt: string; signature: string } | null>(null);
  const active = useRef<AbortController | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Close the editor's isolated request when a draft or provider is switched.
  useEffect(() => () => active.current?.abort(), [active]);
  const context = [
    ...sources
      .filter((source) => !excluded.includes(source.label))
      .map((source) => source.label + "\n" + source.text),
    ...files.map((file) => "Attachment name: " + file.name),
  ].join("\n\n");
  const signature = JSON.stringify([
    context,
    clarification,
    model?.instanceId,
    model?.model,
    files.map((file) => file.id),
  ]);
  const stale =
    snapshot.raw !== prompt || (generated !== null && generated.signature !== signature);
  const restored = snapshot.restore(revised);
  const valid = restored.length <= 48000 && preservesComposerReferences(snapshot.raw, restored);
  const tooLong = context.length > 48000;
  async function enhance() {
    if (!request || !model || active.current || stale || tooLong || loading) return;
    const controller = new AbortController();
    active.current = controller;
    setError("");
    setPending(true);
    try {
      const result = await request(
        {
          action: "enhance",
          projectId,
          threadId,
          modelSelection: model,
          prompt: original,
          sources: context,
          clarification,
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (result.action === "enhance") {
        setGenerated({ prompt: result.result.prompt, signature });
        setRevised(result.result.prompt);
        setQuestion(result.result.question);
      }
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : gt`Your draft is unchanged. Try again.`);
    }
    if (!controller.signal.aborted) {
      active.current = null;
      setPending(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value) close();
      }}
    >
      <DialogPopup
        className="max-h-[min(88dvh,760px)] max-w-[790px] overflow-hidden"
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 border-b px-5 py-4 pr-12">
          <DialogTitle>{gt`Enhance prompt`}</DialogTitle>
          <DialogDescription>{gt`Review and edit the revision. Nothing sends until you choose Send in chat.`}</DialogDescription>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
          {!model ? (
            <p
              className={hintStyle}
            >{gt`Edit the draft below. Enable a Codex model in this project for AI revisions.`}</p>
          ) : null}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-1.5">
              <p className="text-sm font-medium">{gt`Original`}</p>
              <p className="max-h-28 select-text overflow-y-auto rounded-lg border bg-muted/40 px-3 py-1.5 text-sm leading-5 whitespace-pre-wrap wrap-anywhere md:max-h-48 md:flex-1 md:basis-0">
                {original}
              </p>
            </div>
            <div className="space-y-4 empty:hidden md:order-last md:col-span-2">
              {sources.length > 0 ? (
                <div className="space-y-1">
                  {model ? (
                    <p
                      className={hintStyle}
                    >{gt`Choose which excerpts the editor can use. Your chat context stays the same.`}</p>
                  ) : null}
                  <SourceList
                    sources={sources.map(({ label, text }) => ({ label, text }))}
                    selection={
                      model
                        ? {
                            excluded,
                            disabled: pending || generated !== null || loading,
                            toggle: (label) =>
                              setExcluded(
                                excluded.includes(label)
                                  ? excluded.filter((item) => item !== label)
                                  : [...excluded, label],
                              ),
                          }
                        : undefined
                    }
                  />
                </div>
              ) : null}
              {files.length > 0 ? (
                <div className={hintStyle}>
                  <p>{gt`Only attachment names go to the editor. Original files stay attached.`}</p>
                  <p className="mt-1 wrap-anywhere">{files.map((f) => f.name).join(", ")}</p>
                </div>
              ) : null}
              {model ? (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
                  <div className="min-w-40 flex-1">
                    <span className="break-all font-mono text-xs">Codex · {model.model}</span>
                    <p
                      className={hintStyle}
                    >{gt`Generate a revision using the text above and your model allowance.`}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={
                      stale ||
                      loading ||
                      pending ||
                      tooLong ||
                      revised !== (generated?.prompt ?? original)
                    }
                    onClick={enhance}
                  >
                    {pending || loading ? (
                      <LoaderCircleIcon className="animate-spin" />
                    ) : (
                      <PencilLineIcon />
                    )}
                    {gt`Generate revision`}
                  </Button>
                </div>
              ) : null}
              {tooLong ? (
                <p className="text-sm text-destructive">{gt`Reduce the selected context before generating a revision.`}</p>
              ) : null}
              {question ? (
                <div className="space-y-1 rounded-lg bg-muted/40 p-3 text-sm">
                  <p className="font-medium">{gt`Consider clarifying`}</p>
                  <p className={textStyle}>{question}</p>
                </div>
              ) : null}
            </div>
            <label className="flex min-w-0 flex-col gap-1.5 text-sm">
              <span className="font-medium">{gt({ context: "edited prompt" })`Revision`}</span>
              <Textarea
                rows={6}
                maxLength={48000}
                readOnly={pending}
                value={revised}
                onChange={(e) => setRevised(e.target.value)}
              />
            </label>
          </div>
          {generated && revised === original && !question ? (
            <p className={hintStyle}>{gt`Your prompt is already clear.`}</p>
          ) : null}
          {error || stale || !valid ? (
            <p role="alert" className="text-sm text-destructive">
              {stale
                ? gt`The draft changed. Reopen the editor to use the latest text.`
                : !valid
                  ? gt`Keep the original mentions, skills and links in order. Commands cannot be applied.`
                  : error}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t px-5 py-3">
          <Button type="button" variant="outline" onClick={close}>{gt`Keep original`}</Button>
          <Button
            type="button"
            disabled={stale || !valid || pending || !revised.trim() || revised === original}
            onClick={() => {
              if (apply(snapshot.raw, restored)) close();
              else setError(gt`The draft changed. Reopen the editor to use the latest text.`);
            }}
          >
            <CheckIcon />
            {gt`Use revision`}
          </Button>
        </div>
      </DialogPopup>
    </Dialog>
  );
}

export default function ComposerAssistance({
  aimaxKey,
  providers,
  ...props
}: Props & { aimaxKey: string }) {
  const { environmentId, projectId, threadId, modelSelection } = props;
  const local = useSyncExternalStore(
    subscribeToSkills,
    () => selectedSkills(aimaxKey, props.prompt),
    () => null,
  );
  const learning = useSyncExternalStore(
    subscribeToSkills,
    () => selectedLearning(aimaxKey, props.prompt),
    () => undefined,
  );
  const allowed = useAtomValue(studioCommand.permissionAtom(environmentId, { action: "sources" }));
  const run = useAtomCommand(studioCommand, { reportFailure: false });
  const request: Request = async (input, signal) => {
    const result = await run({ environmentId, input }, { signal });
    if (result._tag === "Failure") throw squashAtomCommandFailure(result);
    return result.value;
  };
  return (
    <ComposerAssistanceView
      {...props}
      local={local}
      learning={learning}
      model={allowed ? librarianModel(providers, modelSelection) : null}
      request={allowed ? request : null}
      key={JSON.stringify([
        environmentId,
        projectId,
        threadId,
        modelSelection.instanceId,
        modelSelection.model,
      ])}
    />
  );
}

export function ComposerAssistanceView({
  prompt,
  local,
  learning,
  model,
  modelSelection,
  threadId,
  projectId,
  passive,
  clarification,
  open,
  close,
  replace,
  request,
  skills,
  files,
  images,
}: Omit<Props, "providers" | "environmentId"> & {
  local?: ReturnType<typeof selectedSkills>;
  learning?: ReturnType<typeof selectedLearning>;
  request: Request | null;
  model: ModelSelection | null;
}) {
  const gt = useGT();
  const brain = useBrainActions();
  const [expanded, setExpanded] = useState(false);
  const [dismissed, setDismissed] = useState<readonly string[]>([]);
  const [undo, setUndo] = useState<{ before: string; after: string } | null>(null);
  if (undo && undo.after !== prompt) setUndo(null);
  function apply(before: string, after: string) {
    if (before !== prompt || after.length > 48000 || !replace(before, after)) return false;
    setUndo({ before, after });
    return true;
  }
  const needed = passive || open;
  const mentions = needed ? draftSkills(prompt, skills) : [];
  const refs = mentions
    .filter(
      (s) =>
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s.name) && s.name.length <= 64 && s.path.length <= 4096,
    )
    .slice(0, 8)
    .map(({ name, path }) => ({ name, path }));
  const lookup = request && refs.length ? JSON.stringify([refs, open]) : "";
  const [resolved, setResolved] = useState<{
    key: string;
    items: readonly ComposerSkill[];
  } | null>(null);
  if (resolved && resolved.key !== lookup) setResolved(null);
  const [settled, setSettled] = useState("");
  const load = useEffectEvent((signal: AbortSignal) => {
    if (!request) return;
    void request(
      { action: "sources", threadId, projectId, modelSelection, skills: refs },
      signal,
    ).then(
      (result) => {
        if (!signal.aborted && result.action === "sources")
          setResolved({ key: lookup, items: result.skills });
      },
      () => {
        if (!signal.aborted) setResolved({ key: lookup, items: [] });
      },
    );
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Resolve explicit skill mentions on the host only when the selection changes or the editor opens.
  useEffect(() => {
    if (!lookup) return;
    const controller = new AbortController();
    const timer = setTimeout(() => load(controller.signal), open ? 0 : 450);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [lookup, open]);
  const current = lookup && resolved?.key === lookup ? resolved : null;
  const loading = Boolean(lookup && !current);
  const selected = current?.items ?? [];
  const activeSkills = needed ? (local?.skills ?? []) : [];
  const selectedStyle =
    selected.find((item) => item.clarification)?.clarification ??
    activeSkills.find((item) => item.learning?.clarification)?.learning?.clarification ??
    clarification;
  const attachments = [...files, ...images];
  const sources: Source[] = [];
  for (const mention of mentions) {
    const skill = selected.find((item) => item.name === mention.name);
    if (!skill && !mention.description) continue;
    sources.push({
      label: "$" + mention.name,
      text: skill?.instructions ?? mention.description,
      remove: () => apply(prompt, removeSkillMention(prompt, mention)),
    });
  }
  for (const [index, item] of activeSkills.entries()) {
    sources.push({
      label: gt`AIMAX · ${{ number: index + 1 }} · ${{ name: item.name }}`,
      text: item.instructions,
      remove: () => local?.remove?.(item.id),
    });
  }
  for (const [index, item] of (learning?.preferences ?? []).entries()) {
    sources.push({
      label: gt`Preference · ${{ number: index + 1 }}`,
      text: item.instruction,
      remove: () => learning?.omit(item.topic),
    });
  }
  for (const pin of brain?.pinned ?? []) {
    sources.push({ label: pin.path, text: pin.body, remove: () => brain?.skipPin(pin.path) });
  }
  const format =
    passive && !loading && selectedStyle !== "manual" && mentions.length + activeSkills.length === 1
      ? savedFormat(
          prompt,
          [...selected, ...activeSkills].map((item) => item.instructions),
        )
      : null;
  const hint =
    passive && !loading
      ? composerHint(
          prompt,
          files.map((f) => f.name),
          selectedStyle,
          sources.map((source) => source.text),
        )
      : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Keep local hints quiet until the user has paused typing.
  useEffect(() => {
    if (!hint || dismissed.includes(hint)) return;
    const timer = setTimeout(() => setSettled(prompt), 650);
    return () => clearTimeout(timer);
  }, [prompt, hint, dismissed]);
  const visible = hint && !dismissed.includes(hint) && settled === prompt ? hint : null;
  const showSources = passive && sources.length > 0;
  return (
    <>
      {open ? (
        <EnhanceDialog
          prompt={prompt}
          projectId={projectId}
          threadId={threadId}
          model={model}
          clarification={selectedStyle}
          sources={sources}
          files={attachments}
          loading={loading}
          close={close}
          apply={apply}
          request={request}
        />
      ) : null}
      {undo || visible || showSources ? (
        <ComposerBanner.Attachment>
          <ComposerBanner.Root variant="info" density="comfortable">
            <ComposerBanner.Row layout="wrap-actions">
              <ComposerBanner.Icon>
                {visible ? <LightbulbIcon /> : undo ? <CheckIcon /> : <LayersIcon />}
              </ComposerBanner.Icon>
              <ComposerBanner.Content>
                {undo ? (
                  gt`Prompt updated`
                ) : visible === "dataset" ? (
                  gt`Which dataset should the analysis use?`
                ) : visible === "audience" ? (
                  gt`Who is the presentation for?`
                ) : visible === "format" ? (
                  gt`Would a particular output format help?`
                ) : (
                  <span className="truncate">
                    {format
                      ? sources[0]?.label + " · " + format
                      : sources.map((source) => source.label).join(" · ")}
                  </span>
                )}
              </ComposerBanner.Content>
              <ComposerBanner.Actions>
                {undo ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      if (replace(undo.after, undo.before)) setUndo(null);
                    }}
                  >
                    <Undo2Icon />
                    {gt`Undo`}
                  </Button>
                ) : null}
                {showSources ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    aria-expanded={expanded}
                    onClick={() => setExpanded(!expanded)}
                  >
                    {gt`Context`} ({sources.length})<ChevronDownIcon />
                  </Button>
                ) : null}
                {undo || visible ? (
                  <ComposerBanner.Dismiss
                    type="button"
                    aria-label={gt`Dismiss`}
                    onClick={() => {
                      if (undo) setUndo(null);
                      else if (visible) setDismissed([...dismissed, visible]);
                    }}
                  />
                ) : null}
              </ComposerBanner.Actions>
            </ComposerBanner.Row>
            {visible && !undo ? (
              <div className="flex flex-wrap gap-1 px-2 pb-1">
                {(visible === "dataset"
                  ? datasetNames(files.map((f) => f.name)).map((name) => ({
                      label: name,
                      instruction: gt`Use ${{ name }}.`,
                    }))
                  : visible === "audience"
                    ? [
                        { label: gt`Executives`, instruction: gt`Write for executives.` },
                        { label: gt`Researchers`, instruction: gt`Write for researchers.` },
                        {
                          label: gt`General public`,
                          instruction: gt`Write for the general public.`,
                        },
                      ]
                    : [
                        { label: gt`Table`, instruction: gt`Present the results in a table.` },
                        { label: gt`Bullet points`, instruction: gt`Use bullet points.` },
                        { label: gt`Short summary`, instruction: gt`Give a short summary.` },
                      ]
                )
                  .slice(0, 4)
                  .map(({ label, instruction }) => (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      key={label}
                      onClick={() => {
                        if (apply(prompt, prompt.trimEnd() + "\n\n" + instruction))
                          setDismissed([...dismissed, visible]);
                      }}
                    >
                      <span className="max-w-44 truncate">{label}</span>
                    </Button>
                  ))}
              </div>
            ) : null}
            {showSources && expanded ? (
              <div className="px-2 pb-1">
                <SourceList sources={sources} />
              </div>
            ) : null}
          </ComposerBanner.Root>
        </ComposerBanner.Attachment>
      ) : null}
    </>
  );
}
