import { diffLines } from "diff";
import { useGT } from "gt-react";

function textDiff(before: string, after: string) {
  const changes = diffLines(before.replaceAll("\r\n", "\n"), after.replaceAll("\r\n", "\n"), {
    ignoreNewlineAtEof: true,
    maxEditLength: 800,
    timeout: 50,
  });
  let line = 1;
  return changes?.map((part) => {
    const start = line;
    line += part.count;
    return { ...part, start };
  });
}

export function TextChanges({ before, after }: { before: string; after: string }) {
  const gt = useGT();
  const changes = textDiff(before, after);
  return (
    <div
      data-testid="note-changes"
      className="min-w-0 min-h-16 flex-1 select-text overflow-auto rounded-lg border bg-background py-2 font-mono text-xs leading-5"
    >
      {changes ? (
        changes.map((part) => {
          const marker = part.added ? "+ " : part.removed ? "− " : "  ";
          const color = part.added
            ? "bg-diff-addition/10 text-foreground"
            : part.removed
              ? "bg-diff-deletion/10 text-foreground"
              : "text-muted-foreground";
          return (
            <div key={part.start} className={"px-3 whitespace-pre-wrap wrap-anywhere " + color}>
              {marker + part.value.replace(/\n$/, "").replaceAll("\n", "\n" + marker)}
            </div>
          );
        })
      ) : (
        <div className="space-y-2 px-3">
          <p className="font-sans">{gt`Too many changes to compare. View the original and suggestion separately.`}</p>
          <div className="bg-diff-deletion/10 whitespace-pre-wrap wrap-anywhere">{before}</div>
          <div className="bg-diff-addition/10 whitespace-pre-wrap wrap-anywhere">{after}</div>
        </div>
      )}
    </div>
  );
}
