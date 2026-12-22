import { useAtomValue } from "@effect/atom-react";
import type {
  ClarificationStyle,
  EnvironmentId,
  ModelSelection,
  ProjectId,
  ThreadId,
} from "@t3tools/contracts";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useGT } from "gt-react";
import { PencilLineIcon, Undo2Icon, XIcon } from "lucide-react";
import { useLayoutEffect, useState } from "react";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { studioCommand } from "./SkillStudio";
import { editablePrompt, preservesComposerReferences } from "./composerAssistance.logic";

type Draft = {
  prompt: string;
  disabled?: boolean;
  replace: (expected: string, next: string) => boolean;
};
type Editor = (text: string, signal: AbortSignal) => Promise<{ prompt: string; question: string }>;

export function EnhancePrompt({
  environmentId,
  projectId,
  threadId,
  model,
  clarification,
  ...draft
}: Draft & {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  threadId: ThreadId | null;
  model: ModelSelection | null;
  clarification: ClarificationStyle;
}) {
  const gt = useGT();
  const allowed = useAtomValue(studioCommand.permissionAtom(environmentId, { action: "enhance" }));
  const run = useAtomCommand(studioCommand, { reportFailure: false });
  if (!allowed) return null;
  async function enhance(text: string, signal: AbortSignal) {
    if (!model) throw new Error(gt`Enable Codex for this project to enhance prompts.`);
    const result = await run(
      {
        environmentId,
        input: {
          action: "enhance",
          projectId,
          threadId,
          modelSelection: model,
          prompt: text,
          sources: "",
          clarification,
        },
      },
      { signal },
    );
    if (result._tag === "Failure") throw squashAtomCommandFailure(result);
    if (result.value.action !== "enhance") throw new Error(gt`Your draft is unchanged. Try again.`);
    return result.value.result;
  }
  return <EnhancePromptButton {...draft} enhance={enhance} />;
}

export function EnhancePromptButton({
  prompt,
  disabled = false,
  replace,
  enhance,
}: Draft & { enhance: Editor }) {
  const gt = useGT();
  const [original, setOriginal] = useState<string | null>(null);
  const [job, setJob] = useState<{ text: string; controller: AbortController } | null>(null);
  const pending = job !== null;
  if (
    original !== null &&
    (!prompt.trim() || original === prompt || !preservesComposerReferences(original, prompt))
  )
    setOriginal(null);

  if (job && (job.text !== prompt || disabled)) setJob(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Abort the editor request on a draft change or unmount, even if the same text returns.
  useLayoutEffect(() => () => job?.controller.abort(), [job]);
  function cancel() {
    job?.controller.abort();
    setJob(null);
  }
  async function improve() {
    if (pending || disabled || !prompt.trim()) return;
    const controller = new AbortController();
    setJob({ text: prompt, controller });
    const snapshot = editablePrompt(prompt);
    try {
      const result = await enhance(snapshot.text, controller.signal);
      if (controller.signal.aborted) return;
      const next = snapshot.restore(result.prompt);
      if (!next.trim() || next.length > 48000 || !preservesComposerReferences(prompt, next)) {
        toastManager.add({
          type: "error",
          title: gt`The revision could not preserve your draft. Try again.`,
        });
        return;
      }
      if (next !== prompt) {
        if (!replace(prompt, next)) return;
        setOriginal(original ?? prompt);
      }
      if (result.question || next === prompt)
        toastManager.add({
          type: "info",
          title: result.question || gt`Your prompt is already clear.`,
        });
    } catch (cause) {
      if (!controller.signal.aborted)
        toastManager.add({
          type: "error",
          title: gt`Your draft is unchanged. Try again.`,
          description: cause instanceof Error ? cause.message : String(cause),
        });
    } finally {
      if (!controller.signal.aborted) setJob(null);
    }
  }
  const label = gt`Enhance prompt`;
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <Button
        type="button"
        size="xs"
        variant="ghost-muted"
        aria-busy={pending}
        disabled={
          disabled || !prompt.trim() || prompt.length > 48000 || prompt.trimStart().startsWith("/")
        }
        title={
          pending ? gt`Cancel` : gt`Rewrite this draft with Codex. Nothing is sent to the chat.`
        }
        onClick={pending ? cancel : () => void improve()}
      >
        {pending ? <XIcon /> : <PencilLineIcon />}
        {pending ? gt`Cancel` : label}
      </Button>
      {original !== null ? (
        <Button
          type="button"
          size="xs"
          variant="ghost-muted"
          disabled={disabled}
          title={gt`Restore the prompt from before the first enhancement`}
          onClick={() => {
            cancel();
            if (replace(prompt, original)) setOriginal(null);
          }}
        >
          <Undo2Icon />
          {gt`Revert`}
        </Button>
      ) : null}
    </div>
  );
}
