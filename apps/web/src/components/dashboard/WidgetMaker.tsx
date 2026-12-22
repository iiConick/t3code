import { useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useGT, useMessages } from "gt-react";
import { type ScheduledTask, AuthOrchestrationOperateScope } from "@t3tools/contracts";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { PanelsTopLeftIcon, ChevronRightIcon } from "lucide-react";
import { useClientSettings } from "../../hooks/useSettings";
import { serverEnvironment } from "../../state/server";
import { readEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { Input } from "../ui/input";
import { toastManager } from "../ui/toast";
import { LabSelect, labField } from "../studio/LabsShared";
import type { ProjectAgent } from "../studio/studio";
import { scheduleLabel } from "../settings/scheduledTasksSettings.logic";
import { Modal } from "./parts";
import { communityFor, publicTopic } from "./publicBrief.logic";
import { useBriefBoard } from "./usePublicFeed";
import {
  publicIntent,
  widgetRequest,
  widgetPrompt,
  widgetTitle,
  widgetSchedule,
  requestedSchedule,
} from "./widgetMaker.logic";
import type { WidgetIdea } from "./WidgetIdeas";

export type WidgetDraft = {
  title?: string;
  prompt?: string;
  task?: ScheduledTask;
  agent?: boolean;
};

export function WidgetMaker({
  draft,
  studio,
  storageKey,
  topic,
  secondary,
  initiallyHidden = false,
  widgets = [],
  onAgent,
  ideas,
  timeZone,
  close,
}: {
  draft: WidgetDraft;
  studio?: ProjectAgent | undefined;
  storageKey: string;
  topic: string | null;
  secondary: string | null;
  initiallyHidden?: boolean;
  widgets?: readonly ScheduledTask[];
  onAgent?: ((draft: WidgetDraft) => Promise<void>) | undefined;
  ideas: readonly WidgetIdea[];
  timeZone?: string | undefined;
  close: () => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const messages = useMessages();
  const project = studio?.project;
  const models = studio?.models ?? [];
  const { task } = draft;
  const [prompt, setPrompt] = useState(draft.prompt ?? "");
  const [title, setTitle] = useState(draft.title ?? "");
  const [suggestion, chooseSuggestion] = useState<WidgetIdea>();
  const [frequency, setFrequency] = useState(task ? "keep" : "");
  const [modelId, setModelId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const upsert = useAtomCommand(serverEnvironment.upsertScheduledTask, { reportFailure: false });
  const run = useAtomCommand(serverEnvironment.runScheduledTaskNow, { reportFailure: false });
  const timestampFormat = useClientSettings((s) => s.timestampFormat);
  const requested = requestedSchedule(prompt);
  const choices = [
    ...(task
      ? [
          {
            id: "keep",
            label: task.enabled
              ? scheduleLabel(task.schedule, timestampFormat, timeZone, task.nextRunAt, messages)
              : gt`Paused`,
          },
        ]
      : []),
    { id: "hourly", label: gt`Hourly` },
    { id: "six", label: gt`Every 6 hours` },
    ...["daily", "weekdays", "weekly"].map((id) => ({
      id,
      label: scheduleLabel(widgetSchedule(id), timestampFormat, timeZone, null, messages),
    })),
    { id: "manual", label: gt`Manual only` },
  ];
  let inferred = "daily";
  if (requested) {
    const preset = choices.find(
      (option) =>
        option.id !== "keep" &&
        option.id !== "manual" &&
        JSON.stringify(widgetSchedule(option.id)) === JSON.stringify(requested),
    );
    inferred = preset?.id ?? "requested";
    if (!preset)
      choices.unshift({
        id: "requested",
        label: scheduleLabel(requested, timestampFormat, timeZone, null, messages),
      });
  }
  const board = useBriefBoard(storageKey, topic, initiallyHidden);
  const [forceAgent, setForceAgent] = useState(draft.agent === true);
  const chosen = suggestion?.prompt === prompt ? suggestion : undefined;
  const intent = task ? null : chosen ? chosen.public : publicIntent(prompt, board.focus);
  const preset =
    chosen?.public?.cadence ?? (requested ? inferred : intent && !forceAgent ? "daily" : "manual");
  const cadence = frequency && frequency !== "requested" ? frequency : preset;
  const initialModel = task
    ? (models.find((m) => JSON.stringify(m.selection) === JSON.stringify(task.modelSelection)) ??
      models.find(
        (m) =>
          m.selection.instanceId === task.modelSelection.instanceId &&
          m.selection.model === task.modelSelection.model,
      ))
    : models[0];
  const model = modelId === undefined ? initialModel : models.find((m) => m.id === modelId);
  const modelLabel = model?.label ?? gt`Choose a model`;
  const schedule =
    task && cadence === "keep"
      ? task.schedule
      : cadence === "requested" && requested
        ? requested
        : widgetSchedule(cadence);
  const interval = schedule.type === "interval" ? schedule.everyMs / 60000 : 1440;
  const localTiming =
    interval >= 15 &&
    interval <= 10080 &&
    Number.isInteger(interval) &&
    (schedule.type === "interval" || schedule.type === "fixed_time");
  const available = !!intent && localTiming && (cadence !== "manual" || !frequency);
  const free = available && !forceAgent ? intent : null;
  const ready = !!prompt.trim() && !!(free || (studio?.canLaunch && model) || onAgent);
  const duplicate = widgets.some(
    (previous) =>
      previous.id !== task?.id &&
      widgetRequest(previous)?.toLowerCase() === prompt.trim().toLowerCase(),
  );
  const explicit =
    free && board.watches.some((w) => w.topic === free.topic && w.kind === free.kind);
  const community = free && communityFor(publicTopic(free.topic));
  const help =
    free?.kind === "pulse"
      ? gt`Public issues, questions and discussions from the last seven days`
      : free?.kind === "patch"
        ? community
          ? gt`Accepted answers on Stack Exchange and fixes on GitHub`
          : gt`Fixes from GitHub release notes and merged changes`
        : free?.research
          ? gt`Papers from Crossref or OpenAlex and tools from Hacker News`
          : gt`New tools from Hacker News and related research`;
  async function save() {
    if (!ready || saving.current) return;
    if (free) {
      saving.current = true;
      const timing = {
        minutes: interval,
        ...(schedule.type === "fixed_time" ? { clock: schedule.timeOfDay } : {}),
        ...(schedule.type === "fixed_time" && schedule.weekdays?.length
          ? { weekdays: schedule.weekdays }
          : {}),
        research: free.research,
      };
      const source = publicTopic(free.topic);
      board.setWatch({ topic: source, kind: free.kind, timing });
      close();
      return;
    }
    if (onAgent) {
      setBusy(true);
      try {
        await onAgent({ prompt, title, agent: true });
      } finally {
        setBusy(false);
      }
      return;
    }
    if (
      !model ||
      !project ||
      !readEnvironmentScope(project.environmentId, AuthOrchestrationOperateScope)
    )
      return;
    if (duplicate) {
      toastManager.add({
        type: "info",
        title: gt`This watch already exists. Edit it from its widget menu.`,
      });
      return;
    }
    const { environmentId } = project;
    saving.current = true;
    setBusy(true);
    const result = await upsert({
      environmentId,
      input: {
        ...(task ? { id: task.id, requireExisting: true } : {}),
        // A bound schedule continues with the thread's model. A new model needs a new thread.
        ...(task?.threadId && model.id !== initialModel?.id ? { unbindThread: true } : {}),
        title: title.trim() || widgetTitle(prompt),
        prompt: widgetPrompt(prompt),
        enabled: task && cadence === "keep" ? task.enabled : cadence !== "manual",
        schedule,
        projectId: project.id,
        threadMode: "fresh_session",
        workspaceStrategy: { type: "root" },
        runtimeMode: "approval-required",
        interactionMode: "default",
        modelSelection: model.selection,
        creationSource: "web",
      },
    });
    if (result._tag !== "Success") {
      saving.current = false;
      setBusy(false);
      toastManager.add({
        type: "error",
        title: gt`Could not save scheduled task`,
        description: String(squashAtomCommandFailure(result)),
      });
      return;
    }
    close();
    const first = await run({ environmentId, input: { id: result.value.task.id } });
    if (first._tag !== "Success") {
      toastManager.add({
        type: "error",
        title: gt`Widget saved. Refresh it to retry the first check.`,
        description: String(squashAtomCommandFailure(first)),
      });
    }
  }
  const other = secondary && secondary !== board.focus ? secondary : board.focus;
  const publicIdeas: WidgetIdea[] = [
    {
      title: gt`Where people get stuck with ${{ topic: board.focus }}`,
      prompt: gt`Every morning, show me where people get stuck using ${{ topic: board.focus }}.`,
      public: { kind: "pulse", topic: board.focus, cadence: "daily", research: false },
    },
    {
      title: gt`New tools for ${{ topic: other }}`,
      prompt: gt`Find new tools for ${{ topic: other }} every six hours.`,
      public: { kind: "discover", topic: other, cadence: "six", research: false },
    },
    {
      title: gt`Research worth trying`,
      prompt: gt`Every morning, find research papers about ${{ topic: board.focus }}.`,
      public: { kind: "discover", topic: board.focus, cadence: "daily", research: true },
    },
    {
      title: communityFor(publicTopic(other)) ? gt`Answers and fixes` : gt`Recently fixed`,
      prompt: gt`Show me recent fixes for ${{ topic: other }} every six hours.`,
      public: { kind: "patch", topic: other, cadence: "six", research: false },
    },
  ];
  const suggestions =
    studio?.models.length || onAgent
      ? [...publicIdeas.slice(0, 2), ...ideas.slice(0, 2)]
      : publicIdeas;
  const entering = !task && !prompt.trim();
  const label = entering
    ? gt`Add widget`
    : free
      ? explicit
        ? gt`Update widget`
        : gt`Add free widget`
      : onAgent
        ? gt`Choose agent`
        : task
          ? gt`Save and run`
          : gt`Create and run`;
  const preview =
    free && schedule.type === "fixed_time"
      ? scheduleLabel(
          schedule,
          timestampFormat,
          new Intl.DateTimeFormat().resolvedOptions().timeZone,
          null,
          messages,
        )
      : choices.find((option) => option.id === cadence)?.label;
  const showAgent = !!(studio?.models.length || onAgent);
  return (
    <Modal
      title={task ? gt`Edit widget` : gt`Widget Maker`}
      icon={<PanelsTopLeftIcon className="size-5 shrink-0 text-widget" />}
      description={gt`Describe what to watch in one sentence. Include how often to check.`}
      close={() => {
        if (!busy) close();
      }}
      footer={
        <>
          <Button disabled={busy} variant="outline" onClick={close}>{gt`Cancel`}</Button>
          <Button disabled={!ready || busy} onClick={() => void save()}>
            {busy ? gt`Saving…` : label}
          </Button>
        </>
      }
    >
      <label className={labField}>
        {gt`What should I watch?`}
        <Textarea
          autoFocus
          rows={3}
          maxLength={3000}
          value={prompt}
          disabled={busy}
          dir="auto"
          placeholder={gt`Every morning, find the three most common complaints about coding agents and link the reports.`}
          onChange={(event) => {
            setPrompt(event.target.value);
            if (!task && !event.target.value.trim()) {
              chooseSuggestion(undefined);
              setTitle("");
              setForceAgent(false);
              setFrequency("");
            }
          }}
        />
      </label>
      {entering ? (
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((idea) => (
            <Button
              key={idea.title}
              size="xs-multiline"
              variant="outline"
              onClick={() => {
                chooseSuggestion(idea);
                setPrompt(idea.prompt);
                setTitle(idea.title);
              }}
            >
              {idea.title}
            </Button>
          ))}
        </div>
      ) : null}
      {free ? (
        <div className="rounded-xl border bg-muted/35 p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="font-semibold">{free.topic}</strong>
            <span className="text-xs text-muted-foreground">{gt`Free public feeds`}</span>
          </div>
          <p className="mt-1 leading-snug">{help}</p>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-1">
            <p className="text-xs text-muted-foreground">{gt`Checks while AIMAX is open on this device.`}</p>
            {showAgent ? (
              <Button
                size="xs"
                variant="outline"
                onClick={() => setForceAgent(true)}
              >{gt`Use my agent`}</Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {available && forceAgent ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setForceAgent(false)}
        >{gt`Use free public feeds`}</Button>
      ) : null}
      {!entering && (free || (showAgent && !onAgent)) ? (
        <details className="group" open={task ? true : undefined}>
          <summary className="flex cursor-pointer items-center gap-1.5 text-sm font-medium">
            <ChevronRightIcon className="size-4 shrink-0 group-open:rotate-90" />
            <span className="truncate">{free ? gt`Refresh schedule` : gt`Schedule and model`}</span>
            <span className="ml-auto truncate text-xs text-muted-foreground">{preview}</span>
          </summary>
          <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
            <div className={labField}>
              {gt`Refresh`}
              <LabSelect
                label={gt`Refresh`}
                value={cadence}
                items={free ? choices.filter((c) => c.id !== "manual") : choices}
                choose={setFrequency}
                placeholder=""
                disabled={busy}
              />
            </div>
            {free ? null : (
              <div className={labField}>
                {gt`Model`}
                <LabSelect
                  label={gt`Model`}
                  value={model?.id ?? ""}
                  items={models}
                  choose={setModelId}
                  placeholder={gt`Choose a model`}
                  disabled={busy}
                />
              </div>
            )}
          </div>
          {free ? null : (
            <label className={labField + " mt-3"}>
              {gt`Widget name`}
              <Input
                value={title}
                aria-label={gt`Widget name`}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={96}
                placeholder={widgetTitle(prompt)}
                disabled={busy}
              />
            </label>
          )}
        </details>
      ) : null}
      {!free && !showAgent && prompt.trim() ? (
        <Button
          variant="outline"
          size="sm"
          onClick={() => void navigate({ to: "/settings/providers" })}
        >{gt`Connect a provider`}</Button>
      ) : null}
      {!entering && !free && !onAgent ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {models.length && project
            ? gt`Runs with ${{ model: modelLabel }} in ${{ project: project.title }}. Uses your provider allowance. Scheduled checks need the server online.`
            : gt`Try a suggested watch for free, or connect a model for custom research.`}
        </p>
      ) : null}
    </Modal>
  );
}
