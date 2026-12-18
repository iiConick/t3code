import { useState } from "react";
import { useGT } from "gt-react";
import { useAtomValue } from "@effect/atom-react";
import { AsyncResult } from "effect/reactivity";
import DOMPurify from "dompurify";
import { CheckIcon, GitBranchIcon, LayersIcon, PlayIcon, SquareIcon } from "lucide-react";
import { vcsEnvironment } from "../../state/vcs";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { Textarea } from "../ui/textarea";
import { Modal } from "../dashboard/parts";
import { useBrainActions } from "../chat/ProjectBrain";
import { estimatedTokens } from "../chat/projectBrain.logic";
import { LabSelect, ThreadLink, labPanel, labField, labHint } from "./LabsShared";
import { buildPrompt, canStart, type Plan, type Step } from "./missions.logic";
import type { Studio } from "./studio";

export function previewDocument(fragment: string) {
  const body = DOMPurify.sanitize(fragment, {
    ALLOWED_TAGS: [
      "div",
      "span",
      "header",
      "main",
      "footer",
      "aside",
      "article",
      "p",
      "b",
      "em",
      "strong",
      "h1",
      "h2",
      "h3",
      "h4",
      "section",
      "ul",
      "li",
      "details",
      "summary",
      "nav",
      "button",
      "table",
      "td",
      "tr",
      "th",
      "thead",
      "tbody",
      "br",
      "hr",
      "small",
      "code",
      "pre",
      "label",
      "meter",
      "progress",
      "style",
    ],
    ALLOWED_ATTR: ["style", "class", "open", "value", "max"],
    ALLOW_DATA_ATTR: false,
  });
  return (
    "<!doctype html><html><head><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\"><style>body{font:14px system-ui;color:#17202b;background:white;overflow-wrap:anywhere}</style></head><body>" +
    body +
    "</body></html>"
  );
}
function Illustrations({ text }: { text: string }) {
  const gt = useGT();
  const views = Array.from(text.matchAll(/\x60\x60\x60html\s*\n([\s\S]+?)\x60\x60\x60/giu)).slice(
    0,
    2,
  );
  if (!views.length) return null;
  return (
    <div className="space-y-2">
      <p
        className={labHint}
      >{gt`Agent illustrations · Offline, scripts disabled. Verify the real app separately.`}</p>
      {views.map((v, i) => (
        <details key={v.index} open={i === views.length - 1}>
          <summary className="cursor-pointer text-xs font-medium">
            {views.length === 1 ? gt`Preview` : i === 0 ? gt`Before` : gt`After`}
          </summary>
          <iframe
            className="mt-2 h-72 w-full rounded-lg border bg-white"
            title={gt`Design illustration`}
            sandbox=""
            referrerPolicy="no-referrer"
            srcDoc={previewDocument(v[1] ?? "")}
          />
        </details>
      ))}
    </div>
  );
}
function Changes({ studio, path }: { studio: Studio; path: string }) {
  const gt = useGT();
  const value = useAtomValue(
    vcsEnvironment.status({ environmentId: studio.project.environmentId, input: { cwd: path } }),
  );
  const tree = AsyncResult.getOrElse(value, () => null)?.workingTree;
  return (
    <details className="min-w-0 text-xs">
      <summary className="cursor-pointer font-medium">
        {gt`Working changes`}{" "}
        {tree ? (
          <span className="tabular-nums text-muted-foreground">
            · {tree.fileCount ?? tree.files.length} {gt`files`} · +{tree.insertions} −
            {tree.deletions}
          </span>
        ) : null}
      </summary>
      <p className="my-1 break-all text-muted-foreground">{path}</p>
      {tree?.files.map((file) => (
        <div className="flex justify-between gap-2 py-1" key={file.path}>
          <span className="min-w-0 wrap-anywhere">{file.path}</span>
          <span className="shrink-0 tabular-nums">
            +{file.insertions} −{file.deletions}
          </span>
        </div>
      ))}
    </details>
  );
}
export function TaskCard({
  studio,
  plan,
  task: s,
  index,
  update,
}: {
  studio: Studio;
  plan: Plan;
  task: Step;
  index: number;
  update: (change: (p: Plan) => Plan) => boolean;
}) {
  const gt = useGT();
  const brain = useBrainActions();
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const [modal, ask] = useState<"launch" | "stop" | "retry" | null>(null);
  const [prompt, setPrompt] = useState("");
  const [modelId, choose] = useState(s.model);
  const model = modelId || studio.models[0]?.id || "";
  const [note, write] = useState(s.summary);
  const [linked, link] = useState("");
  const status = studio.status(s.thread);
  const thread = studio.threads.find((t) => t.id === s.thread);
  const candidates = studio.threads.filter(
    (t) =>
      (!s.isolated || !!t.worktreePath) &&
      !plan.steps.some(
        (p) =>
          p.thread === t.id ||
          (s.isolated &&
            studio.threads.find((item) => item.id === p.thread)?.worktreePath === t.worktreePath),
      ),
  );
  const source = plan.steps.find((t) => t.id === plan.chosen);
  const candidate = studio.threads.find((t) => t.id === source?.thread);
  const outdated =
    !s.isolated &&
    !!source &&
    (!candidate?.worktreePath ||
      studio.status(source.thread) !== "complete" ||
      (candidate.latestRun?.runId ?? "") !== source.acceptedRun);
  const ready = canStart(plan, s) && !outdated;
  const variants = (plan.kind === "parallel" || plan.kind === "improve") && s.isolated;
  const selected = plan.chosen === s.id;
  const active = status === "running" || status === "pending" || status === "review";
  const frozen = selected || plan.steps.some((t) => t.after.includes(s.id) && t.thread);
  const duration =
    thread?.latestRun?.completedAt && thread.latestRun.startedAt
      ? Date.parse(thread.latestRun.completedAt) - Date.parse(thread.latestRun.startedAt)
      : null;
  const selectedModel = studio.models.find((m) => m.id === model);
  const needs = plan.steps.filter((t) => s.after.includes(t.id) && !t.accepted);
  function patch(change: Partial<Step>) {
    return update((p) => ({
      ...p,
      steps: p.steps.map((t) => (t.id === s.id && t.thread === s.thread ? { ...t, ...change } : t)),
    }));
  }
  async function act(action: () => Promise<void>) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      await action();
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    } finally {
      lock(false);
    }
  }
  function start() {
    if (!ready || !selectedModel || !studio.canLaunch || busy) return;
    void act(async () => {
      const id = await studio.launch({
        title: s.title + " · " + plan.goal.slice(0, 68),
        prompt,
        modelId: model,
        isolate: s.isolated,
        baseBranch: plan.base,
      });
      if (!patch({ thread: id, model })) {
        toastManager.add({
          type: "warning",
          title: gt`Agent started. Link its chat after freeing local storage.`,
        });
        studio.open(id);
      }
      ask(null);
    });
  }
  function load() {
    void act(async () => {
      const output = await studio.read(s.thread);
      if (output.length > 32000) {
        fail(gt`Only the first 32,000 characters fit here. Review the full response in the chat.`);
      }
      const excerpt = output.slice(0, 32000);
      write(excerpt);
      patch({ summary: excerpt });
    });
  }
  return (
    <article
      id={"assignment-" + plan.id + "-" + s.id}
      tabIndex={-1}
      className={cn(
        labPanel,
        "scroll-mt-4 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        selected && "ring-2 ring-inset ring-success/60",
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              "grid size-6 shrink-0 place-items-center rounded-full text-xs font-medium",
              s.accepted ? "bg-success/15 text-success" : "bg-muted",
            )}
          >
            {s.accepted ? <CheckIcon className="size-4" /> : index + 1}
          </span>
          <h3 className="min-w-0 font-semibold wrap-anywhere">{s.title}</h3>
          {s.isolated ? (
            <GitBranchIcon aria-label={gt`Isolated`} className="size-3.5 shrink-0" />
          ) : null}
        </div>
        {s.thread ? (
          <ThreadLink studio={studio} id={s.thread} />
        ) : (
          <span className={labHint}>{ready ? gt`Ready` : gt`Blocked`}</span>
        )}
      </header>
      <p className="max-h-44 overflow-auto text-sm whitespace-pre-wrap wrap-anywhere text-muted-foreground">
        {s.brief}
      </p>
      {s.prior.length ? (
        <details>
          <summary className="cursor-pointer text-xs">{gt`Previous runs`}</summary>
          {s.prior.map((id) => (
            <ThreadLink key={id} id={id} studio={studio} />
          ))}
        </details>
      ) : null}
      {outdated && !s.thread ? (
        <p
          role="status"
          className={labHint}
        >{gt`The selected run changed. Cancel integration and review it again.`}</p>
      ) : null}
      {needs.length ? (
        <p className={labHint}>
          {gt`Awaiting review`} · {needs.map((t) => t.title).join(", ")}
        </p>
      ) : null}
      {ready ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1 basis-48">
              <LabSelect
                label={gt`Assignment model`}
                value={model}
                choose={choose}
                items={studio.models}
                placeholder={gt`Choose a connected model`}
              />
            </div>
            <Button
              size="sm"
              disabled={!selectedModel || !studio.canLaunch || busy}
              onClick={() => {
                fail("");
                setPrompt(buildPrompt(plan, s));
                ask("launch");
              }}
            >
              <PlayIcon />
              {gt`Review launch`}
            </Button>
          </div>
          {!studio.canLaunch ? (
            <p
              className={labHint}
            >{gt`Connect a model and check project permissions to launch.`}</p>
          ) : null}
          <details>
            <summary className="cursor-pointer text-xs text-muted-foreground">{gt`Link an existing project chat`}</summary>
            <div className="mt-2 flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <LabSelect
                  label={gt`Link chat`}
                  items={candidates.map((t) => ({ id: t.id, label: t.title }))}
                  value={linked}
                  placeholder={gt`Select chat`}
                  choose={link}
                />
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={!linked || busy || !candidates.some((t) => t.id === linked)}
                onClick={() => patch({ thread: linked })}
              >{gt`Link`}</Button>
            </div>
          </details>
        </div>
      ) : null}
      {s.thread ? (
        <div className="min-w-0 space-y-3">
          <p className={cn(labHint, "break-all")}>
            {thread?.modelSelection?.model ?? selectedModel?.label}{" "}
            {thread?.branch ? " · " + thread.branch : ""}{" "}
            {thread?.latestRun?.startedAt
              ? " · " + new Date(thread.latestRun.startedAt).toLocaleString()
              : ""}
          </p>
          {duration !== null && duration >= 0 ? (
            <span className={labHint}>
              {gt`Elapsed`} · {(duration / 1000).toFixed(1)} s
            </span>
          ) : null}
          {thread?.worktreePath ? <Changes studio={studio} path={thread.worktreePath} /> : null}
          {variants &&
          s.accepted &&
          (!thread?.worktreePath ||
            status !== "complete" ||
            (thread.latestRun?.runId ?? "") !== s.acceptedRun) ? (
            <p
              role="status"
              className={labHint}
            >{gt`The candidate is unavailable or changed since review. Clear the choice and review the latest completed run.`}</p>
          ) : null}
          {s.accepted ? (
            <>
              <details>
                <summary className="cursor-pointer text-xs font-semibold">{gt`Reviewed handoff`}</summary>
                <p className="mt-2 max-h-56 overflow-auto text-sm whitespace-pre-wrap wrap-anywhere">
                  {s.accepted}
                </p>
              </details>
              {variants ? <Illustrations text={s.accepted} /> : null}
              <div className="flex flex-wrap items-center gap-2">
                {variants && plan.steps.every((t) => t.isolated) ? (
                  <Button
                    variant={selected ? "secondary" : "outline"}
                    size="sm"
                    disabled={
                      selected ||
                      !thread?.worktreePath ||
                      status !== "complete" ||
                      (thread.latestRun?.runId ?? "") !== s.acceptedRun
                    }
                    onClick={() => update((p) => ({ ...p, chosen: s.id }))}
                  >
                    {selected ? gt`Selected` : gt`Choose this version`}
                  </Button>
                ) : null}
                {!frozen ? (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      write(s.accepted);
                      patch({ summary: s.accepted, accepted: "", acceptedRun: "" });
                    }}
                  >{gt`Reopen review`}</Button>
                ) : null}
                {brain?.capture ? (
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => brain.capture?.(s.accepted, s.title)}
                  >
                    <LayersIcon />
                    {gt`Add to tray`}
                  </Button>
                ) : null}
              </div>
            </>
          ) : active ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className={labHint}>
                {status === "review"
                  ? gt`Open the chat to answer the agent.`
                  : gt`Follow the chat for live output.`}
              </p>
              <Button
                variant="ghost-destructive"
                size="xs"
                disabled={busy || !studio.canLaunch}
                onClick={() => ask("stop")}
              >
                <SquareIcon />
                {gt`Stop run`}
              </Button>
            </div>
          ) : (
            <>
              {variants && note ? <Illustrations text={note} /> : null}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || status !== "complete"}
                  onClick={load}
                >
                  {note ? gt`Reload latest answer` : gt`Load answer`}
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  disabled={busy || frozen}
                  onClick={() => ask("retry")}
                >{gt`Replace run`}</Button>
              </div>
              {status === "complete" ? (
                <>
                  <label className={labField}>
                    {gt`Handoff for dependent steps`}
                    <Textarea
                      rows={3}
                      value={note}
                      placeholder={gt`Load the final answer or write your own reviewed summary.`}
                      maxLength={32000}
                      onChange={(e) => write(e.target.value)}
                    />
                  </label>
                  <Button
                    size="sm"
                    disabled={busy || !note.trim()}
                    onClick={() =>
                      patch({
                        accepted: note.trim(),
                        acceptedRun: thread?.latestRun?.runId ?? "",
                        summary: "",
                      })
                    }
                  >
                    <CheckIcon />
                    {gt`Approve handoff`}
                  </Button>
                </>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      {!modal && error ? (
        <p role="alert" className="text-xs wrap-anywhere text-destructive">
          {error}
        </p>
      ) : null}
      {modal === "launch" ? (
        <Modal
          title={gt`Review agent launch`}
          description={gt`One new chat uses your model allowance. T3 asks the provider to request approval for actions. Review the exact prompt and the selected checkout.`}
          close={() => {
            if (!busy) ask(null);
          }}
          footer={
            <>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => ask(null)}
              >{gt`Cancel`}</Button>
              <Button
                onClick={start}
                disabled={
                  busy ||
                  !studio.canLaunch ||
                  !selectedModel ||
                  !ready ||
                  !prompt.trim() ||
                  prompt.length > 64000
                }
              >
                <PlayIcon />
                {busy ? gt`Working…` : gt`Launch agent`}
              </Button>
            </>
          }
        >
          <div className="space-y-1 text-xs">
            <p className="font-medium">
              {s.title} · {selectedModel?.label}
            </p>
            <p className="break-all text-muted-foreground">
              {studio.project.title} · {studio.project.workspaceRoot}
            </p>
            <p>
              {s.isolated
                ? gt`New worktree from` + " " + plan.base
                : gt`Shared project folder. Avoid overlapping edits.`}
            </p>
            {s.isolated &&
            plan.base === studio.branch &&
            plan.revision &&
            plan.revision !== studio.revision ? (
              <p role="alert">{gt`The base branch moved after planning. A new run uses its current commit.`}</p>
            ) : null}
          </div>
          <label className={labField}>
            {gt`Prompt`}
            <Textarea rows={10} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <span className={labHint}>
              {prompt.length.toLocaleString()} / 64,000 · ≈{" "}
              {estimatedTokens(prompt).toLocaleString()} {gt`tokens`}
            </span>
            {brain ? (
              <Button
                size="xs"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    const text = await brain.readTray();
                    setPrompt((prev) => prev + "\n\n" + text);
                  })
                }
              >
                <LayersIcon />
                {gt`Append tray`}
              </Button>
            ) : null}
          </div>
          {error ? (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}
        </Modal>
      ) : null}
      {modal === "stop" || modal === "retry" ? (
        <Modal
          title={modal === "stop" ? gt`Interrupt this run?` : gt`Return this task to the queue?`}
          description={s.title}
          close={() => ask(null)}
          footer={
            <>
              <Button variant="outline" onClick={() => ask(null)}>{gt`Cancel`}</Button>
              <Button
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    if (modal === "stop") await studio.stop(s.thread);
                    else
                      patch({
                        thread: "",
                        summary: "",
                        accepted: "",
                        prior: [...s.prior, s.thread],
                      });
                    ask(null);
                  })
                }
              >
                {modal === "stop" ? gt`Interrupt` : gt`Return to queue`}
              </Button>
            </>
          }
        >
          {gt`The original chat, files and worktree are kept. No new agent starts automatically.`}
          {error ? <p role="alert">{error}</p> : null}
        </Modal>
      ) : null}
    </article>
  );
}
