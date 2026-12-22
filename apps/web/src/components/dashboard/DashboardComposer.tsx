import { useGT } from "gt-react";
import { ArrowUpIcon, ExpandIcon, FolderPlusIcon } from "lucide-react";
import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { useAtom } from "@effect/atom-react";
import type { Atom } from "effect/reactivity";
import { openCommandPalette } from "../../commandPaletteBus";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import { EnhancePrompt } from "../chat/EnhancePrompt";
import { librarianModel, withPinnedContext } from "../chat/projectBrain.logic";
import { BrainButton, BrainComposerBar, useBrainActions } from "../chat/ProjectBrain";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { LabSelect } from "../studio/LabsShared";
import type { Studio } from "../studio/studio";
import { ProjectPicker } from "./DashboardPickers";
import type { Space } from "./useDashboard";

function DashboardEnhance({
  studio,
  modelId,
  prompt,
  disabled,
  replace,
}: {
  studio: Studio;
  modelId: string | undefined;
  prompt: string;
  disabled: boolean;
  replace: (expected: string, next: string) => boolean;
}) {
  const settings = useEnvironmentSettings(studio.project.environmentId);
  if (!settings.enhancePromptEnabled) return null;
  const selection = studio.models.find((m) => m.id === modelId)?.selection;
  return (
    <EnhancePrompt
      environmentId={studio.project.environmentId}
      projectId={studio.project.id}
      threadId={null}
      prompt={prompt}
      disabled={disabled}
      replace={replace}
      model={librarianModel(studio.providers ?? [], selection)}
      clarification={settings.clarificationStyle}
    />
  );
}

export function DashboardComposer({
  space,
  studio,
  start,
  message,
  composer,
}: {
  space: Space;
  studio?: Studio;
  start?: ((prompt: string) => Promise<boolean>) | undefined;
  message: Atom.Writable<string>;
  composer: Ref<(prompt: string) => void>;
}) {
  const gt = useGT();
  const [text, setText] = useAtom(message);
  const brain = useBrainActions();
  const input = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(
    composer,
    () => (prompt) => {
      setText((previous) => (previous ? previous + "\n\n" + prompt : prompt));
      input.current?.focus();
    },
    [setText],
  );
  const [busy, setBusy] = useState(false);
  const [selected, select] = useState<string>();
  const modelId = selected ?? studio?.models[0]?.id;
  const ready =
    !busy &&
    !!text.trim() &&
    (studio
      ? space.canChat &&
        !space.connecting &&
        (studio.models.length === 0 || studio.models.some((model) => model.id === modelId))
      : !!start);
  async function send() {
    if (!ready) return;
    setBusy(true);
    try {
      if (!studio) {
        if (await start?.(text.trim())) setText("");
        return;
      }
      if (!studio.canLaunch) {
        if (space.draft(text.trim())) setText("");
        return;
      }
      const pins = brain && !text.trimStart().startsWith("/") ? await brain.readPins() : "";
      if (pins === null || !input.current || input.current.value !== text) return;
      const prompt = withPinnedContext(text.trim(), pins);
      if (prompt.length > 64_000)
        throw new Error(gt`Shorten your message or skip the pinned notes.`);
      const id = await studio.launch({
        title: text.trim().split("\n")[0]!,
        prompt,
        modelId,
      });
      setText("");
      studio.open(id);
    } catch (error) {
      toastManager.add({
        type: "error",
        title: gt`Couldn’t start a new thread`,
        description: String(error),
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="@container shrink-0 bg-background px-3 pt-2 pb-safe">
      <div className="mx-auto mb-3 flex max-w-3xl flex-col gap-2 rounded-2xl border border-input bg-card p-2 shadow-sm focus-within:border-ring/75">
        {studio && brain ? (
          <div className="flex flex-wrap items-center justify-between gap-1">
            <BrainButton />
            {studio.canLaunch ? <BrainComposerBar inline /> : null}
          </div>
        ) : null}
        <Textarea
          ref={input}
          rows={1}
          unstyled
          aria-label={gt`New message`}
          placeholder={gt`Do anything`}
          dir="auto"
          value={text}
          maxLength={64000}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 @lg:flex-nowrap">
          <div className="min-w-0 max-w-[32%]">
            {space.projects.length ? (
              <ProjectPicker space={space} />
            ) : (
              <Button
                variant="ghost-muted"
                size="sm"
                onClick={() => openCommandPalette({ open: "add-project" })}
              >
                <FolderPlusIcon />
                {gt`Add project`}
              </Button>
            )}
          </div>
          {studio ? (
            <Button
              size="icon-sm"
              variant="ghost-muted"
              aria-label={gt`Open draft`}
              title={gt`Open draft`}
              disabled={busy || !space.canChat}
              onClick={() => space.draft(text || undefined)}
            >
              <ExpandIcon />
            </Button>
          ) : null}
          {studio ? (
            <DashboardEnhance
              key={studio.key}
              studio={studio}
              modelId={modelId}
              prompt={text}
              disabled={busy || !space.canChat}
              replace={(expected, next) => {
                if (!input.current || input.current.value !== expected || busy) return false;
                setText(next);
                input.current.focus();
                return true;
              }}
            />
          ) : null}
          <div className="ml-auto flex min-w-0 max-w-[46%] items-center justify-end gap-1.5">
            <div className="min-w-0">
              {studio?.models.length ? (
                <LabSelect
                  label={gt`Model`}
                  items={studio.models}
                  choose={select}
                  value={modelId ?? ""}
                  placeholder={gt`Choose a model`}
                  disabled={busy}
                />
              ) : null}
            </div>
            <Button
              size="icon"
              disabled={!ready}
              aria-label={studio?.canLaunch ? gt`Send message` : gt`Open draft`}
              title={studio?.canLaunch ? gt`Send message` : gt`Open draft`}
              onClick={() => void send()}
            >
              <ArrowUpIcon />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
