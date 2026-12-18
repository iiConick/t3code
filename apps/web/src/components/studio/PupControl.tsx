import { useState } from "react";
import { useGT } from "gt-react";
import { ClipboardCopyIcon, PawPrintIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
import { WS_METHODS, type ProjectBrainInput } from "@t3tools/contracts";
import {
  createEnvironmentRpcCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { connectionAtomRuntime } from "../../connection/runtime";
import { useAtomCommand } from "../../state/use-atom-command";
import { useAtomValue } from "@effect/atom-react";
import { useChatGPTDot } from "../../browser/useChatGPTDot";
import { Button } from "../ui/button";
import { Modal } from "../dashboard/parts";
import { LabSelect, labHint, labPanel } from "./LabsShared";
import { briefFor, buildPrompt, canStart, type Plan } from "./missions.logic";
import type { Studio } from "./studio";
const registry = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:studio-briefs",
  tag: WS_METHODS.projectBrain,
});
type Brief = { id: string; goal: string; updated: string };
export function PupControl({
  studio,
  plans,
  visit,
}: {
  studio: Studio;
  plans: readonly Plan[];
  visit: (p: Plan) => void;
}) {
  const gt = useGT();
  const [id, select] = useState(plans[0]?.id ?? "");
  const plan = plans.find((p) => p.id === id) ?? plans[0];
  const [step, choose] = useState("");
  const [open, ask] = useState(false);
  const [busy, lock] = useState(false);
  const [message, tell] = useState("");
  const [briefs, list] = useState<readonly Brief[] | null>(null);
  const dot = useChatGPTDot(null, null);
  const env = studio.project.environmentId;
  const read = useAtomValue(registry.permissionAtom(env, { action: "missionList" }));
  const write = useAtomValue(registry.permissionAtom(env, { action: "missionSave" }));
  const run = useAtomCommand(registry, { reportFailure: false });
  const projectId = studio.project.id;
  const ready =
    plan?.steps.filter(
      (s) => canStart(plan, s) && !s.isolated && buildPrompt(plan, s).length <= 8000,
    ) ?? [];
  const selected = ready.find((s) => s.id === step);
  const task = selected && plan ? buildPrompt(plan, selected) : "";
  const rows =
    plan?.steps.map((s) => ({
      title: s.title,
      thread: s.thread,
      phase: s.accepted
        ? "reviewed"
        : s.thread
          ? studio.status(s.thread)
          : canStart(plan, s)
            ? "ready"
            : "blocked",
      task: s === selected ? task : "",
    })) ?? [];
  const waiting = studio.threads.filter((t) => studio.status(t.id) === "review");
  const running = studio.threads.filter(
    (t) => ["running", "pending"].includes(studio.status(t.id)) && t.latestRun,
  );
  const brief = plan ? briefFor(plan, studio.project.title, studio.status) : "";
  async function request(
    input: Extract<ProjectBrainInput, { action: "missionSave" | "missionList" | "missionRemove" }>,
  ) {
    if (busy) return;
    lock(true);
    tell("");
    try {
      const result = await run({ environmentId: env, input });
      if (result._tag !== "Success") throw squashAtomCommandFailure(result);
      if (result.value.action !== "missions")
        throw new Error(gt`Update your T3 server to use private briefs.`);
      list(result.value.missions);
      ask(false);
      choose("");
      tell(
        input.action === "missionSave"
          ? gt`Saved on the project host. Ask Pup for this project’s mission status. No message was sent.`
          : input.action === "missionRemove"
            ? gt`Brief removed. Any existing approval ticket must be cancelled separately.`
            : "",
      );
    } catch (e) {
      tell(e instanceof Error ? e.message : String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">{gt`Pup Mission Control`}</h2>
        <p
          className={labHint}
        >{gt`See what needs you and prepare a private handoff. Each launch through Pup still needs a new one-time phrase in the same chat.`}</p>
      </div>
      <div className="grid min-w-0 items-start gap-4 @3xl:grid-cols-2">
        <div className={labPanel}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">{gt`Project activity`}</h3>
            <Button variant="outline" size="sm" onClick={() => void dot.open(true)}>
              <PawPrintIcon />
              {gt`Open Dot`}
            </Button>
          </div>
          <div className="flex flex-wrap gap-4 text-xs">
            <span>
              {waiting.length} {gt`need input`}
            </span>
            <span>
              {running.length} {gt`active`}
            </span>
            <span>
              {plans.length} {gt`plans`}
            </span>
          </div>
          {!waiting.length && !running.length ? (
            <p className={labHint}>{gt`No active chats or pending decisions in this project.`}</p>
          ) : null}
          {[...waiting, ...running].map((t) => (
            <button
              key={t.id}
              type="button"
              className="flex w-full cursor-pointer items-center gap-2 rounded-md p-2 text-left hover:bg-muted"
              onClick={() => studio.open(t.id)}
            >
              <span className="min-w-0 flex-1 truncate">{t.title}</span>
              <span className={labHint}>{waiting.includes(t) ? gt`Needs input` : gt`Active`}</span>
            </button>
          ))}
          <div className="border-t pt-3">
            <h3 className="mb-2 font-medium">{gt`Saved briefs on this host`}</h3>
            <p
              className={labHint}
            >{gt`Pup needs the local helper and access to the same computer, T3 profile and registered project. No automatic messages. Refresh the brief after changing a plan.`}</p>
            <div className="mt-2">
              <Button
                variant="outline"
                size="sm"
                disabled={!read || busy}
                onClick={() => void request({ action: "missionList", projectId })}
              >
                <RefreshCwIcon />
                {gt`Check briefs`}
              </Button>
            </div>
            {briefs?.length === 0 ? <p className={labHint}>{gt`No briefs saved.`}</p> : null}
            {briefs?.map((item) => (
              <div key={item.id} className="mt-3 flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate">{item.goal}</p>
                  <span className={labHint}>
                    {new Date(item.updated).toLocaleString()} · {item.id.slice(0, 8)}
                  </span>
                </div>
                <Button
                  size="xs"
                  variant="ghost-destructive"
                  disabled={!write || busy}
                  onClick={() => void request({ action: "missionRemove", id: item.id, projectId })}
                >
                  <Trash2Icon />
                  {gt`Withdraw`}
                </Button>
              </div>
            ))}
          </div>
        </div>
        <div className={labPanel}>
          <h3 className="font-semibold">{gt`Prepare a brief`}</h3>
          {plan ? (
            <>
              <LabSelect
                label={gt`Mission`}
                placeholder={gt`Choose a mission`}
                items={plans.map((p) => ({ id: p.id, label: p.goal }))}
                value={plan.id}
                choose={(v) => {
                  choose("");
                  tell("");
                  select(v);
                }}
              />
              <pre className="max-h-60 overflow-auto rounded-lg bg-muted/40 p-3 font-sans text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere">
                {brief}
              </pre>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => visit(plan)}
                >{gt`Open plan`}</Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void navigator.clipboard.writeText(brief).then(
                      () => tell(gt`Status request copied.`),
                      () => tell(gt`Clipboard unavailable. Select the text to copy it.`),
                    );
                  }}
                >
                  <ClipboardCopyIcon />
                  {gt`Copy status request`}
                </Button>
              </div>
              <LabSelect
                label={gt`Optional task`}
                value={selected?.id ?? "none"}
                placeholder={gt`Status only`}
                items={[
                  { id: "none", label: gt`Status only` },
                  ...ready.map((s) => ({ id: s.id, label: s.title })),
                ]}
                choose={choose}
              />
              <p
                className={labHint}
              >{gt`Only ready, shared-folder assignments up to 8,000 characters can be included. Use T3 to launch isolated worktrees. A task uses the T3 project defaults if approved through Pup.`}</p>
              <Button
                size="sm"
                disabled={!write || busy}
                onClick={() => {
                  tell("");
                  ask(true);
                }}
              >{gt`Review private brief`}</Button>
            </>
          ) : (
            <p
              className={labHint}
            >{gt`Create a plan in Missions first. You can check current project activity here at any time.`}</p>
          )}
        </div>
      </div>
      {!open && message ? (
        <p className="text-sm wrap-anywhere" role="status">
          {message}
        </p>
      ) : null}
      {open && plan ? (
        <Modal
          title={gt`Save this brief for Pup?`}
          description={gt`Writes the objective, step names, chat IDs, states and chosen task to the T3 server outside synced notes. Anyone with access to those files may see it. Replaces any previous brief for this plan.`}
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
                onClick={() =>
                  void request({
                    action: "missionSave",
                    projectId,
                    mission: { id: plan.id, goal: plan.goal, steps: rows },
                  })
                }
              >{gt`Save on host`}</Button>
            </>
          }
        >
          <p className="whitespace-pre-wrap wrap-anywhere">{brief}</p>
          {task ? (
            <p className="rounded-md bg-muted p-3 text-xs whitespace-pre-wrap wrap-anywhere">
              {task}
            </p>
          ) : null}
          <p
            className={labHint}
          >{gt`Sharing a task neither approves it nor creates a ticket. Ask Pup to prepare it and wait for your reply.`}</p>
          {message ? (
            <p role="alert" className="text-sm">
              {message}
            </p>
          ) : null}
        </Modal>
      ) : null}
    </div>
  );
}
