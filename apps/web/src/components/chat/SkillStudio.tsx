import { createContext, lazy, Suspense, use, useState, type ReactNode } from "react";
import { BookOpenIcon, BookPlusIcon } from "lucide-react";
import { useGT } from "gt-react";
import {
  AuthOrchestrationReadScope,
  AuthProvidersManageScope,
  AuthFilesystemWriteScope,
  AuthFilesystemReadScope,
  AuthOrchestrationOperateScope,
  type ScopedThreadRef,
  type MessageId,
  WS_METHODS,
} from "@t3tools/contracts";
import {
  createEnvironmentRpcCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { connectionAtomRuntime } from "~/connection/runtime";
import { useEnvironmentScope } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const Dialog = lazy(() => import("./SkillStudioDialog"));
export type SkillSource = { text: string; messageId: MessageId; role: "user" | "assistant" };
export type SkillSeed = { name: string; description: string; instructions: string };
type Open = (source: SkillSource | null, seed?: SkillSeed) => void;
const OpenSkillStudio = createContext<{ open: Open; writable: boolean } | null>(null);
export function useSkillStudio(requireWrite = false) {
  const value = use(OpenSkillStudio);
  return value && (!requireWrite || value.writable) ? value.open : null;
}
const studioCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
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
  const readChat = useEnvironmentScope(env, AuthOrchestrationReadScope);
  const manage = useEnvironmentScope(env, AuthProvidersManageScope);
  const read = useEnvironmentScope(env, AuthFilesystemReadScope);
  const write = useEnvironmentScope(env, AuthFilesystemWriteScope);
  const operate = useEnvironmentScope(env, AuthOrchestrationOperateScope);
  const [session, setSession] = useState<{
    thread: ScopedThreadRef;
    source: SkillSource | null;
    seed: SkillSeed | null;
  } | null>(null);
  const run = useAtomCommand(studioCommand, { reportFailure: false });
  const allowed = readChat && manage && read && operate && thread !== null;
  const threadId = thread?.threadId;
  const value =
    allowed && env && threadId
      ? {
          writable: write,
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
            request={async (input, signal) => {
              const result = await run({ environmentId: thread.environmentId, input }, { signal });
              if (result._tag === "Failure") throw squashAtomCommandFailure(result);
              return result.value;
            }}
          />
        </Suspense>
      ) : null}
    </OpenSkillStudio>
  );
}
