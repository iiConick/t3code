import { createContext, lazy, Suspense, use, useState, type ReactNode } from "react";
import { BookOpenIcon, BookPlusIcon } from "lucide-react";
import { useGT } from "gt-react";
import { useAtomValue } from "@effect/atom-react";
import {
  type ScopedThreadRef,
  type MessageId,
  type SkillStudioInput,
  type SkillDocument,
  type SkillStudioState,
  type SkillStudioResult,
  WS_METHODS,
} from "@t3tools/contracts";
import {
  createEnvironmentRpcCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { connectionAtomRuntime } from "~/connection/runtime";
import { fileTarget, revokeFileReview } from "./companion/learningStore";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const Dialog = lazy(() => import("./SkillStudioDialog"));
export type SkillSource = {
  text: string;
  messageId: MessageId;
  role: "user" | "assistant";
  learn?: boolean;
};
export type SkillSeed = {
  name: string;
  description: string;
  instructions: string;
  update?: { skill: SkillDocument; state: SkillStudioState };
};
type Open = (source: SkillSource | null, seed?: SkillSeed) => void;
type Reviewer = {
  model: string;
  threadId: ScopedThreadRef["threadId"];
  request: (input: SkillStudioInput, signal: AbortSignal) => Promise<SkillStudioResult>;
};
const OpenSkillStudio = createContext<{
  open: Open;
  writable: boolean;
  reviewer: Reviewer | null;
} | null>(null);
export function useSkillReviewer() {
  return use(OpenSkillStudio)?.reviewer ?? null;
}
export function useCanReviewSkill() {
  return Boolean(useSkillReviewer());
}
export function useSkillStudio(requireWrite = false) {
  const value = use(OpenSkillStudio);
  return value && (!requireWrite || value.writable) ? value.open : null;
}
export const studioCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:skill-studio",
  tag: WS_METHODS.skillStudio,
});

export function MessageSkillButton({ messageId, text, role }: SkillSource) {
  const gt = useGT();
  const open = useSkillStudio(true);
  if (!open || !text.trim()) return null;
  const label = role === "user" ? gt`Create skill from prompt` : gt`Create skill from reply`;
  return (
    <SharedTooltipTrigger
      label={label}
      render={
        <Button
          aria-label={label}
          type="button"
          size="xs"
          variant="ghost-muted"
          onClick={() => open({ messageId, text, role })}
        />
      }
    >
      <BookPlusIcon className="size-3" />
    </SharedTooltipTrigger>
  );
}

export function SkillsButton() {
  const gt = useGT();
  const open = useSkillStudio();
  if (!open) return null;
  return (
    <Button
      type="button"
      variant="ghost-muted"
      size="sm"
      className="[-webkit-app-region:no-drag]"
      title={gt`Manage skills`}
      aria-label={gt`Manage skills`}
      onClick={() => open(null)}
    >
      <BookOpenIcon />
      <span className="hidden lg:inline">{gt`Skills`}</span>
    </Button>
  );
}

export function SkillStudioProvider({
  thread,
  project,
  model,
  children,
  insert,
}: {
  thread: ScopedThreadRef | null;
  project: string;
  model: string | null;
  children: ReactNode;
  insert: (text: string) => boolean;
}) {
  const env = thread?.environmentId ?? null;
  const read = useAtomValue(studioCommand.permissionAtom(env, { action: "list" }));
  const write = useAtomValue(studioCommand.permissionAtom(env, { action: "save" }));
  const [session, setSession] = useState<{
    thread: ScopedThreadRef;
    source: SkillSource | null;
    seed: SkillSeed | null;
  } | null>(null);
  const run = useAtomCommand(studioCommand, { reportFailure: false });
  const allowed = read && thread !== null;
  const threadId = thread?.threadId;
  const request: Reviewer["request"] = async (input, signal) => {
    if (!thread || !allowed || thread.threadId !== input.threadId)
      throw new Error("Reopen the current chat to manage its skills.");
    const result = await run({ environmentId: thread.environmentId, input }, { signal });
    if (result._tag === "Failure") throw squashAtomCommandFailure(result);
    if (input.action === "save" && input.version && result.value.action === "save")
      revokeFileReview(thread.environmentId, fileTarget(input.scope, input.name, input.version));
    return result.value;
  };
  const value =
    allowed && env && threadId
      ? {
          writable: write,
          reviewer: write && model ? { model, threadId, request } : null,
          open: (source: SkillSource | null, seed?: SkillSeed) =>
            setSession({ thread: { environmentId: env, threadId }, source, seed: seed ?? null }),
        }
      : null;
  if (
    session &&
    (!allowed ||
      session.thread.threadId !== thread.threadId ||
      session.thread.environmentId !== env)
  ) {
    setSession(null);
  }
  return (
    <OpenSkillStudio value={value}>
      {children}
      {allowed &&
      session &&
      session.thread.threadId === thread.threadId &&
      session.thread.environmentId === env ? (
        <Suspense fallback={null}>
          <Dialog
            insert={insert}
            threadId={thread.threadId}
            model={model}
            project={project}
            source={session.source}
            seed={session.seed}
            writable={write}
            close={() => setSession(null)}
            request={request}
          />
        </Suspense>
      ) : null}
    </OpenSkillStudio>
  );
}
