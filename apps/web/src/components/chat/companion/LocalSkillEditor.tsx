import { useEffect, useRef, useState } from "react";
import { useGT } from "gt-react";
import { HistoryIcon, WandIcon } from "lucide-react";
import { DEFAULT_SKILL_LEARNING } from "@t3tools/contracts";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Switch } from "../../ui/switch";
import { Textarea } from "../../ui/textarea";
import { SkillLearningControls } from "../SkillLearningControls";
import { SkillReviewPanel } from "../SkillReviewPanel";
import type { useSkillReviewer, SkillSource } from "../SkillStudio";
import { inferSkill } from "./ollama";
import { reviseSkill, type Skill } from "./skills";

export type Edit = { data: Skill; context: string; saved?: boolean; source?: SkillSource };

export default function LocalSkillEditor({
  edit,
  reviewer,
  write,
  cancel,
}: {
  edit: Edit;
  reviewer: ReturnType<typeof useSkillReviewer>;
  write: (previous: Skill | null, next: Skill | null) => boolean;
  cancel: () => void;
}) {
  const gt = useGT();
  const [source, setSource] = useState(edit.source);
  const [previous, setPrevious] = useState(edit.saved ? edit.data : null);
  const [panel, setPanel] = useState<"history" | "learn" | null>(
    edit.saved && edit.source && reviewer && edit.data.learning?.mode === "assisted"
      ? "learn"
      : null,
  );
  const [error, setError] = useState("");
  const [value, setValue] = useState(edit.data);
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const job = useRef<AbortController | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Cancel local inference when the user leaves this editor.
  useEffect(() => () => job.current?.abort(), []);
  const suggest = async () => {
    const controller = new AbortController();
    job.current = controller;
    setFailed(false);
    setPending(true);
    const guess = await inferSkill(value.instructions, edit.context, controller.signal).catch(
      () => null,
    );
    if (controller.signal.aborted) return;
    if (guess) setValue((current) => ({ ...current, ...guess, auto: false }));
    else setFailed(true);
    setPending(false);
  };
  const learning = value.learning ?? DEFAULT_SKILL_LEARNING;
  const dirty = !previous || JSON.stringify(previous) !== JSON.stringify(value);
  const history = previous?.history ?? [];
  const hidden = previous?.hidden ?? [];
  const conflict = gt`This skill changed or could not be saved. Reopen it and try again.`;
  const notice = error ? (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  ) : null;
  function save(draft: Skill, target: "learn" | "close" | "edit", hide?: string | null) {
    const next = reviseSkill(previous, draft, hide);
    if (!next) {
      setError(
        gt`Checked paragraphs must stay intact. Save after unlocking before you edit their text.`,
      );
      return;
    }
    if (!write(previous, next)) {
      setError(conflict);
      return;
    }
    setError("");
    setPrevious(next);
    setValue(next);
    setPanel(target === "learn" ? "learn" : null);
    if (target === "close") cancel();
  }
  if (panel && previous && (panel === "history" || (source && reviewer))) {
    const version = previous.version ?? "";
    return (
      <div className="mx-auto max-w-2xl space-y-3">
        <h2 className="text-xl font-semibold">
          {panel === "history" ? gt`Version history` : gt`Learn from this`}
        </h2>
        <SkillReviewPanel
          key={panel}
          local={{ history, hidden }}
          skill={{
            name: previous.name,
            description: previous.name,
            instructions: previous.instructions,
            revision: version,
            scope: "project",
          }}
          state={{
            version,
            learning: previous.learning ?? DEFAULT_SKILL_LEARNING,
            history,
            hidden: hidden.length,
          }}
          source={panel === "learn" ? (source ?? null) : null}
          model={reviewer?.model ?? null}
          threadId={reviewer?.threadId ?? null}
          request={reviewer?.request ?? null}
          edit={(draft) => {
            setSource(undefined);
            setValue({ ...previous, instructions: draft.instructions });
            setError("");
            setPanel(null);
          }}
          saving={false}
          save={(draft, hide) =>
            save({ ...previous, instructions: draft.instructions }, "close", hide)
          }
          back={() => {
            setPanel(null);
            setError("");
          }}
        />
        {notice}
      </div>
    );
  }
  const preview = source && reviewer && learning.mode === "assisted";
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">{previous ? gt`Edit skill` : gt`Create skill`}</h2>
        {history.length ? (
          <Button
            size="sm"
            variant="outline"
            disabled={pending || dirty}
            onClick={() => setPanel("history")}
          >
            <HistoryIcon />
            {gt`Version history`}
          </Button>
        ) : null}
      </div>
      <label className="block space-y-1 text-sm">
        <span>{gt`Skill name`}</span>
        <Input
          disabled={pending}
          value={value.name}
          maxLength={80}
          onChange={(e) => setValue({ ...value, name: e.currentTarget.value })}
        />
      </label>
      <label className="block space-y-1 text-sm">
        <span>{gt`Suggest for these tasks or keywords`}</span>
        <Input
          disabled={pending}
          value={value.triggers}
          maxLength={280}
          placeholder={gt`For example, literature review, research, papers`}
          onChange={(e) => setValue({ ...value, triggers: e.currentTarget.value })}
        />
      </label>
      <label className="block space-y-1 text-sm">
        <span>{gt`Instructions added to the agent’s input`}</span>
        <Textarea
          disabled={pending}
          value={value.instructions}
          rows={7}
          maxLength={5000}
          onChange={(e) => setValue({ ...value, instructions: e.currentTarget.value })}
        />
      </label>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Button
          size="sm"
          variant="outline"
          disabled={pending || !value.instructions.trim()}
          onClick={() => void suggest()}
        >
          <WandIcon />
          {pending ? gt`Inferring…` : gt`Refine with Ollama`}
        </Button>
        <span>{gt`Sends the instructions and nearby prompt to local Qwen.`}</span>
        {failed && <p role="alert">{gt`Check Ollama and qwen3-vl:2b. Your draft is unchanged.`}</p>}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Switch
          checked={value.auto}
          disabled={pending}
          onCheckedChange={(auto) => setValue({ ...value, auto })}
        />
        {gt`Auto-boost strong matches in this project`}
      </label>
      <p className="text-xs text-muted-foreground">
        {gt`Review the instructions and remove one-off details or secrets. Auto-boost adds them to matching messages until you turn it off.`}
      </p>
      <fieldset disabled={pending}>
        <SkillLearningControls
          value={learning}
          onChange={(learning) => setValue({ ...value, learning })}
          instructions={value.instructions}
          initiallyOpen={Boolean(edit.source)}
          hidden={hidden.length}
          clearHidden={dirty ? null : () => save(value, "edit", null)}
        />
      </fieldset>
      {notice}
      <div className="flex flex-wrap justify-end gap-2">
        {previous && (
          <div className="me-auto">
            <Button
              variant="ghost-destructive"
              disabled={pending}
              onClick={() => {
                if (!confirm) setConfirm(true);
                else if (write(previous, null)) cancel();
                else setError(conflict);
              }}
            >
              {confirm ? gt`Confirm delete` : gt`Delete`}
            </Button>
          </div>
        )}
        <Button variant="ghost" onClick={cancel}>{gt`Cancel`}</Button>
        <Button
          disabled={
            pending ||
            !value.name.trim() ||
            !value.instructions.trim() ||
            value.instructions.length > 5000
          }
          onClick={() =>
            preview && !dirty ? setPanel("learn") : save(value, preview ? "learn" : "close")
          }
        >
          {preview ? (dirty ? gt`Save and preview` : gt`Learn from this`) : gt`Save skill`}
        </Button>
      </div>
    </div>
  );
}
