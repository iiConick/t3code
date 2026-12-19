import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useGT } from "gt-react";
import {
  ArrowLeftIcon,
  BookOpenIcon,
  CheckIcon,
  ChevronRightIcon,
  CopyIcon,
  FolderIcon,
  LoaderCircleIcon,
  MessagesSquareIcon,
  PenLineIcon,
  QuoteIcon,
  FilePenLineIcon,
  Undo2Icon,
  UserIcon,
  BookOpenCheckIcon,
  HistoryIcon,
} from "lucide-react";
import {
  DEFAULT_SKILL_LEARNING,
  type SkillLearning,
  type SkillStudioState,
} from "@t3tools/contracts";
import { SkillLearningControls } from "./SkillLearningControls";
import { SkillReviewPanel } from "./SkillReviewPanel";
import type {
  SkillDocument,
  SkillDraft,
  SkillScope,
  SkillStudioInput,
  SkillStudioResult,
  SkillSummary,
  ThreadId,
} from "@t3tools/contracts";
import { SaveToDashboard } from "../dashboard/SaveToDashboard";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { Dialog, DialogPopup, DialogTitle, DialogDescription } from "../ui/dialog";
import type { SkillSource } from "./SkillStudio";

type Props = {
  threadId: ThreadId;
  seed?: import("./SkillStudio").SkillSeed | null;
  project: string;
  model: string | null;
  source: SkillSource | null;
  writable: boolean;
  request: (input: SkillStudioInput, signal: AbortSignal) => Promise<SkillStudioResult>;
  close: () => void;
  insert: (text: string) => boolean;
};
const empty: SkillDraft = { description: "", instructions: "" };
const initialState: SkillStudioState = {
  version: "",
  learning: DEFAULT_SKILL_LEARNING,
  hidden: 0,
  history: [],
};
const field = "flex min-w-0 flex-col gap-1.5 text-sm font-medium";
const hint = "text-xs leading-relaxed text-muted-foreground font-normal";
const scopePath = { project: ".agents/skills/", personal: "$CODEX_HOME/skills/" };

