import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { CheckIcon, HighlighterIcon, PencilIcon, PlusIcon, WandIcon, XIcon } from "lucide-react";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocalStorage } from "../../../hooks/useLocalStorage";
import { useOwnerWindow } from "../../../lib/ownerWindow";
import { Button } from "../../ui/button";
import { Dialog, DialogPopup, DialogTitle } from "../../ui/dialog";
import { Input } from "../../ui/input";
import { Switch } from "../../ui/switch";
import { Textarea } from "../../ui/textarea";
import { inferSkill } from "./ollama";
import {
  draftSkill,
  publishSkills,
  recommend,
  skillFromSelection,
  type Skill,
  type SkillSelection,
} from "./skills";

const Dashboard = lazy(() => import("./Dashboard"));
const savedSkills = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    triggers: Schema.String,
    instructions: Schema.String,
    auto: Schema.Boolean,
  }),
);
const none: readonly Skill[] = [];
type Entry = { id: string; role: string; text: string; streaming?: boolean | undefined };
type Edit = { data: Skill; context: string };
type Props = {
  scope: string;
  draft: string;
  prompt: string;
  history: readonly Entry[];
  disabled: boolean;
  model: string;
  choose: () => void;
  connect: (() => void) | undefined;
  insert: (text: string) => boolean;
};

function Mark() {
  return (
    <svg
      viewBox="0 0 32 24"
      className="h-4 w-5 text-aimax"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      aria-hidden
    >
      <path d="M2 22 16 2l14 20H10l8-12M7 22l9-14" />
    </svg>
  );
}

function SkillEditor({
  edit,
  save,
  cancel,
  remove,
}: {
  edit: Edit;
  save: (value: Skill) => void;
  cancel: () => void;
  remove: (() => void) | undefined;
}) {
  const gt = useGT();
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
    if (guess) setValue({ ...value, ...guess, auto: false });
    else setFailed(true);
    setPending(false);
  };
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h2 className="text-xl font-semibold">{remove ? gt`Edit skill` : gt`Create skill`}</h2>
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
      <div className="flex flex-wrap justify-end gap-2">
        {remove && (
          <div className="me-auto">
            <Button
              variant="ghost-destructive"
              onClick={() => (confirm ? remove() : setConfirm(true))}
            >
              {confirm ? gt`Confirm delete` : gt`Delete`}
            </Button>
          </div>
        )}
        <Button variant="ghost" onClick={cancel}>{gt`Cancel`}</Button>
        <Button
          disabled={pending || !value.name.trim() || !value.instructions.trim()}
          onClick={() =>
            save({ ...value, name: value.name.trim(), instructions: value.instructions.trim() })
          }
        >
          {gt`Save skill`}
        </Button>
      </div>
    </div>
  );
}

