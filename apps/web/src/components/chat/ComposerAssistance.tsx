import { useEffect, useEffectEvent, useState, useSyncExternalStore } from "react";
import { useAtomValue } from "@effect/atom-react";
import {
  CheckIcon,
  ChevronDownIcon,
  LayersIcon,
  LightbulbIcon,
  Undo2Icon,
  XIcon,
} from "lucide-react";
import { useGT } from "gt-react";
import type {
  ClarificationStyle,
  ComposerSkill,
  EnvironmentId,
  ModelSelection,
  ProjectId,
  ServerProviderSkill,
  SkillStudioInput,
  SkillStudioResult,
  ThreadId,
} from "@t3tools/contracts";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import { studioCommand } from "./SkillStudio";
import { selectedSkills, selectedLearning, subscribeToSkills } from "./companion/skills";
import { useBrainActions } from "./ProjectBrain";
import { ComposerBanner } from "./ComposerBanner";
import {
  composerHint,
  datasetNames,
  draftSkills,
  removeSkillMention,
  savedFormat,
} from "./composerAssistance.logic";

type FileInfo = { readonly id: string; readonly name: string };
type Props = {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  threadId: ThreadId | null;
  modelSelection: ModelSelection;
  skills: readonly ServerProviderSkill[];
  files: readonly FileInfo[];
  prompt: string;
  clarification: ClarificationStyle;
  replace: (original: string, next: string) => boolean;
};
type Request = (
  input: Extract<SkillStudioInput, { action: "sources" }>,
  signal: AbortSignal,
) => Promise<SkillStudioResult>;
type Source = { label: string; text: string; remove?: () => void };
const textStyle = "select-text text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere";

