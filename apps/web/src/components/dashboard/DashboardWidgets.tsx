import { useGT } from "gt-react";
import {
  ArrowUpRightIcon,
  BookOpenIcon,
  BrainIcon,
  CheckIcon,
  ChevronRightIcon,
  FolderIcon,
  LayersIcon,
  MessageSquareIcon,
  PenLineIcon,
  RotateCcwIcon,
} from "lucide-react";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Textarea } from "../ui/textarea";
import { RelativeTimeLabel } from "../sidebar/SidebarThreadRow";
import { useBrainActions } from "../chat/ProjectBrain";
import { useSkillStudio } from "../chat/SkillStudio";
import { addonSteps, toggleStep } from "./dashboard.logic";
import type { Entry, Portable } from "./catalog";
import { projectKey, type Space } from "./useDashboard";

const row =
  "flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
const empty = "my-auto py-4 text-sm leading-relaxed text-muted-foreground";
export function skillPrompt(item: Portable) {
  return item.name + "\n\n" + item.addon.content;
}

export function DashboardWidget({ item, space }: { item: Entry; space: Space }) {
  const gt = useGT();
  const { board, project, change } = space;
  if (item.addon) {
    if (item.addon.kind === "checklist") return <Checklist item={item} space={space} />;
    return (
      <>
        <p
          className="mb-4 line-clamp-4 text-sm leading-relaxed break-words text-muted-foreground"
          dir="auto"
        >
          {item.description}
        </p>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!space.canChat}
            onClick={() => space.draft(skillPrompt(item))}
          >
            <PenLineIcon />
            {gt`Use in chat`}
          </Button>
          <Button
            size="sm"
            variant="ghost-muted"
            onClick={() => space.show({ mode: "inspect", entry: item })}
          >{gt`View skill`}</Button>
        </div>
      </>
    );
  }
  if (item.id === "scratch") {
    return (
      <>
        <Textarea
          unstyled
          aria-label={gt`Scratchpad`}
          rows={5}
          value={board.memo}
          maxLength={8000}
          placeholder={gt`Write a note for this dashboard…`}
          dir="auto"
          onChange={(e) => {
            const memo = e.target.value;
            change((b) => ({ ...b, memo }));
          }}
        />
        <div className="mt-auto flex items-center justify-between pt-2 text-xs text-muted-foreground">
          {gt`Saved on this device`}
          <span className="tabular-nums">{board.memo.length} / 8000</span>
        </div>
      </>
    );
  }
  if (item.id === "projects") {
    return space.projects.length ? (
      <div className="-mx-2 max-h-52 overflow-y-auto">
        {space.projects.map((p) => (
          <button
            key={projectKey(p)}
            type="button"
            className={row}
            onClick={() => space.select(p)}
            aria-pressed={project === p}
          >
            <FolderIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="flex-1 truncate" dir="auto">
              {space.label(p)}
            </span>
            {project === p ? (
              <CheckIcon className="size-4" />
            ) : (
              <ChevronRightIcon className="size-4 text-muted-foreground" />
            )}
          </button>
        ))}
      </div>
    ) : (
      <p className={empty}>{gt`Add a project from the sidebar to get started.`}</p>
    );
  }
  if (!project)
    return (
      <p className={empty}>
        {space.projects.length
          ? gt`Select project`
          : gt`Add a project from the sidebar to get started.`}
      </p>
    );
  if (item.id === "tools")
    return space.connecting ? <p className={empty}>{gt`Loading…`}</p> : <ProjectLinks />;
  const waiting = item.id === "attention";
  const rows = waiting
    ? space.threads.filter((t) => t.hasPendingApprovals || t.hasPendingUserInput)
    : space.threads.slice(0, 5);
  return rows.length ? (
    <div className="-mx-2 max-h-52 overflow-y-auto">
      {rows.map((t) => (
        <button type="button" key={t.id} className={row} onClick={() => space.openThread(t.id)}>
          <MessageSquareIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1 truncate" dir="auto">
            {t.title}
          </span>
          <span className="shrink-0 text-xs text-muted-foreground">
            {waiting ? (
              t.hasPendingApprovals ? (
                gt`Approval`
              ) : (
                gt`Question`
              )
            ) : (
              <RelativeTimeLabel timestamp={t.updatedAt} />
            )}
          </span>
        </button>
      ))}
    </div>
  ) : (
    <p className={empty}>
      {waiting ? gt`No chats are waiting for you.` : gt`Start a thread to see it here.`}
    </p>
  );
}

function ProjectLinks() {
  const gt = useGT();
  const brain = useBrainActions();
  const skills = useSkillStudio();
  return (
    <div className="-mx-2 space-y-1">
      {brain ? (
        <>
          <button type="button" className={row} onClick={() => brain.open("notes")}>
            <BrainIcon className="size-4 shrink-0 text-muted-foreground" />
            <span className="flex min-w-0 flex-1 flex-col">
              {gt`Second Brain`}
              <span className="truncate text-xs font-normal text-muted-foreground">{gt`Keep project notes for future chats`}</span>
            </span>
            <ArrowUpRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
          </button>
          <button type="button" className={row} onClick={() => brain.open("tray")}>
            <LayersIcon className="size-4 shrink-0 text-muted-foreground" />
            <span className="flex-1">{gt`Context tray`}</span>
            <span className="text-xs tabular-nums text-muted-foreground">{brain.count}</span>
          </button>
        </>
      ) : null}
      {skills ? (
        <button type="button" className={row} onClick={() => skills(null)}>
          <BookOpenIcon className="size-4 shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 flex-1 flex-col">
            {gt`Manage skills`}
            <span className="truncate text-xs font-normal text-muted-foreground">{gt`Reuse instructions and review edits`}</span>
          </span>
          <ArrowUpRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      ) : (
        <p className="px-2 text-xs leading-relaxed text-muted-foreground">{gt`Skill Manager needs an accessible chat in the project’s main checkout.`}</p>
      )}
    </div>
  );
}

function Checklist({ item, space }: { item: Portable; space: Space }) {
  const gt = useGT();
  const steps = addonSteps(item.addon);
  const done = space.board.progress.find((p) => p.id === item.id)?.done ?? [];
  const toggle = (i: number | null) => space.change((b) => toggleStep(b, item.id, i));
  return (
    <>
      <div className="max-h-56 space-y-2 overflow-y-auto px-0.5 py-0.5">
        {steps.map((step, index) => (
          <label
            key={JSON.stringify([step, index])}
            className="flex cursor-pointer items-start gap-2 text-sm"
          >
            <Checkbox
              className="mt-0.5"
              checked={done.includes(index)}
              onCheckedChange={() => toggle(index)}
            />
            <span
              dir="auto"
              className={cn(
                "min-w-0 break-words",
                done.includes(index) && "text-muted-foreground line-through",
              )}
            >
              {step}
            </span>
          </label>
        ))}
      </div>
      <div className="mt-auto flex items-center gap-3 pt-3 text-xs text-muted-foreground">
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-success"
            style={{ width: (100 * done.length) / steps.length + "%" }}
          />
        </div>
        <span className="tabular-nums">
          {done.length} / {steps.length}
        </span>
        <Button
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Reset checklist`}
          title={gt`Reset checklist`}
          disabled={!done.length}
          onClick={() => toggle(null)}
        >
          <RotateCcwIcon />
        </Button>
      </div>
    </>
  );
}
