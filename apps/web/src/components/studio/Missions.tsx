import { useState } from "react";
import { useGT } from "gt-react";
import {
  ArrowRightIcon,
  BotIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  GitBranchIcon,
  PlusIcon,
  RotateCcwIcon,
} from "lucide-react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { Modal } from "../dashboard/parts";
import { cn } from "../../lib/utils";
import {
  LabSelect,
  labPanel,
  labHint,
  labField,
  DeleteRecord,
  downloadLab,
  ThreadLink,
} from "./LabsShared";
import { type Studio, useStudioStore } from "./studio";
import { type Section, sourceFor, surfaceEntries } from "./studioRoute";
import {
  canStart,
  validBook,
  stages,
  reusableSteps,
  emptyBook,
  makePlan,
  proposal,
  parseProposal,
  team,
  resetSteps,
  inputs,
  fillInputs,
  validSteps,
  selectionStep,
  type Step,
  type Plan,
  type Kind,
} from "./missions.logic";
import { WorkflowRecorder, StepEditor } from "./Workflows";
import { TaskCard } from "./TaskCard";
import { PupControl } from "./PupControl";

type Props = {
  studio: Studio;
  kind: Kind | "control";
  surface?: string | undefined;
  visit: (section: Section) => void;
};
export function Missions({ studio, kind, surface, visit }: Props) {
  const gt = useGT();
  const [book, save] = useStudioStore(studio.key, "book", emptyBook, validBook);
  const [current, select] = useStudioStore(studio.key, "current-" + kind, "");
  const plans = book.plans.filter((p) => p.kind === kind);
  const [draft, compose] = useState<Plan | null>(null);
  const [adding, add] = useState(!!surface || !plans.length);
  const [, pickMission] = useStudioStore(studio.key, "current-missions", "");
  const [, pickParallel] = useStudioStore(studio.key, "current-parallel", "");
  const [, pickWorkflow] = useStudioStore(studio.key, "current-workflows", "");
  const [, pickImprove] = useStudioStore(studio.key, "current-improve", "");
  if (kind === "control")
    return (
      <PupControl
        studio={studio}
        plans={book.plans}
        visit={(p) => {
          selectOther(p);
          visit(p.kind);
        }}
      />
    );
  const active = plans.find((p) => p.id === current) ?? plans[0];
  const names = {
    missions: gt`Agent Command Center`,
    parallel: gt`Parallel Universes`,
    workflows: gt`Workflow Recorder`,
    improve: gt`Improve T3`,
  };
  const hints = {
    missions: gt`Plan a team, run independent roles together and review each handoff.`,
    parallel: gt`Try competing approaches in separate Git worktrees, then choose what to integrate.`,
    workflows: gt`Turn repeated prompts into reusable steps with inputs and review points.`,
    improve: gt`Choose the T3 source project above. Alt + right-click a feature to suggest its source area.`,
  };
  function selectOther(p: Plan) {
    if (p.kind === "missions") pickMission(p.id);
    if (p.kind === "parallel") pickParallel(p.id);
    if (p.kind === "workflows") pickWorkflow(p.id);
    if (p.kind === "improve") pickImprove(p.id);
  }
  function start(p?: Plan) {
    compose(p ?? null);
    add(true);
  }
  function create(p: Plan) {
    if (!save((b) => ({ ...b, plans: [p, ...b.plans] }))) return;
    select(p.id);
    add(false);
    compose(null);
  }
  function remove(id: string) {
    save((b) => ({ ...b, plans: b.plans.filter((p) => p.id !== id) }));
    if (plans.length <= 1) start();
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight">{names[kind]}</h2>
          <p className={labHint}>{hints[kind]}</p>
        </div>
        {!adding && active ? (
          <Button size="sm" onClick={() => start()}>
            <PlusIcon />
            {gt`New plan`}
          </Button>
        ) : null}
      </div>
      {adding || !active ? (
        <Composer
          studio={studio}
          kind={kind}
          surface={surface}
          initial={draft}
          create={create}
          cancel={
            active
              ? () => {
                  add(false);
                  compose(null);
                }
              : null
          }
          templates={book.templates}
          remove={(id) =>
            save((b) => ({ ...b, templates: b.templates.filter((t) => t.id !== id) }))
          }
          saveTemplate={(p) => save((b) => ({ ...b, templates: [p, ...b.templates] }))}
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1 basis-32 @md:basis-52">
              <LabSelect
                label={gt`Saved plans`}
                value={active.id}
                items={plans.map((p) => ({
                  id: p.id,
                  label: p.goal.slice(0, 90) + " · " + new Date(p.created).toLocaleString(),
                }))}
                choose={select}
                placeholder={gt`Choose a plan`}
              />
            </div>
            <Button size="sm" variant="outline" onClick={() => start(active)}>
              <CopyIcon />
              {gt`Reuse`}
            </Button>
            <Button
              size="icon-sm"
              variant="ghost-muted"
              title={gt`Export plan`}
              aria-label={gt`Export plan`}
              onClick={() => downloadLab("plan.json", JSON.stringify(active, null, 2))}
            >
              <DownloadIcon />
            </Button>
            <DeleteRecord name={active.goal} onDelete={() => remove(active.id)} />
          </div>
          <Run
            key={active.id}
            studio={studio}
            plan={active}
            update={(change) =>
              save((b) => ({
                ...b,
                plans: b.plans.map((p) => (p.id === active.id ? change(p) : p)),
              }))
            }
          />
        </div>
      )}
    </div>
  );
}