export default function SkillStudioDialog({
  source: initialSource,
  seed,
  project,
  threadId,
  model,
  writable,
  request,
  close,
  insert,
}: Props) {
  const [source, setSource] = useState(initialSource);
  const gt = useGT();
  const [page, setPage] = useState<"library" | "create" | "edit" | "saved">(
    seed ? "edit" : source && !source.learn ? "create" : "library",
  );
  const [state, setState] = useState(seed?.update?.state ?? initialState);
  const [learning, setLearning] = useState<SkillLearning>(
    seed?.update?.state.learning ?? DEFAULT_SKILL_LEARNING,
  );
  const [panel, setPanel] = useState<"learn" | "history" | null>(null);
  const [items, setItems] = useState<readonly SkillSummary[] | null>(null);
  const [search, setSearch] = useState("");
  const [original, setOriginal] = useState<SkillDocument | null>(seed?.update?.skill ?? null);
  const [name, setName] = useState(seed?.name ?? "");
  const [scope, setScope] = useState<SkillScope>(seed?.update?.skill.scope ?? "project");
  const [draft, setDraft] = useState<SkillDraft>(
    seed ? { description: seed.description, instructions: seed.instructions } : empty,
  );
  const [undo, setUndo] = useState<SkillDraft | null>(null);
  const [guidance, setGuidance] = useState("");
  const [includeChat, setIncludeChat] = useState(!seed);
  const [projectNotes, setProjectNotes] = useState(!seed);
  const [refining, setRefining] = useState(false);
  const [discard, setDiscard] = useState<"close" | "library" | null>(null);
  const [pending, setBusy] = useState<SkillStudioInput["action"] | null>(null);
  const [error, setError] = useState("");
  const needsLibrary = page === "library" && items === null && !error;
  const busy = needsLibrary ? "list" : pending;
  const [copied, setCopied] = useState(false);
  const [refreshed, setRefreshed] = useState(true);
  const current = useRef<AbortController | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const refinement = useRef<HTMLDivElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reveal the new controls below long instructions without opening a touch keyboard.
  useLayoutEffect(() => {
    const panel = refinement.current;
    if (!refining || !panel) return;
    panel.scrollIntoView({ block: "nearest" });
    if (panel.ownerDocument.defaultView?.matchMedia("(pointer: fine)").matches) {
      panel.querySelector("textarea")?.focus({ preventScroll: true });
    }
  }, [refining]);
  const slug = name.trim().toLowerCase().replace(/\s+/g, "-");
  const valid =
    /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) &&
    !/^(con|aux|prn|nul|com[0-9]|lpt[0-9])$/.test(slug) &&
    slug.length <= 64;
  const tooLong = (source?.text.length ?? 0) > 48000;
  const changed =
    !original ||
    JSON.stringify(learning) !== JSON.stringify(state.learning) ||
    draft.instructions !== original.instructions ||
    draft.description !== original.description;
  const dirty =
    page === "edit" ? changed || Boolean(guidance) : page === "create" && Boolean(name || guidance);
  const location = scopePath[scope] + (slug || "…") + "/SKILL.md";

  async function run(input: SkillStudioInput, afterSave?: "learn" | "stay") {
    if (current.current) return;
    const control = new AbortController();
    current.current = control;
    setBusy(input.action);
    setError("");
    try {
      const result = await request(input, control.signal);
      if (control.signal.aborted) return;
      if (result.action === "draft") {
        if (page === "edit") setUndo(draft);
        setDraft(result.draft);
        setRefining(false);
        setGuidance("");
        setPage("edit");
      } else if (result.action === "open" || result.action === "save") {
        const skill = result.skill;
        const loaded = result.state ?? initialState;
        setState(loaded);
        setLearning(loaded.learning);
        setOriginal(skill);
        setName(skill.name);
        setScope(skill.scope);
        setDraft({ description: skill.description, instructions: skill.instructions });
        setUndo(null);
        setGuidance("");
        setCopied(false);
        if (result.action === "save") {
          setItems(null);
          setPanel(afterSave === "learn" ? "learn" : null);
          if (afterSave !== "learn") setSource(null);
          setRefining(false);
          setRefreshed(result.refreshed);
          setPage(afterSave ? "edit" : "saved");
        } else {
          setPanel(source?.learn && loaded.learning.mode === "assisted" && model ? "learn" : null);
          setRefining(Boolean(source && !source.learn && model));
          setIncludeChat(Boolean(source));
          setPage("edit");
        }
      }
      if (result.action !== "list") scroll.current?.scrollTo(0, 0);
    } catch (e) {
      if (!control.signal.aborted)
        setError(
          e instanceof Error ? e.message : gt`Could not reach the skill manager. Try again.`,
        );
    }
    if (current.current === control) {
      current.current = null;
      setBusy(null);
    }
  }
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- cancel the pending server request when its thread closes.
  useEffect(
    () => () => {
      current.current?.abort();
      current.current = null;
    },
    [current],
  );
  const loadLibrary = useEffectEvent((signal: AbortSignal) =>
    request({ action: "list", threadId }, signal),
  );
  const reportLibraryError = useEffectEvent((e: unknown) =>
    setError(e instanceof Error ? e.message : gt`Could not reach the skill manager. Try again.`),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fetch the library when it opens and abort the read if the user leaves.
  useEffect(() => {
    if (!needsLibrary) return;
    const controller = new AbortController();
    void loadLibrary(controller.signal).then(
      (result) => {
        if (!controller.signal.aborted && result.action === "list") setItems(result.items);
      },
      (e: unknown) => {
        if (!controller.signal.aborted) reportLibraryError(e);
      },
    );
    return () => controller.abort();
  }, [needsLibrary]);

  function leave(to: "close" | "library", confirmed = false) {
    if (busy === "save") return;
    if (!confirmed && (dirty || busy === "draft")) {
      setDiscard(to);
      return;
    }
    current.current?.abort();
    current.current = null;
    setBusy(null);
    setDiscard(null);
    if (to === "close") {
      close();
      return;
    }
    setPage("library");
    setError("");
    setSearch("");
    setOriginal(null);
    setState(initialState);
    setLearning(DEFAULT_SKILL_LEARNING);
    setPanel(null);
    setDraft(empty);
    setUndo(null);
    setName("");
    setScope("project");
    setGuidance("");
    setIncludeChat(true);
    setProjectNotes(true);
    setRefining(false);
  }
  function insertIntoChat(skillName: string, asText = false) {
    if (insert(asText ? draft.instructions + "\n" : "$" + skillName + " ")) close();
    else setError(gt`The composer is busy. Try again once it is ready.`);
  }
  function save(value: SkillDraft, after?: "learn" | "stay", hide?: string | null) {
    void run(
      {
        action: "save",
        threadId,
        name: slug,
        scope,
        description: value.description,
        instructions: value.instructions,
        revision: original?.revision ?? null,
        version: state.version,
        learning,
        ...(hide !== undefined ? { hide } : {}),
      },
      after,
    );
  }
  function learnFromSource() {
    if (!source) return;
    setSource({ ...source, learn: true });
    leave("library");
  }
  function closePanel() {
    setPanel(null);
    setError("");
    scroll.current?.scrollTo(0, 0);
  }
  function generate() {
    void run({
      action: "draft",
      threadId,
      scope,
      name: slug,
      selection: source?.text ?? "",
      messageId: source?.messageId ?? null,
      sourceRole: source?.role ?? null,
      context: includeChat,
      projectNotes,
      guidance,
      ...draft,
    });
  }
  function write() {
    setDraft({ description: "", instructions: source?.text ?? "" });
    setError("");
    setPage("edit");
    setRefining(false);
  }
  const filtered = items?.filter((s) =>
    (s.name + " " + s.description + " " + s.scope)
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const heading =
    panel === "learn"
      ? gt`Learn from this`
      : panel === "history"
        ? gt`Version history`
        : page === "library"
          ? gt`My skills`
          : page === "create"
            ? gt`Create skill`
            : page === "saved"
              ? gt`Skill saved`
              : original
                ? gt`Edit skill`
                : gt`Review skill`;
  const canGenerate =
    model &&
    valid &&
    !tooLong &&
    !busy &&
    (includeChat || source || guidance.trim() || draft.instructions.trim());
  const controls = (
    <div ref={refinement} className="scroll-mb-3 space-y-3">
      <label className={field}>
        {page === "edit" ? gt`What should change?` : gt`What should this skill capture?`}
        <Textarea
          value={guidance}
          rows={2}
          maxLength={2000}
          onChange={(e) => setGuidance(e.target.value)}
          placeholder={
            page === "edit"
              ? gt`For example, add a final check for unsupported claims.`
              : gt`Optional. Keep the structure, tone or steps that worked well.`
          }
        />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={includeChat}
          className="mt-1 accent-primary"
          onChange={(e) => setIncludeChat(e.target.checked)}
        />
        <span>
          {source ? gt`Include nearby messages` : gt`Include recent conversation`}
          <span className={"block " + hint}>
            {includeChat
              ? source
                ? gt`Uses up to nine messages around your selection.`
                : gt`Uses up to 16 recent messages from this chat.`
              : gt`No additional messages will be sent.`}
          </span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={projectNotes}
          className="mt-1 accent-primary"
          onChange={(e) => setProjectNotes(e.target.checked)}
        />
        <span>
          {gt`Attach project notes`}
          <span
            className={"block " + hint}
          >{gt`Includes short excerpts from AGENTS.md and README.md if present.`}</span>
        </span>
      </label>
      <p className={hint}>
        <span className="mr-1 rounded bg-muted px-1.5 py-0.5 font-mono">{model}</span>
        {gt`This read-only agent uses your model allowance. Review the draft before saving.`}
      </p>
    </div>
  );

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          if (discard) setDiscard(null);
          else leave("close");
        }
      }}
    >
      <DialogPopup
        initialFocus={(openType) =>
          openType === "touch" ? true : (scroll.current?.querySelector("input") ?? true)
        }
        className="max-h-[min(88dvh,790px)] max-w-[590px] overflow-hidden"
        onKeyDown={(e) => {
          if (
            e.key === "Enter" &&
            (e.ctrlKey || e.metaKey) &&
            !e.nativeEvent.isComposing &&
            !discard &&
            !busy
          ) {
            e.preventDefault();
            e.currentTarget.querySelector<HTMLButtonElement>("[data-skill-primary]")?.click();
          }
        }}
      >
        <div className="flex shrink-0 items-center gap-3 border-b px-5 py-4 pr-12">
          {page === "library" ? (
            <BookOpenIcon className="size-5 text-muted-foreground" />
          ) : (
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={busy === "save"}
              aria-label={gt`Back to skills`}
              onClick={() => leave("library")}
            >
              <ArrowLeftIcon />
            </Button>
          )}
          <div className="min-w-0">
            <DialogTitle>{heading}</DialogTitle>
            <DialogDescription>
              <span className="block truncate">{project}</span>
            </DialogDescription>
          </div>
        </div>
        <div
          ref={scroll}
          className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4"
        >
          {panel && original && writable ? (
            <SkillReviewPanel
              skill={original}
              state={state}
              model={model}
              source={panel === "learn" ? source : null}
              threadId={threadId}
              request={request}
              saving={!!busy}
              edit={(value) => {
                setUndo(draft);
                setDraft(value);
                setSource(null);
                closePanel();
              }}
              save={(value, hiddenId) => save(value, hiddenId ? "stay" : undefined, hiddenId)}
              back={closePanel}
            />
          ) : page === "library" ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-36 flex-1">
                  <Input
                    type="search"
                    aria-label={gt`Search skills`}
                    placeholder={gt`Search skills`}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                {writable ? (
                  <Button
                    disabled={busy !== null}
                    onClick={() => {
                      if (source?.learn) setSource({ ...source, learn: false });
                      setPage("create");
                      setError("");
                    }}
                  >
                    {source ? <QuoteIcon /> : <MessagesSquareIcon />}
                    {source ? gt`From selection` : gt`From this chat`}
                  </Button>
                ) : null}
              </div>
              {source && model ? (
                <p className={hint}>
                  {source.learn
                    ? gt`Choose the skill to learn from this message. You can review the example before starting.`
                    : gt`Choose a skill to refine with this selection, or create a new one.`}
                </p>
              ) : null}
              {busy ? (
                <div role="status" className="flex items-center gap-2 text-sm">
                  <LoaderCircleIcon className="size-4 animate-spin" />
                  {gt`Loading skills…`}
                </div>
              ) : null}
              {!busy && !error && !filtered?.length ? (
                <div className="px-4 py-8 text-center">
                  <BookOpenIcon className="mx-auto mb-3 size-7 text-muted-foreground" />
                  <p className="text-sm font-medium">
                    {search ? gt`No matching skills` : gt`Save a workflow you want to repeat`}
                  </p>
                  <p className={hint}>
                    {search
                      ? gt`Try a different name or keyword.`
                      : gt`Highlight a prompt or reply, or start with this conversation.`}
                  </p>
                </div>
              ) : null}
              {(["project", "personal"] as const).map((group) => {
                const matches = filtered?.filter((s) => s.scope === group);
                return matches?.length ? (
                  <section key={group}>
                    <h3 className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      {group === "project" ? (
                        <FolderIcon className="size-3.5" />
                      ) : (
                        <UserIcon className="size-3.5" />
                      )}
                      {group === "project" ? gt`Project` : gt`Personal`} · {matches.length}
                    </h3>
                    {matches.map((s) => (
                      <div key={s.name} className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busy !== null}
                          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2.5 text-left hover:bg-muted focus-visible:inset-ring-2 focus-visible:inset-ring-ring"
                          onClick={() =>
                            void run({ action: "open", threadId, scope: s.scope, name: s.name })
                          }
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-mono text-sm font-medium">
                              ${s.name}
                            </span>
                            <span className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                              {s.description}
                            </span>
                          </span>
                          <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
                        </button>
                        {!source ? (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={!!busy}
                            onClick={() => insertIntoChat(s.name)}
                          >{gt`Use in chat`}</Button>
                        ) : null}
                      </div>
                    ))}
                  </section>
                ) : null;
              })}
              <p
                className={hint}
              >{gt`Shows editable skills from the project and your personal Codex folder. Plugin skills stay with their provider.`}</p>
            </div>
          ) : page === "saved" ? (
            <div className="space-y-4 py-4">
              <div className="flex items-center gap-2 font-medium">
                <CheckIcon className="size-5 text-primary" />
                {gt`Ready to reuse`}
              </div>
              <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-3">
                <code className="min-w-0 flex-1 break-all text-sm">${slug}</code>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText("$" + slug);
                      setCopied(true);
                    } catch {
                      setError(gt`Select and copy the skill name manually.`);
                    }
                  }}
                >
                  {copied ? <CheckIcon /> : <CopyIcon />}
                  {copied ? gt`Copied` : gt`Copy mention`}
                </Button>
              </div>
              <p className="text-sm">
                {refreshed
                  ? gt`Use in chat adds the skill mention. Insert instructions puts the full text in your draft.`
                  : gt`Saved to disk. Restart the agent session to refresh skills, or insert the instructions now.`}
              </p>
              <Button variant="outline" size="sm" onClick={() => insertIntoChat(slug, true)}>
                <PenLineIcon />
                {gt`Insert instructions`}
              </Button>
              {original ? (
                <div>
                  <SaveToDashboard skill={original} />
                </div>
              ) : null}
              <p className={hint + " break-all font-mono"}>{location}</p>
            </div>
          ) : (
            <fieldset className="min-w-0 space-y-4" disabled={busy !== null || !writable}>
              {source && (page === "create" || refining) ? (
                <div className="rounded-lg border bg-muted/35 px-3.5 py-3">
                  <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <QuoteIcon className="size-3.5" />
                    {source.role === "user" ? gt`Selected prompt` : gt`Selected reply`}
                    {page === "create" && model ? (
                      <Button
                        size="xs"
                        className="ml-auto"
                        variant="outline"
                        onClick={learnFromSource}
                      >
                        <BookOpenCheckIcon />
                        {gt`Learn from this`}
                      </Button>
                    ) : null}
                    {page === "create" && model ? (
                      <Button size="xs" variant="ghost-muted" onClick={() => leave("library")}>
                        {gt`Update existing skill`}
                        <ChevronRightIcon />
                      </Button>
                    ) : null}
                  </div>
                  <blockquote className="max-h-24 overflow-y-auto whitespace-pre-wrap break-words text-sm leading-relaxed">
                    {source.text}
                  </blockquote>
                </div>
              ) : null}
              <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-[1fr_auto]">
                <label className={field}>
                  {gt`Skill name`}
                  <Input
                    font="mono"
                    maxLength={64}
                    spellCheck={false}
                    readOnly={Boolean(original)}
                    value={name}
                    placeholder="review-paper"
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <div className={field}>
                  <span>{gt`Available to`}</span>
                  <div className="flex flex-wrap gap-1 rounded-lg border bg-muted/50 p-0.5 [&_button]:flex-1">
                    {(["project", "personal"] as const).map((s) => (
                      <Button
                        key={s}
                        variant={scope === s ? "outline" : "ghost"}
                        size="sm"
                        aria-pressed={scope === s}
                        disabled={!!original && s !== scope}
                        onClick={() => setScope(s)}
                      >
                        {s === "project" ? <FolderIcon /> : <UserIcon />}
                        {s === "project" ? gt`Project` : gt`Personal`}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
              <p className={hint + " -mt-2 break-all"}>
                {name && !valid ? (
                  gt`Use letters, digits and single hyphens. Spaces become hyphens.`
                ) : (
                  <span className="font-mono">{location}</span>
                )}
              </p>
              {page === "edit" ? (
                <>
                  {source?.learn && model && original ? (
                    <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
                      <p className={hint}>
                        {learning.mode === "assisted"
                          ? gt`Review a proposed edit from a message you select. You approve every change.`
                          : gt`Enable Assisted learning to review this message. Your skill text stays unchanged until you approve a suggestion.`}
                      </p>
                      {learning.mode !== "assisted" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setLearning({ ...learning, mode: "assisted" })}
                        >{gt`Enable Assisted learning`}</Button>
                      ) : !changed ? (
                        <Button size="sm" variant="outline" onClick={() => setPanel("learn")}>
                          <BookOpenCheckIcon />
                          {gt`Learn from this`}
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                  <label className={field}>
                    {gt`When to use it`}
                    <Textarea
                      value={draft.description}
                      rows={2}
                      maxLength={1024}
                      placeholder={gt`Describe the task and when the agent should use this skill.`}
                      onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                    />
                  </label>
                  <label className={field}>
                    {gt`Instructions`}
                    <Textarea
                      value={draft.instructions}
                      rows={7}
                      maxLength={48000}
                      spellCheck={false}
                      size="sm"
                      placeholder={gt`Write the steps, inputs and expected result in Markdown.`}
                      onChange={(e) => setDraft({ ...draft, instructions: e.target.value })}
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {original && !changed && !refining && state.history.length > 0 ? (
                      <Button variant="outline" size="sm" onClick={() => setPanel("history")}>
                        <HistoryIcon />
                        {gt`Version history`}
                      </Button>
                    ) : null}
                    {model ? (
                      <Button
                        variant="outline"
                        size="sm"
                        aria-expanded={refining}
                        onClick={() => setRefining(!refining)}
                      >
                        <FilePenLineIcon />
                        {refining ? gt`Hide refinement` : gt`Refine with AI`}
                      </Button>
                    ) : null}
                    {original && !changed && !refining ? (
                      <SaveToDashboard skill={original} />
                    ) : null}
                    {original && !changed && !refining ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => insertIntoChat(slug, true)}
                      >
                        <PenLineIcon />
                        {gt`Insert instructions`}
                      </Button>
                    ) : null}
                    {undo ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setDraft(undo);
                          setUndo(null);
                        }}
                      >
                        <Undo2Icon />
                        {gt`Undo refinement`}
                      </Button>
                    ) : null}
                  </div>
                  {!refining ? (
                    <SkillLearningControls
                      value={learning}
                      onChange={setLearning}
                      instructions={draft.instructions}
                      initiallyOpen={Boolean(source?.learn)}
                      hidden={state.hidden}
                      clearHidden={changed ? null : () => save(draft, "stay", null)}
                    />
                  ) : null}
                </>
              ) : null}
              {page === "create" || refining ? (
                model ? (
                  controls
                ) : (
                  <p
                    className={hint}
                  >{gt`Open a Codex chat to draft with AI. You can still write, edit and save skills here.`}</p>
                )
              ) : null}
              {tooLong ? (
                <p
                  role="alert"
                  className="text-sm text-destructive"
                >{gt`Select less than 48,000 characters to make a skill.`}</p>
              ) : null}
              {page === "edit" && !refining ? (
                <p
                  className={hint}
                >{gt`Check for private details and unwanted instructions. Skills can influence future chats.`}</p>
              ) : null}
            </fieldset>
          )}
        </div>
        {error ? (
          <div role="alert" className="shrink-0 px-5 pb-3 text-sm text-destructive">
            {error}
            {page === "library" ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setItems(null);
                  setError("");
                }}
              >{gt`Retry`}</Button>
            ) : null}
          </div>
        ) : null}
        {discard ? (
          <div role="alert" className="flex flex-wrap items-center justify-end gap-2 border-t p-4">
            <p className="mr-auto text-sm">{gt`Discard this draft?`}</p>
            <Button variant="outline" onClick={() => setDiscard(null)}>{gt`Keep editing`}</Button>
            <Button
              variant="destructive"
              onClick={() => leave(discard, true)}
            >{gt`Discard`}</Button>
          </div>
        ) : page !== "library" && (!panel || !writable) ? (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t bg-muted/25 px-5 py-3">
            {busy === "draft" ? (
              <>
                <span role="status" className="mr-auto flex items-center gap-2 text-sm">
                  <LoaderCircleIcon className="size-4 animate-spin" />
                  {gt`Skill agent is drafting…`}
                </span>
                <Button
                  variant="outline"
                  onClick={() => {
                    current.current?.abort();
                    current.current = null;
                    setBusy(null);
                  }}
                >{gt`Cancel`}</Button>
              </>
            ) : page === "saved" ? (
              <>
                <Button variant="ghost" onClick={() => leave("library")}>{gt`My skills`}</Button>
                <Button variant="outline" onClick={close}>{gt`Done`}</Button>
                <Button
                  data-skill-primary=""
                  onClick={() => insertIntoChat(slug)}
                >{gt`Use in chat`}</Button>
              </>
            ) : !writable ? (
              <p className={hint}>{gt`This connection has read-only file access.`}</p>
            ) : (
              <>
                {page === "create" ? (
                  <Button
                    size="sm"
                    variant={model ? "outline" : "default"}
                    disabled={tooLong}
                    onClick={write}
                  >
                    <PenLineIcon />
                    {source ? gt`Use as written` : gt`Write manually`}
                  </Button>
                ) : null}
                {page === "create" || refining ? (
                  model ? (
                    <Button data-skill-primary="" disabled={!canGenerate} onClick={generate}>
                      <FilePenLineIcon />
                      {page === "create" ? gt`Generate draft` : gt`Refine draft`}
                    </Button>
                  ) : null
                ) : (
                  <Button
                    data-skill-primary=""
                    disabled={
                      !!busy ||
                      !changed ||
                      !valid ||
                      !draft.description.trim() ||
                      !draft.instructions.trim() ||
                      tooLong
                    }
                    onClick={() =>
                      save(
                        draft,
                        source?.learn && learning.mode === "assisted" ? "learn" : undefined,
                      )
                    }
                  >
                    {busy === "save" ? (
                      <LoaderCircleIcon className="animate-spin" />
                    ) : (
                      <CheckIcon />
                    )}
                    {busy === "save"
                      ? gt`Saving…`
                      : source?.learn && learning.mode === "assisted"
                        ? gt`Save and preview`
                        : original
                          ? gt`Save changes`
                          : gt`Save skill`}
                  </Button>
                )}
              </>
            )}
          </div>
        ) : null}
      </DialogPopup>
    </Dialog>
  );
}