function SourceList({ sources }: { sources: readonly Source[] }) {
  const gt = useGT();
  return (
    <div className="max-h-44 space-y-1 overflow-auto rounded-md bg-muted/40 px-3 py-2">
      {sources.map(({ label, text, remove }) => (
        <div key={label} className="flex min-w-0 items-start gap-2">
          <details className="min-w-0 flex-1">
            <summary className="cursor-pointer py-1 text-xs font-medium wrap-anywhere">
              {label}
            </summary>
            <div className={textStyle + " pb-2"}>{text}</div>
          </details>
          {remove ? (
            <Button
              type="button"
              size="icon-xs"
              variant="ghost-muted"
              onClick={remove}
              aria-label={gt`Remove ${{ name: label }}`}
            >
              <XIcon />
            </Button>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export default function ComposerAssistance({ aimaxKey, ...props }: Props & { aimaxKey: string }) {
  const { environmentId, projectId, threadId, modelSelection } = props;
  const local = useSyncExternalStore(
    subscribeToSkills,
    () => selectedSkills(aimaxKey, props.prompt),
    () => null,
  );
  const learning = useSyncExternalStore(
    subscribeToSkills,
    () => selectedLearning(aimaxKey, props.prompt),
    () => undefined,
  );
  const allowed = useAtomValue(studioCommand.permissionAtom(environmentId, { action: "sources" }));
  const run = useAtomCommand(studioCommand, { reportFailure: false });
  const request: Request = async (input, signal) => {
    const result = await run({ environmentId, input }, { signal });
    if (result._tag === "Failure") throw squashAtomCommandFailure(result);
    return result.value;
  };
  return (
    <ComposerAssistanceView
      {...props}
      local={local}
      learning={learning}
      request={allowed ? request : null}
      key={JSON.stringify([
        environmentId,
        projectId,
        threadId,
        modelSelection.instanceId,
        modelSelection.model,
      ])}
    />
  );
}

export function ComposerAssistanceView({
  prompt,
  local,
  learning,
  modelSelection,
  threadId,
  projectId,
  clarification,
  replace,
  request,
  skills,
  files,
}: Omit<Props, "environmentId"> & {
  local?: ReturnType<typeof selectedSkills>;
  learning?: ReturnType<typeof selectedLearning>;
  request: Request | null;
}) {
  const gt = useGT();
  const brain = useBrainActions();
  const [expanded, setExpanded] = useState(false);
  const [dismissed, setDismissed] = useState<readonly string[]>([]);
  const [undo, setUndo] = useState<{ before: string; after: string } | null>(null);
  if (undo && undo.after !== prompt) setUndo(null);
  function apply(before: string, after: string) {
    if (before !== prompt || after.length > 48000 || !replace(before, after)) return false;
    setUndo({ before, after });
    return true;
  }
  const mentions = draftSkills(prompt, skills);
  const refs = mentions
    .filter(
      (s) =>
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s.name) && s.name.length <= 64 && s.path.length <= 4096,
    )
    .slice(0, 8)
    .map(({ name, path }) => ({ name, path }));
  const lookup = request && refs.length ? JSON.stringify(refs) : "";
  const [resolved, setResolved] = useState<{
    key: string;
    items: readonly ComposerSkill[];
  } | null>(null);
  if (resolved && resolved.key !== lookup) setResolved(null);
  const [settled, setSettled] = useState("");
  const load = useEffectEvent((signal: AbortSignal) => {
    if (!request) return;
    void request(
      { action: "sources", threadId, projectId, modelSelection, skills: refs },
      signal,
    ).then(
      (result) => {
        if (!signal.aborted && result.action === "sources")
          setResolved({ key: lookup, items: result.skills });
      },
      () => {
        if (!signal.aborted) setResolved({ key: lookup, items: [] });
      },
    );
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Resolve explicit skill mentions on the host only when the selection changes.
  useEffect(() => {
    if (!lookup) return;
    const controller = new AbortController();
    const timer = setTimeout(() => load(controller.signal), 450);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [lookup]);
  const current = lookup && resolved?.key === lookup ? resolved : null;
  const loading = Boolean(lookup && !current);
  const selected = current?.items ?? [];
  const activeSkills = local?.skills ?? [];
  const selectedStyle =
    selected.find((item) => item.clarification)?.clarification ??
    activeSkills.find((item) => item.learning?.clarification)?.learning?.clarification ??
    clarification;
  const sources: Source[] = [];
  for (const mention of mentions) {
    const skill = selected.find((item) => item.name === mention.name);
    if (!skill && !mention.description) continue;
    sources.push({
      label: "$" + mention.name,
      text: skill?.instructions ?? mention.description,
      remove: () => apply(prompt, removeSkillMention(prompt, mention)),
    });
  }
  for (const [index, item] of activeSkills.entries()) {
    sources.push({
      label: gt`AIMAX · ${{ number: index + 1 }} · ${{ name: item.name }}`,
      text: item.instructions,
      remove: () => local?.remove?.(item.id),
    });
  }
  for (const [index, item] of (learning?.preferences ?? []).entries()) {
    sources.push({
      label: gt`Preference · ${{ number: index + 1 }}`,
      text: item.instruction,
      remove: () => learning?.omit(item.topic),
    });
  }
  for (const pin of brain?.pinned ?? []) {
    sources.push({ label: pin.path, text: pin.body, remove: () => brain?.skipPin(pin.path) });
  }
  const format =
    !loading && selectedStyle !== "manual" && mentions.length + activeSkills.length === 1
      ? savedFormat(
          prompt,
          [...selected, ...activeSkills].map((item) => item.instructions),
        )
      : null;
  const hint = !loading
    ? composerHint(
        prompt,
        files.map((f) => f.name),
        selectedStyle,
        sources.map((source) => source.text),
      )
    : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Keep local hints quiet until the user has paused typing.
  useEffect(() => {
    if (!hint || dismissed.includes(hint)) return;
    const timer = setTimeout(() => setSettled(prompt), 650);
    return () => clearTimeout(timer);
  }, [prompt, hint, dismissed]);
  const visible = hint && !dismissed.includes(hint) && settled === prompt ? hint : null;
  const showSources = sources.length > 0;
  return (
    <>
      {undo || visible || showSources ? (
        <ComposerBanner.Attachment>
          <ComposerBanner.Root variant="info" density="comfortable">
            <ComposerBanner.Row layout="wrap-actions">
              <ComposerBanner.Icon>
                {visible ? <LightbulbIcon /> : undo ? <CheckIcon /> : <LayersIcon />}
              </ComposerBanner.Icon>
              <ComposerBanner.Content>
                {undo ? (
                  gt`Prompt updated`
                ) : visible === "dataset" ? (
                  gt`Which dataset should the analysis use?`
                ) : visible === "audience" ? (
                  gt`Who is the presentation for?`
                ) : visible === "format" ? (
                  gt`Would a particular output format help?`
                ) : (
                  <span className="truncate">
                    {format
                      ? sources[0]?.label + " · " + format
                      : sources.map((source) => source.label).join(" · ")}
                  </span>
                )}
              </ComposerBanner.Content>
              <ComposerBanner.Actions>
                {undo ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      if (replace(undo.after, undo.before)) setUndo(null);
                    }}
                  >
                    <Undo2Icon />
                    {gt`Undo`}
                  </Button>
                ) : null}
                {showSources ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    aria-expanded={expanded}
                    onClick={() => setExpanded(!expanded)}
                  >
                    {gt`Context`} ({sources.length})<ChevronDownIcon />
                  </Button>
                ) : null}
                {undo || visible ? (
                  <ComposerBanner.Dismiss
                    type="button"
                    aria-label={gt`Dismiss`}
                    onClick={() => {
                      if (undo) setUndo(null);
                      else if (visible) setDismissed([...dismissed, visible]);
                    }}
                  />
                ) : null}
              </ComposerBanner.Actions>
            </ComposerBanner.Row>
            {visible && !undo ? (
              <div className="flex flex-wrap gap-1 px-2 pb-1">
                {(visible === "dataset"
                  ? datasetNames(files.map((f) => f.name)).map((name) => ({
                      label: name,
                      instruction: gt`Use ${{ name }}.`,
                    }))
                  : visible === "audience"
                    ? [
                        { label: gt`Executives`, instruction: gt`Write for executives.` },
                        { label: gt`Researchers`, instruction: gt`Write for researchers.` },
                        {
                          label: gt`General public`,
                          instruction: gt`Write for the general public.`,
                        },
                      ]
                    : [
                        { label: gt`Table`, instruction: gt`Present the results in a table.` },
                        { label: gt`Bullet points`, instruction: gt`Use bullet points.` },
                        { label: gt`Short summary`, instruction: gt`Give a short summary.` },
                      ]
                )
                  .slice(0, 4)
                  .map(({ label, instruction }) => (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      key={label}
                      onClick={() => {
                        if (apply(prompt, prompt.trimEnd() + "\n\n" + instruction))
                          setDismissed([...dismissed, visible]);
                      }}
                    >
                      <span className="max-w-44 truncate">{label}</span>
                    </Button>
                  ))}
              </div>
            ) : null}
            {showSources && expanded ? (
              <div className="px-2 pb-1">
                <SourceList sources={sources} />
              </div>
            ) : null}
          </ComposerBanner.Root>
        </ComposerBanner.Attachment>
      ) : null}
    </>
  );
}