function Composer({
  studio,
  kind,
  initial,
  surface,
  create,
  cancel,
  templates,
  saveTemplate,
  remove,
}: {
  studio: Studio;
  kind: Kind;
  initial: Plan | null;
  surface: string | undefined;
  create: (p: Plan) => void;
  cancel: (() => void) | null;
  templates: readonly Plan[];
  saveTemplate: (p: Plan) => boolean;
  remove: (id: string) => void;
}) {
  const gt = useGT();
  const [subject, setSubject] = useState(
    surface ||
      surfaceEntries.find(([, source]) =>
        initial?.steps[0]?.brief.startsWith("Start at " + source + "."),
      )?.[0] ||
      "sidebar",
  );
  const [goal, write] = useState(initial?.goal ?? "");
  const [tasks, edit] = useState<readonly Step[]>(() =>
    initial ? reusableSteps(initial) : team(kind, subject),
  );
  const [base, changeBase] = useState("");
  const [confirmedFork, confirmFork] = useState(false);
  const [vars, fill] = useState<Record<string, string>>({});
  const [message, tell] = useState("");
  const [model, choose] = useState("");
  const [planner, track] = useStudioStore(studio.key, "planner", { id: "", goal: "" });
  const [busy, lock] = useState(false);
  const [confirm, ask] = useState(false);
  const parallel = kind === "parallel",
    improve = kind === "improve",
    workflow = kind === "workflows";
  const isolated = tasks.some((t) => t.isolated);
  const target = base.trim() || studio.branch || "";
  const parameters = workflow ? inputs(tasks) : [];
  const ready = !!goal.trim() && validSteps(tasks) && (!parallel || tasks.length >= 2);
  const filled = workflow ? fillInputs(tasks, vars) : tasks;
  const eligible =
    ready &&
    (!improve || confirmedFork) &&
    validSteps(filled) &&
    (!(parallel || improve) || filled.every((s) => s.isolated)) &&
    (!isolated || !!target) &&
    parameters.every((v) => Object.hasOwn(vars, v) && vars[v]?.trim());
  const plan = (asTemplate: boolean) =>
    makePlan(
      kind,
      goal,
      asTemplate ? tasks : filled,
      target,
      target === studio.branch ? (studio.revision ?? "") : "",
    );
  const examples = {
    missions: gt`Prepare our music player for launch. Check keyboard controls, playback errors and tests.`,
    parallel: gt`Design a faster way to browse a large sample library.`,
    improve: gt`Make pinned conversations easier to find in the sidebar.`,
    workflows: gt`Compare research papers and prepare a literature review.`,
  };
  async function request(importing: boolean) {
    lock(true);
    tell("");
    try {
      if (importing) {
        const steps = parseProposal(await studio.read(planner.id, proposal(planner.goal)));
        if (!steps)
          throw new Error(
            gt`Expected a JSON plan with 2–8 roles and earlier dependencies. Review the planner chat or edit the steps manually.`,
          );
        edit(steps);
        write(planner.goal);
        track({ id: "", goal: "" });
      } else {
        const id = await studio.launch({
          title: gt`Mission planner`,
          prompt: proposal(goal),
          modelId: model || studio.models[0]?.id,
        });
        track({ id, goal });
        ask(false);
      }
    } catch (e) {
      tell(e instanceof Error ? e.message : String(e));
      ask(false);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="grid min-w-0 items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)]">
      <div className={labPanel}>
        {workflow && templates.length ? (
          <details>
            <summary className="cursor-pointer font-medium">
              {gt`Saved workflows`} ({templates.length})
            </summary>
            {templates.map((p) => (
              <div className="mt-2 flex items-center gap-2" key={p.id}>
                <button
                  type="button"
                  className="min-w-0 flex-1 cursor-pointer truncate text-left underline-offset-4 hover:underline"
                  onClick={() => {
                    write(p.goal);
                    edit(resetSteps(p.steps));
                    fill({});
                    tell("");
                  }}
                >
                  {p.goal}
                </button>
                <DeleteRecord name={p.goal} onDelete={() => remove(p.id)} />
              </div>
            ))}
          </details>
        ) : null}
        {improve ? (
          <div className="space-y-2">
            <LabSelect
              label={gt`Source area`}
              items={surfaceEntries.map(([id]) => ({ id, label: id }))}
              value={subject}
              choose={(s) => {
                setSubject(s);
                edit(team(kind, s));
              }}
              placeholder={gt`Source area`}
            />
            <p className={cn(labHint, "break-all")}>{sourceFor(subject)}</p>
            <label className="flex items-start gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={confirmedFork}
                onChange={(e) => confirmFork(e.target.checked)}
              />
              <span className="min-w-0 break-all">
                {gt`This folder contains my T3 fork`} · {studio.project.workspaceRoot}
              </span>
            </label>
          </div>
        ) : null}
        <label className={labField}>
          {workflow ? gt`Workflow goal` : gt`Objective`}
          <Textarea
            rows={4}
            value={goal}
            onChange={(e) => write(e.target.value)}
            placeholder={examples[kind]}
            maxLength={4000}
          />
        </label>
        {workflow ? <WorkflowRecorder studio={studio} apply={edit} /> : null}
        {kind === "missions" ? (
          <div className="space-y-3 rounded-lg border bg-muted/25 p-3">
            <div className="flex items-center gap-2 font-medium">
              <BotIcon className="size-4" />
              {gt`Planning agent`}
            </div>
            {planner.id ? (
              <>
                <p className="text-xs wrap-anywhere">{planner.goal}</p>
                <ThreadLink studio={studio} id={planner.id} />
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={busy || studio.status(planner.id) !== "complete"}
                    onClick={() => void request(true)}
                  >{gt`Replace draft with plan`}</Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => track({ id: "", goal: "" })}
                  >{gt`Dismiss`}</Button>
                </div>
              </>
            ) : (
              <>
                <p
                  className={labHint}
                >{gt`Use the editable team or ask a model to propose roles and dependencies. Only the planner runs.`}</p>
                <LabSelect
                  label={gt`Planning model`}
                  value={model || studio.models[0]?.id || ""}
                  items={studio.models}
                  choose={choose}
                  placeholder={gt`No connected provider`}
                />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!studio.canLaunch || !goal.trim() || busy}
                  onClick={() => ask(true)}
                >{gt`Review planner request`}</Button>
              </>
            )}
          </div>
        ) : null}
        {isolated ? (
          <div className="space-y-2">
            <label className={labField}>
              {gt`Base branch`}
              <Input
                value={base}
                placeholder={studio.branch || gt`Enter a Git branch`}
                onChange={(e) => changeBase(e.target.value)}
                maxLength={180}
              />
            </label>
            <p
              className={labHint}
            >{gt`Worktrees start from the committed branch. Local edits are excluded. Each task gets a separate checkout.`}</p>
          </div>
        ) : null}
        {message ? (
          <p role="status" className="text-sm wrap-anywhere">
            {message}
          </p>
        ) : null}
        {cancel ? (
          <Button variant="ghost" size="sm" onClick={cancel}>{gt`Back to runs`}</Button>
        ) : null}
      </div>
      <div className={labPanel}>
        <h3 className="font-semibold">
          {parallel ? gt`Approaches` : workflow ? gt`Steps` : gt`Assignments`}
        </h3>
        {workflow ? (
          <p
            className={labHint}
          >{gt`Add variables such as {{input}} in the instructions. Save a reusable workflow before filling in this run’s values.`}</p>
        ) : null}
        <StepEditor steps={tasks} variants={parallel} forced={parallel || improve} change={edit} />
        {parameters.map((name) => (
          <label className={labField} key={name}>
            {name}
            <Textarea
              rows={2}
              maxLength={8000}
              value={Object.hasOwn(vars, name) ? vars[name] : ""}
              onChange={(e) => fill({ ...vars, [name]: e.target.value })}
            />
          </label>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={!eligible} onClick={() => create(plan(false))}>
            {gt`Create plan`}
            <ArrowRightIcon />
          </Button>
          {workflow ? (
            <Button
              variant="outline"
              size="sm"
              disabled={!ready}
              onClick={() => {
                if (saveTemplate(plan(true))) tell(gt`Saved in this project’s workflows.`);
              }}
            >{gt`Save workflow`}</Button>
          ) : null}
        </div>
        <p
          className={labHint}
        >{gt`Stored on this device. Creating a plan never starts a model. Review and launch each assignment separately.`}</p>
      </div>
      {confirm ? (
        <Modal
          title={gt`Launch planning agent?`}
          description={gt`One new project chat uses your model allowance. T3 asks the provider to request approval for actions.`}
          close={() => {
            if (!busy) ask(false);
          }}
          footer={
            <>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => ask(false)}
              >{gt`Cancel`}</Button>
              <Button
                disabled={busy}
                onClick={() => void request(false)}
              >{gt`Launch planner`}</Button>
            </>
          }
        >
          <p>
            {studio.project.title} ·{" "}
            {studio.models.find((m) => m.id === (model || studio.models[0]?.id))?.label}
          </p>
          <p className="whitespace-pre-wrap wrap-anywhere">{proposal(goal)}</p>
        </Modal>
      ) : null}
    </div>
  );
}

function Run({
  studio,
  plan,
  update,
}: {
  studio: Studio;
  plan: Plan;
  update: (change: (p: Plan) => Plan) => boolean;
}) {
  const gt = useGT();
  const reviewed = plan.steps.filter((s) => s.accepted).length;
  const running = plan.steps.filter(
    (s) => s.thread && ["pending", "running"].includes(studio.status(s.thread)),
  ).length;
  const ready = plan.steps.filter((s) => canStart(plan, s)).length;
  const comparing = plan.kind === "parallel" || plan.kind === "improve";
  const chosen = plan.steps.find((s) => s.id === plan.chosen);
  const source = studio.threads.find((t) => t.id === chosen?.thread);
  function integrate(s: Step, path: string) {
    const candidate = selectionStep(s, path, plan.goal);
    update((p) => ({ ...p, steps: [...p.steps, candidate] }));
  }
  return (
    <div className="space-y-4">
      <div className={labPanel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="max-w-full font-semibold whitespace-pre-wrap wrap-anywhere">
            {plan.goal}
          </h3>
          {plan.steps.some((t) => t.isolated) ? (
            <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              <GitBranchIcon className="size-3.5" />
              <span className="truncate">
                {plan.base} · {plan.revision.slice(0, 8)}
              </span>
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
          <span>
            {reviewed}/{plan.steps.length} {gt`reviewed`}
          </span>
          <span>
            {running} {gt`active`}
          </span>
          <span>
            {ready} {gt`ready to launch`}
          </span>
        </div>
        <div className="flex gap-1" aria-hidden>
          {plan.steps.map((s) => (
            <div
              key={s.id}
              className={cn(
                "h-1 flex-1 rounded-full",
                s.accepted ? "bg-success" : s.thread ? "bg-info" : "bg-muted",
              )}
            />
          ))}
        </div>
        {plan.steps.length > 1 && !comparing ? (
          <nav
            aria-label={gt`Plan dependencies`}
            className="flex min-w-0 flex-wrap items-center gap-2 pb-1"
          >
            {stages(plan.steps).map((group) => (
              <div key={group[0]!.id} className="flex shrink-0 items-center gap-2">
                {group[0]!.after.length > 0 ? (
                  <ArrowRightIcon aria-hidden className="size-4 text-muted-foreground" />
                ) : null}
                <div className="grid gap-1">
                  {group.map((t) => {
                    const status = studio.status(t.thread);
                    const readyNow = canStart(plan, t);
                    const blocked = !readyNow && !t.thread;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        className={cn(
                          "flex max-w-40 cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                          blocked ? "border-dashed text-muted-foreground" : "font-medium",
                        )}
                        onClick={(e) => {
                          const el = e.currentTarget.ownerDocument.getElementById(
                            "assignment-" + plan.id + "-" + t.id,
                          );
                          el?.scrollIntoView({ block: "start" });
                          el?.focus({ preventScroll: true });
                        }}
                      >
                        <span
                          aria-hidden
                          className={cn(
                            "size-2 shrink-0 rounded-full",
                            t.accepted
                              ? "bg-success"
                              : blocked
                                ? "bg-muted-foreground/40"
                                : readyNow
                                  ? "border border-foreground"
                                  : status === "failed"
                                    ? "bg-destructive"
                                    : "bg-info",
                          )}
                        />
                        <span className="truncate">{t.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        ) : null}
        {chosen ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <CheckIcon className="size-4 text-success" />
            {gt`Selected`} · {chosen.title}
            {plan.steps.every((s) => s.isolated) ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    !source?.worktreePath ||
                    studio.status(chosen.thread) !== "complete" ||
                    (source.latestRun?.runId ?? "") !== chosen.acceptedRun
                  }
                  onClick={() => {
                    if (source?.worktreePath) integrate(chosen, source.worktreePath);
                  }}
                >{gt`Prepare integration`}</Button>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => update((p) => ({ ...p, chosen: "" }))}
                >
                  <RotateCcwIcon />
                  {gt`Clear choice`}
                </Button>
              </>
            ) : null}
            {!plan.steps.every((s) => s.isolated) &&
            !plan.steps.some((s) => !s.isolated && s.thread) ? (
              <Button
                size="xs"
                variant="outline"
                onClick={() =>
                  update((p) => ({ ...p, chosen: "", steps: p.steps.filter((t) => t.isolated) }))
                }
              >{gt`Cancel integration`}</Button>
            ) : null}
          </div>
        ) : null}
      </div>
      <div
        className={cn(
          "grid items-start gap-3",
          plan.steps.length > 1 && (comparing || plan.kind === "missions")
            ? "@2xl:grid-cols-2"
            : "",
        )}
      >
        {plan.steps.map((task, i) => (
          <TaskCard
            key={task.id + task.thread}
            studio={studio}
            plan={plan}
            task={task}
            index={i}
            update={update}
          />
        ))}
      </div>
    </div>
  );
}
