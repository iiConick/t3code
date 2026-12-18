type TranscriptRow = {
  readonly type: string;
  readonly runId: string | null;
  readonly status: string;
  readonly messageId?: string | undefined;
  readonly text?: string | undefined;
  readonly phase?: string | undefined;
  readonly streaming?: boolean | undefined;
  readonly delivery?: string | undefined;
};

export function studioReply(
  items: readonly TranscriptRow[],
  latest: { runId: string; assistantMessageId: string | null; status: string } | null,
  expectedPrompt?: string,
) {
  const initial = expectedPrompt !== undefined;
  const index = initial
    ? items.findIndex((item) => item.type === "user_message")
    : items.findLastIndex((item) => item.type === "user_message");
  const prompt = items[index];
  if (initial && (!prompt?.runId || prompt.text?.trim() !== expectedPrompt.trim())) return null;
  const runId = initial ? prompt!.runId : (latest?.runId ?? null);
  const current = runId === latest?.runId;
  if (current && latest?.status !== "completed") return null;
  const messageId = current ? latest?.assistantMessageId : null;
  for (let n = index + 1, answer: TranscriptRow | undefined; n <= items.length; n++) {
    const item = items[n];
    if (!item || item.type === "user_message") {
      if (answer?.text?.trim()) return { text: answer.text, runId: answer.runId };
      return null;
    }
    if (
      item.type !== "assistant_message" ||
      item.runId !== runId ||
      item.delivery === "async" ||
      (messageId && item.messageId !== messageId)
    )
      continue;
    answer =
      item.status === "completed" &&
      item.streaming === false &&
      (!item.phase || item.phase === "final_answer")
        ? item
        : undefined;
  }
  return null;
}