export function Aimax({
  scope,
  draft,
  prompt,
  history,
  disabled,
  model,
  choose,
  connect,
  insert,
}: Props) {
  const gt = useGT();
  const view = useOwnerWindow();
  const host = useRef<HTMLDivElement>(null);
  const [skills, saveSkills] = useLocalStorage(`aimax.skills.v1.${scope}`, none, savedSkills);
  const [tab, setTab] = useState<"dashboard" | "skills" | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [selected, setSelected] = useState("");
  const [included, setIncluded] = useState<string[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [hadPrompt, setHadPrompt] = useState(false);
  const [inspect, setInspect] = useState("");
  const [boardSelection, setBoardSelection] = useState("");
  const hasText = !!prompt.trim();
  if (hadPrompt !== hasText) {
    setHadPrompt(hasText);
    if (!hasText) {
      setIncluded([]);
      setExcluded([]);
      setInspect("");
    }
  }
  const command = prompt.trimStart().startsWith("/");
  const matches = recommend(skills, prompt);
  const pinned = skills.filter((skill) => included.includes(skill.id));
  const chosen = command
    ? []
    : [
        ...pinned,
        ...matches
          .filter(
            (m) => m.boost && !excluded.includes(m.skill.id) && !included.includes(m.skill.id),
          )
          .map((m) => m.skill),
      ].slice(0, 3);
  const offered = matches.filter(
    (m) => !chosen.includes(m.skill) && !excluded.includes(m.skill.id),
  );
  const inspected = skills.find(
    (s) => s.id === inspect && (chosen.includes(s) || offered.some((o) => o.skill === s)),
  );
  const close = () => {
    setTab(null);
    setEdit(null);
    setBoardSelection("");
  };
  const create = (text: string, example = false, context = "") => {
    setEdit({ data: draftSkill(text, context, example), context });
    setTab("skills");
  };
  const toggle = (id: string, on: boolean) => {
    setIncluded((prev) =>
      on ? [...prev.filter((item) => item !== id), id] : prev.filter((item) => item !== id),
    );
    setExcluded((prev) => (on ? prev.filter((item) => item !== id) : [...prev, id]));
    setInspect("");
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- The imperative send path can only read skills shown for this exact draft revision.
  useLayoutEffect(() => publishSkills(draft, prompt, chosen), [draft, prompt, chosen]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Draft selections stay in the composer. Sent messages use the timeline toolbar.
  useEffect(() => {
    const node = host.current;
    if (!node) return;
    const column = node.closest("[data-chat-column]");
    const readSelection = () => {
      const selection = view.getSelection();
      const parent = selection?.anchorNode?.parentElement?.closest("[data-testid=composer-editor]");
      const valid =
        parent &&
        column &&
        parent.closest("[data-chat-column]") === column &&
        parent.contains(selection?.focusNode ?? null);
      setSelected(valid ? (selection?.toString().trim().slice(0, 4500) ?? "") : "");
    };
    const captureSkill = (event: Event) => {
      const selection = (event as CustomEvent<SkillSelection>).detail;
      setEdit(skillFromSelection(selection, history));
      setTab("skills");
    };
    view.document.addEventListener("selectionchange", readSelection);
    node.addEventListener("aimax-skill", captureSkill);
    return () => {
      node.removeEventListener("aimax-skill", captureSkill);
      view.document.removeEventListener("selectionchange", readSelection);
    };
  }, [view, history]);

  return (
    <>
      <div data-aimax="" ref={host} className="col-start-1 row-start-1 flex">
        <Button
          size="xs"
          variant="ghost"
          onClick={() => setTab("dashboard")}
          aria-label={gt`Open AIMAX`}
        >
          <Mark />
          <span className="font-bold tracking-wider">AIMAX</span>
        </Button>
      </div>
      {(selected || chosen.length > 0 || offered.length > 0) && (
        <div className="col-span-full row-start-4 flex flex-wrap items-center gap-1 py-1">
          {selected && (
            <Button
              size="xs"
              variant="outline"
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => create(selected, false, prompt.slice(0, 480))}
            >
              <HighlighterIcon />
              {gt`Create skill`}
            </Button>
          )}
          {chosen.map((s) => (
            <div className="flex max-w-full items-center rounded-lg bg-aimax/15" key={s.id}>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => setInspect(inspect === s.id ? "" : s.id)}
              >
                <CheckIcon />
                <span className="max-w-40 truncate">{s.name}</span>
              </Button>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={gt`Remove ${{ name: s.name }} from this message`}
                onClick={() => toggle(s.id, false)}
              >
                <XIcon />
              </Button>
            </div>
          ))}
          {chosen.length < 3 &&
            offered.map(({ skill, reason }) => (
              <Button
                key={skill.id}
                size="xs"
                variant="outline"
                title={reason}
                onClick={() => setInspect(inspect === skill.id ? "" : skill.id)}
              >
                <WandIcon />
                <span className="max-w-44 truncate">{skill.name}</span>
              </Button>
            ))}
          {inspected && (
            <div className="w-full space-y-1 rounded-lg border p-2 text-xs">
              <p>
                {gt`Match`} · {matches.find((m) => m.skill.id === inspect)?.reason || gt`Manual`}
              </p>
              <p className="max-h-24 overflow-y-auto whitespace-pre-wrap">
                {inspected.instructions}
              </p>
              {!chosen.includes(inspected) && (
                <Button size="xs" onClick={() => toggle(inspect, true)}>{gt`Use once`}</Button>
              )}
            </div>
          )}
        </div>
      )}
      <Dialog
        open={tab !== null}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogPopup
          className="max-w-5xl"
          onKeyDown={(e) => {
            if (e.key === "Enter") e.stopPropagation();
          }}
        >
          <div className="flex min-h-14 items-center gap-4 border-b ps-5 pe-12">
            <DialogTitle>
              <span className="flex items-center gap-2 font-bold tracking-widest">
                <Mark />
                AIMAX
              </span>
            </DialogTitle>
            <div className="h-6 w-px bg-border" />
            {(["dashboard", "skills"] as const).map((name) => (
              <button
                type="button"
                key={name}
                aria-pressed={tab === name}
                className="h-14 border-b-2 border-transparent px-1 text-sm text-muted-foreground hover:text-foreground aria-pressed:border-aimax aria-pressed:text-foreground"
                onClick={() => {
                  setTab(name);
                  setEdit(null);
                  setBoardSelection("");
                }}
              >
                {name === "dashboard" ? gt`Dashboard` : gt`Skills`}
              </button>
            ))}
          </div>
          <div
            className="max-h-[68vh] min-h-0 overflow-y-auto p-4 sm:p-6"
            onMouseUp={() => {
              if (tab === "dashboard")
                setBoardSelection(view.getSelection()?.toString().trim().slice(0, 4500) ?? "");
            }}
          >
            {tab === "dashboard" ? (
              <Suspense fallback={<p>{gt`Opening dashboard…`}</p>}>
                <Dashboard
                  scope={scope}
                  disabled={disabled}
                  insert={(text) => {
                    if (insert(text)) close();
                  }}
                />
              </Suspense>
            ) : edit ? (
              <SkillEditor
                key={edit.data.id}
                edit={edit}
                cancel={() => setEdit(null)}
                save={(value) => {
                  saveSkills((all) => [value, ...all.filter((s) => s.id !== value.id)]);
                  setEdit(null);
                }}
                remove={
                  skills.some((s) => s.id === edit.data.id)
                    ? () => {
                        saveSkills((all) => all.filter((s) => s.id !== edit.data.id));
                        setEdit(null);
                      }
                    : undefined
                }
              />
            ) : tab === "skills" ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xl font-semibold">{gt`Project skills`}</h2>
                  <Button size="sm" onClick={() => create(prompt)}>
                    <PlusIcon />
                    {prompt ? gt`Save prompt as skill` : gt`New skill`}
                  </Button>
                </div>
                <p className="text-sm text-muted-foreground">{gt`Highlight a prompt or reply to capture a technique. Review each suggestion before saving. A checkmark in the composer means the instructions will be sent.`}</p>
                {skills.map((skill) => (
                  <div key={skill.id} className="space-y-2 rounded-xl border p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="me-auto font-semibold">{skill.name}</h3>
                      {skill.auto && <span className="text-xs text-aimax">{gt`Auto-boost`}</span>}
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        aria-label={gt`Edit ${{ name: skill.name }}`}
                        onClick={() => setEdit({ data: skill, context: "" })}
                      >
                        <PencilIcon />
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={command || (!chosen.includes(skill) && chosen.length >= 3)}
                        onClick={() => {
                          toggle(skill.id, !chosen.includes(skill));
                          close();
                        }}
                      >
                        {chosen.includes(skill) ? gt`Remove from draft` : gt`Use once`}
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">{skill.triggers}</p>
                    <p className="line-clamp-3 text-sm whitespace-pre-wrap">{skill.instructions}</p>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t px-5 py-3 text-xs text-muted-foreground">
            <HighlighterIcon className="size-4 text-aimax" />
            {boardSelection ? (
              <Button
                size="xs"
                variant="outline"
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => create(boardSelection, true)}
              >{gt`Create skill`}</Button>
            ) : (
              gt`Select text to create a skill`
            )}
            <div className="ms-auto flex items-center gap-1">
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  close();
                  choose();
                }}
              >
                <span className="max-w-40 truncate">{model || gt`Choose model`}</span>
              </Button>
              {connect && (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    close();
                    connect();
                  }}
                >{gt`Connect AI`}</Button>
              )}
            </div>
          </div>
        </DialogPopup>
      </Dialog>
    </>
  );
}
