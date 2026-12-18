// oxlint-disable effecttsgo/node-builtin-import -- Native Windows filesystem lock errors can outlive a short-lived scanner or sync client.
import * as NodePath from "node:path";
import * as NodeTimersPromises from "node:timers/promises";

// Re-run the complete operation, including any check for edits made while waiting.
export async function withLockRetry(operation: () => Promise<void>) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (cause) {
      if (
        NodePath.sep !== "\\" ||
        attempt >= 12 ||
        !(cause instanceof Error && "code" in cause) ||
        !["EPERM", "EACCES", "EBUSY"].includes(String(cause.code))
      )
        throw cause;
      await NodeTimersPromises.setTimeout(Math.min(300, 50 * (attempt + 1)));
    }
  }
}
