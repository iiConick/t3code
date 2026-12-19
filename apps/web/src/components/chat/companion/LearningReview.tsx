import { useEffect, useRef, useState } from "react";
import { useGT } from "gt-react";
import { CheckIcon, PencilIcon } from "lucide-react";
import {
  preferenceAxis,
  type PatternBatch,
  type Preference,
} from "@t3tools/client-runtime/aimax-learning";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Textarea } from "../../ui/textarea";
import { useBrainActions } from "../ProjectBrain";
import { useSkillStudio } from "../SkillStudio";
import { eligibleSkill, parseFileTarget } from "./learningStore";
import { reviseSkill, type Skill } from "./skills";
import type { Learning } from "./useLearning";

const hint = "text-xs leading-relaxed text-muted-foreground";
const field = "grid min-w-0 gap-1 text-sm font-medium";
const warning = "text-sm text-destructive";

export function PreferenceEditor({
  learning,
  previous,
  batch,
}: {
  learning: Learning;
  previous: Preference | null;
  batch?: PatternBatch;
}) {
  const gt = useGT();
  const { project, store } = learning;
  const [editing, setEditing] = useState(!previous);
  const [value, setValue] = useState(previous?.instruction ?? batch?.review?.instruction ?? "");
  const [keywords, setKeywords] = useState(previous?.keywords ?? "");
  const [general, setGeneral] = useState(previous?.project === null);
  const [error, setError] = useState(false);
  const topic = previous?.topic ?? batch?.topic ?? "";
  const scope = general ? null : project.id;
  const replaced = learning.profile.preferences.find(
    (item) =>
      item.project === scope &&
      preferenceAxis(item.topic) === preferenceAxis(topic) &&
      (!previous || previous.project !== item.project),
  );
  function save(item: Preference | null) {
    if (!store.prefer(item, previous, batch)) {
      setError(true);
      return;
    }
    setError(false);
    setEditing(false);
  }
  return (
    <div className="grid min-w-0 gap-2 border-t pt-3">
      {editing ? (
        <>
          <label className={field}>
            {gt`Preference`}
            <Input
              maxLength={360}
              value={value}
              onChange={(e) => setValue(e.currentTarget.value)}
            />
          </label>
          <label className={field}>
            {gt`Only for these keywords`}
            <Input
              value={keywords}
              maxLength={160}
              onChange={(e) => setKeywords(e.currentTarget.value)}
              placeholder={gt`Optional · code, tests, review`}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={general}
              onChange={(e) => setGeneral(e.currentTarget.checked)}
            />
            {gt`General preference for personalized projects in this environment`}
          </label>
          {replaced ? (
            <p className={hint}>
              {gt`Replaces`} · {replaced.instruction}
            </p>
          ) : null}
          {!project.personalize || learning.mode.unpersonalized ? (
            <p
              className={hint}
            >{gt`Personalization is off. Your preference will stay saved until you enable it.`}</p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            {previous ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setValue(previous.instruction);
                  setKeywords(previous.keywords);
                  setGeneral(previous.project === null);
                  setEditing(false);
                  setError(false);
                }}
              >{gt`Cancel`}</Button>
            ) : null}
            <Button
              size="sm"
              disabled={!value.trim()}
              onClick={() =>
                save({
                  topic,
                  project: scope,
                  instruction: value.trim(),
                  keywords: keywords.trim(),
                })
              }
            >
              <CheckIcon />
              {gt`Save preference`}
            </Button>
          </div>
        </>
      ) : previous ? (
        <>
          <p className="select-text text-sm wrap-anywhere">{previous.instruction}</p>
          <div className="flex flex-wrap items-center gap-1">
            <span className={"me-auto wrap-anywhere " + hint}>
              {previous.project === null ? gt`General` : gt`This project`}
              {previous.keywords ? " · " + previous.keywords : ""}
            </span>
            <Button
              size="xs"
              variant="ghost"
              aria-label={gt`Edit preference`}
              onClick={() => setEditing(true)}
            >
              <PencilIcon />
              {gt`Edit`}
            </Button>
            <Button
              size="xs"
              variant="ghost-destructive"
              onClick={() => save(null)}
            >{gt`Forget`}</Button>
          </div>
        </>
      ) : null}
      {error ? (
        <p
          role="alert"
          className={warning}
        >{gt`This preference changed or could not be saved. Reopen Learning and try again.`}</p>
      ) : null}
    </div>
  );
}

