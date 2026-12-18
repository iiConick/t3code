import { useEffect, useEffectEvent, useState } from "react";
import type { ProjectBrainInput, ProjectBrainResult } from "@t3tools/contracts";

type ReviewInput = Extract<ProjectBrainInput, { action: "review" }>;
type ReviewResult = Extract<ProjectBrainResult, { action: "review" }>;
type Job = {
  key: string;
  input: ReviewInput;
  baseline: string | null;
} & (
  | { phase: "waiting" | "running" }
  | { phase: "done"; review: ReviewResult }
  | { phase: "failed"; error: string }
);

export type ReplyReview = {
  job: Job | null;
  enqueue: (input: ReviewInput) => void;
  cancel: () => void;
};

// A single request belongs to the current open chat. It never persists, follows a
// route change or retries after a failed or cancelled review.
export function useReplyReview(
  key: string,
  finished: string | null,
  request: (input: ReviewInput, signal: AbortSignal) => Promise<ProjectBrainResult>,
): ReplyReview {
  const [job, setJob] = useState<Job | null>(null);
  const current = key && job?.key === key ? job : null;
  if (job && !current) setJob(null);
  if (current?.phase === "waiting" && finished && finished !== current.baseline)
    setJob({ ...current, phase: "running" });

  const running = current?.phase === "running" ? current : null;
  const invoke = useEffectEvent(request);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Run one approved RPC on completion of the next turn, bound to this route.
  useEffect(() => {
    if (!running) return;
    const control = new AbortController();
    void invoke(running.input, control.signal).then(
      (review) => {
        if (!control.signal.aborted && review.action === "review")
          setJob({ ...running, phase: "done", review });
      },
      (cause: unknown) => {
        if (!control.signal.aborted)
          setJob({
            ...running,
            phase: "failed",
            error: cause instanceof Error ? cause.message : String(cause),
          });
      },
    );
    return () => control.abort();
  }, [running]);

  return {
    job: current,
    enqueue: (input) => {
      if (!current && key && input.useChat && input.threadId)
        setJob({ key, input, phase: "waiting", baseline: finished });
    },
    cancel: () => setJob(null),
  };
}
