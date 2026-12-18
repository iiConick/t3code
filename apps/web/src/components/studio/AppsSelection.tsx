import { useNavigate } from "@tanstack/react-router";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { PanelsTopLeftIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { chatMarkdownClipboardPayload } from "~/markdown-clipboard";
import { useProject, useThreadShell } from "~/state/entities";
import { useEnvironmentSessionId } from "~/state/session";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";

type SelectionDraft = { project: string; session: string; text: string; thread: string };
// Keep selections out of browser history, URLs and durable storage until explicitly saved.
let pending: SelectionDraft | null = null;

export function useAppSelection(project: string, session: string | null) {
  const [draft] = useState(() =>
    pending?.project === project && pending.session === session ? pending : null,
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- retire the one-shot handoff only after a committed mount, including in Strict Mode
  useEffect(() => {
    if (draft && pending === draft) pending = null;
  }, [draft]);
  return draft?.project === project && draft.session === session ? draft : null;
}

export function AppsSelection({
  threadRef,
  text,
  dismiss,
}: {
  threadRef: ScopedThreadRef;
  text: string;
  dismiss: () => void;
}) {
  const navigate = useNavigate();
  const gt = useGT();
  const view = useOwnerWindow();
  const session = useEnvironmentSessionId(threadRef.environmentId);
  const shell = useThreadShell(threadRef);
  const project = useProject(
    shell ? { environmentId: threadRef.environmentId, projectId: shell.projectId } : null,
  );
  if (!session || !project || project.isScratch || project.archivedAt) return null;
  function start() {
    if (!session || !project) return;
    const selection = view.getSelection();
    const first = selection?.anchorNode?.parentElement;
    const last = selection?.focusNode?.parentElement;
    const structured = first?.closest("table,li") || last?.closest("table,li");
    const source =
      selection && !selection.isCollapsed && text.length <= 120_000 && structured
        ? (chatMarkdownClipboardPayload(selection)?.text ?? text)
        : text;
    if (source.length > 120_000) {
      toastManager.add({
        type: "warning",
        title: gt`Select less than 120,000 characters for an app.`,
      });
      return;
    }
    const studioProject = JSON.stringify([project.environmentId, project.id]);
    const handoff = { project: studioProject, session, text: source, thread: threadRef.threadId };
    pending = handoff;
    selection?.removeAllRanges();
    dismiss();
    void navigate({ to: "/dashboard", search: { view: "apps", studioProject } }).catch(() => {
      if (pending === handoff) pending = null;
      toastManager.add({ type: "error", title: gt`Couldn’t open the app builder.` });
    });
  }
  return (
    <Button type="button" size="sm" variant="ghost" onClick={start}>
      <PanelsTopLeftIcon aria-hidden="true" />
      {gt`Make interactive`}
    </Button>
  );
}