type Props = {
  learning: Learning;
  batch: PatternBatch;
  skills: readonly Skill[];
  write: (before: Skill, next: Skill) => boolean;
  close: () => void;
};

function Procedure({ learning, batch, skills, write, close }: Props) {
  const gt = useGT();
  const studio = useSkillStudio(true);
  const brain = useBrainActions();
  const [instruction, setInstruction] = useState(batch.review?.instruction ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- A file preview must not reopen after the user exits the review.
  useEffect(() => () => active.current?.abort(), []);
  const locals = skills.filter(
    (s) => eligibleSkill(s) && (!batch.targets.length || batch.targets.includes(s.id)),
  );
  const options = [
    ...locals.map((s) => ({ value: s.id, label: s.name })),
    ...batch.targets.flatMap((t) => {
      const ref = parseFileTarget(t);
      return ref && studio ? [{ value: t, label: "$" + ref.name }] : [];
    }),
  ];
  const [target, setTarget] = useState(batch.targets.length === 1 ? batch.targets[0] : "");
  const chosen = locals.find((s) => s.id === target);
  const file = target ? parseFileTarget(target) : null;
  const draft = instruction.trim();
  const append = (text: string) => text.trimEnd() + "\n\n" + draft;
  const duplicate = chosen?.instructions.toLowerCase().includes(draft.toLowerCase());
  const invalid = gt`This skill changed or could not be saved. Reopen it and try again.`;
  const done = () => learning.store.resolve(batch);
  async function open() {
    if (!studio || !target) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    const current = await learning.openFile(target, controller.signal).catch(() => null);
    if (controller.signal.aborted) return;
    setPending(false);
    if (!current || current.skill.instructions.length + draft.length + 2 > 48000) {
      setError(invalid);
      return;
    }
    close();
    studio(null, {
      name: current.skill.name,
      description: current.skill.description,
      instructions: append(current.skill.instructions),
      update: current,
    });
  }
  function save() {
    if (!chosen) return;
    const next = reviseSkill(chosen, { ...chosen, instructions: append(chosen.instructions) });
    if (!next || !write(chosen, next)) {
      setError(invalid);
      return;
    }
    done();
  }
  async function capture() {
    if (!brain?.addNote) return;
    setPending(true);
    const added = await brain.addNote(draft, gt`Project decision`);
    setPending(false);
    if (added) {
      done();
      close();
      brain.open("tray");
    }
  }
  return (
    <div className="grid gap-3">
      <label className={field}>
        {batch.kind === "note" ? gt`Project decision` : gt`Proposed step`}
        <Textarea
          rows={2}
          value={instruction}
          disabled={pending}
          maxLength={360}
          onChange={(e) => setInstruction(e.currentTarget.value)}
        />
      </label>
      {batch.kind === "note" ? (
        <>
          <p
            className={hint}
          >{gt`Check this fact first. Second Brain will open the project tray for a separate review.`}</p>
          <div>
            <Button
              size="sm"
              disabled={!brain?.addNote || pending || !draft}
              onClick={() => void capture()}
            >{gt`Add to Second Brain tray`}</Button>
          </div>
        </>
      ) : (
        <>
          {batch.topic.startsWith("skill:assumption ") ? (
            <p className="text-sm font-medium">{gt`Should AIMAX ask for clarification next time?`}</p>
          ) : null}
          <p
            className={hint}
          >{gt`Choose an Assisted skill. Existing instructions and protected paragraphs stay intact.`}</p>
          {options.length ? (
            <div className="flex flex-wrap gap-1.5">
              {options.map((o) => (
                <Button
                  key={o.value}
                  variant={target === o.value ? "secondary" : "outline"}
                  aria-pressed={target === o.value}
                  size="sm"
                  disabled={pending}
                  onClick={() => {
                    setTarget(o.value);
                    setError("");
                  }}
                >
                  {o.label}
                </Button>
              ))}
            </div>
          ) : (
            <p
              className={hint}
            >{gt`Enable Assisted learning for a skill before adding this step.`}</p>
          )}
          {chosen ? (
            <div className="grid gap-2">
              <div className="max-h-40 overflow-auto rounded-lg border p-3 text-sm whitespace-pre-wrap wrap-anywhere">
                {chosen.instructions}
                <p className="mt-2 rounded-md bg-aimax/10 p-1.5">+ {draft}</p>
              </div>
              {duplicate ? <p className={hint}>{gt`Already in this skill`}</p> : null}
              <div>
                <Button
                  size="sm"
                  disabled={!!duplicate || !draft || append(chosen.instructions).length > 5000}
                  onClick={save}
                >{gt`Add to skill`}</Button>
              </div>
            </div>
          ) : file && studio ? (
            <div>
              <Button
                size="sm"
                disabled={pending || !draft}
                onClick={() => void open()}
              >{gt`Review in Skill Studio`}</Button>
            </div>
          ) : null}
        </>
      )}
      {error ? (
        <p role="alert" className={warning}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function ReviewCard(props: Props) {
  const gt = useGT();
  const { learning, batch } = props;
  const { review, examples } = batch;
  const { running, store, usage, project, canReview } = learning;
  const active = running === batch.topic;
  return (
    <div className="grid min-w-0 gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold">
          {batch.kind === "note"
            ? gt`Second Brain`
            : batch.kind === "skill"
              ? gt`Skill update`
              : gt`Personal preference`}
        </span>
        <span className={hint}>{gt`Distinct chats · ${{ count: examples.length }}`}</span>
      </div>
      <details className="rounded-lg bg-muted/40 px-3 py-2 text-sm">
        <summary className="cursor-pointer">{gt`Evidence`}</summary>
        {examples.map((item, index) => (
          <blockquote
            key={item.message}
            className="mt-2 select-text border-s-2 border-aimax/35 ps-2 wrap-anywhere"
          >
            <div className={hint}>
              {gt`Chat ${{ number: index + 1 }}`} · {new Date(item.time).toLocaleString()}
            </div>
            {item.text}
          </blockquote>
        ))}
      </details>
      {review?.reason ? <p className="select-text text-sm wrap-anywhere">{review.reason}</p> : null}
      {review?.status === "ready" ? (
        batch.kind === "preference" ? (
          <PreferenceEditor learning={learning} previous={null} batch={batch} />
        ) : (
          <Procedure {...props} />
        )
      ) : review?.status === "skipped" ? (
        <p className={hint}>{gt`No change recommended`}</p>
      ) : active ? (
        <div>
          <Button variant="outline" size="sm" onClick={learning.cancel}>{gt`Cancel review`}</Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {review ? <p className={hint}>{gt`Review interrupted. No change was made.`}</p> : null}
          <Button
            size="sm"
            disabled={!!running || !canReview || usage.used >= project.cap}
            onClick={() => void learning.review(batch, true)}
          >{gt`Review feedback`}</Button>
          <span className={hint}>
            {project.reviewer ? gt`Uses one model call` : gt`On device · no model`}
          </span>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className={hint}>
          {review?.model
            ? learning.models.find((m) => m.key === review.model)?.label
            : review
              ? gt`On device · no model`
              : null}
        </span>
        <Button
          size="xs"
          variant="ghost-muted"
          onClick={() => store.resolve(batch, true)}
        >{gt`Dismiss`}</Button>
      </div>
    </div>
  );
}
