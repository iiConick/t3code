import { useProjectTools } from "../ProjectTools";
import { useGT } from "gt-react";
import { CheckIcon, HighlighterIcon, PencilIcon, PlusIcon, WandIcon, XIcon } from "lucide-react";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { getLocalStorageItem, useLocalStorage } from "../../../hooks/useLocalStorage";
import { useOwnerWindow } from "../../../lib/ownerWindow";
import { Button } from "../../ui/button";
import { Dialog, DialogPopup, DialogTitle } from "../../ui/dialog";
import { useSkillStudio, useSkillReviewer, type SkillSource } from "../SkillStudio";
import { useLearning, type LearningContext } from "./useLearning";
import { eligibleSkill } from "./learningStore";
import type { Edit } from "./LocalSkillEditor";
import {
  draftSkill,
  publishSkills,
  recommend,
  savedSkills,
  skillFromSelection,
  type Skill,
  type SkillSelection,
} from "./skills";

const LearningPanel = lazy(() => import("./LearningPanel"));
const Dashboard = lazy(() => import("./Dashboard"));
const LocalSkillEditor = lazy(() => import("./LocalSkillEditor"));
const none: readonly Skill[] = [];
type Entry = { id: string; role: string; text: string; streaming?: boolean | undefined };
type Props = {
  context: LearningContext;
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

export function Aimax({
  context,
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
  const storageKey = `aimax.skills.v1.${scope}`;
  const [skills, saveSkills] = useLocalStorage(storageKey, none, savedSkills);
  const learning = useLearning(context, scope, draft, history);
  const studio = useSkillStudio(true);
  const reviewer = useSkillReviewer();
  const [source, setSource] = useState<SkillSource | null>(null);
  function write(previous: Skill | null, next: Skill | null) {
    const id = previous?.id ?? next?.id;
    if (!id) return false;
    try {
      const all = getLocalStorageItem(storageKey, savedSkills) ?? none;
      const current = all.find((s) => s.id === id) ?? null;
      if (
        previous?.version
          ? previous.version !== current?.version
          : JSON.stringify(current) !== JSON.stringify(previous)
      )
        return false;
      const rest = all.filter((s) => s.id !== id);
      saveSkills(next ? [next, ...rest] : rest);
      const saved = getLocalStorageItem(storageKey, savedSkills)?.find((s) => s.id === id);
      const success = next ? saved?.version === next.version : !saved;
      if (success && previous && eligibleSkill(previous) && (!next || !eligibleSkill(next)))
        learning.store.revoke(id);
      return success;
    } catch {
      return false;
    }
  }
  const [tab, setTab] = useState<"dashboard" | "skills" | "learning" | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [selected, setSelected] = useState("");
  const [included, setIncluded] = useState<string[]>([]);
  const [omitted, setOmitted] = useState<string[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [hadPrompt, setHadPrompt] = useState(false);
  const [inspect, setInspect] = useState("");
  const [boardSelection, setBoardSelection] = useState("");
  const hasText = !!prompt.trim();
  if (hadPrompt !== hasText) {
    setHadPrompt(hasText);
    if (!hasText) {
      setOmitted([]);
      setIncluded([]);
      setExcluded([]);
      setInspect("");
    }
  }
  const command = prompt.trimStart().startsWith("/");
  const matches = learning.mode.temporary ? [] : recommend(skills, prompt);
  const pinned = skills.filter((skill) => included.includes(skill.id));
  const chosen = command
    ? []
    : [
        ...pinned,
        ...matches
          .filter(
            (m) =>
              !learning.mode.unpersonalized &&
              m.boost &&
              !excluded.includes(m.skill.id) &&
              !included.includes(m.skill.id),
          )
          .map((m) => m.skill),
      ].slice(0, 3);
  const personal = learning.prepare(
    prompt,
    chosen,
    included,
    matches.filter((m) => !excluded.includes(m.skill.id) && m.score >= 2).map((m) => m.skill),
    omitted,
    (topic) => setOmitted((prior) => [...prior, topic]),
  );
  const turn = personal?.turn;
  const count = learning.batches.filter((b) => b.review?.status !== "skipped").length;
  const register = useProjectTools()?.setLibrary;
  const quiet = learning.mode.temporary || learning.mode.paused;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Only expose commands while the current composer owns this project's draft.
  useLayoutEffect(() => {
    if (!register) return;
    register({
      open: setTab,
      count,
      quiet,
      reviewSkill: (text) => {
        setSource(null);
        setEdit({ data: draftSkill(text, "", false), context: "" });
        setTab("skills");
      },
    });
    return () => register(null);
  }, [register, count, quiet]);
  const offered = matches.filter(
    (m) => !chosen.includes(m.skill) && !excluded.includes(m.skill.id),
  );
  const inspected = skills.find(
    (s) => s.id === inspect && (chosen.includes(s) || offered.some((o) => o.skill === s)),
  );
  const close = () => {
    setTab(null);
    setSource(null);
    setEdit(null);
    setBoardSelection("");
  };
  const create = (text: string, example = false, context = "") => {
    setSource(null);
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
  useLayoutEffect(
    () => publishSkills(draft, prompt, chosen, (id) => toggle(id, false), turn),
    [draft, prompt, chosen, toggle, turn],
  );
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
      setSource(null);
      setEdit(skillFromSelection(selection, history));
      setTab("skills");
    };
    const learn = (event: Event) => {
      setSource((event as CustomEvent<SkillSource>).detail);
      setEdit(null);
      setTab("skills");
    };
    view.document.addEventListener("selectionchange", readSelection);
    node.addEventListener("aimax-learn", learn);
    node.addEventListener("aimax-skill", captureSkill);
    return () => {
      node.removeEventListener("aimax-skill", captureSkill);
      node.removeEventListener("aimax-learn", learn);
      view.document.removeEventListener("selectionchange", readSelection);
    };
  }, [view, history]);

  return (
    <>
      <div data-aimax="" data-aimax-skills={skills.length || undefined} ref={host} hidden />
      {selected ||
      chosen.length > 0 ||
      offered.length > 0 ||
      personal?.preferences.length ||
      personal?.skipped.length ||
      learning.mode.temporary ||
      learning.mode.paused ||
      learning.mode.unpersonalized ? (
        <div className="col-span-full row-start-4 flex flex-wrap items-center gap-1 py-1">
          {learning.mode.temporary || learning.mode.paused || learning.mode.unpersonalized ? (
            <Button size="xs" variant="ghost-muted" onClick={() => setTab("learning")}>
              {learning.mode.temporary
                ? gt`Temporary chat`
                : learning.mode.paused
                  ? gt`Learning paused`
                  : gt`Personalization off`}
            </Button>
          ) : null}
          {personal?.preferences.map((p) => (
            <div
              key={p.topic}
              className="flex max-w-full items-center rounded-lg border border-aimax/25 bg-aimax/5"
            >
              <Button
                size="xs"
                variant="ghost"
                onClick={() => setTab("learning")}
                title={p.instruction}
              >
                <CheckIcon />
                <span className="max-w-56 truncate">{p.instruction}</span>
              </Button>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={gt`Remove ${{ name: p.instruction }} from this message`}
                onClick={() => turn?.omit(p.topic)}
              >
                <XIcon />
              </Button>
            </div>
          ))}
          {personal?.skipped.length ? (
            <Button
              size="xs"
              variant="ghost-muted"
              onClick={() => setTab("learning")}
              title={personal.skipped.map((p) => p.instruction).join("\n")}
            >
              {gt`Using the selected skill instead of saved defaults`}
            </Button>
          ) : null}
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
      ) : null}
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
          <div className="flex min-h-14 items-center gap-2 overflow-x-auto border-b ps-3 pe-10 sm:gap-4 sm:ps-5">
            <DialogTitle>
              <span className="flex items-center gap-2 font-bold tracking-widest max-sm:sr-only">
                <Mark />
                AIMAX
              </span>
            </DialogTitle>
            <div className="h-6 w-px bg-border" />
            {(["dashboard", "skills", "learning"] as const).map((name) => (
              <button
                type="button"
                key={name}
                aria-pressed={tab === name}
                className="h-14 border-b-2 border-transparent px-1 text-sm text-muted-foreground hover:text-foreground aria-pressed:border-aimax aria-pressed:text-foreground"
                onClick={() => {
                  setTab(name);
                  setEdit(null);
                  setSource(null);
                  setBoardSelection("");
                }}
              >
                {name === "dashboard"
                  ? gt`Project widgets`
                  : name === "skills"
                    ? gt`My skills`
                    : gt`Skill reviews`}
                {name === "learning" && count ? (
                  <span
                    aria-hidden="true"
                    className="ms-1.5 rounded-full bg-aimax/15 px-1.5 text-xs text-aimax"
                  >
                    {count}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
          <div
            key={tab}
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
            ) : tab === "learning" ? (
              <Suspense fallback={<p>{gt`Loading…`}</p>}>
                <LearningPanel learning={learning} skills={skills} write={write} close={close} />
              </Suspense>
            ) : edit ? (
              <Suspense fallback={<p>{gt`Loading…`}</p>}>
                <LocalSkillEditor
                  key={edit.data.id}
                  edit={edit}
                  reviewer={reviewer}
                  write={write}
                  cancel={() => {
                    setEdit(null);
                    setSource(null);
                  }}
                />
              </Suspense>
            ) : tab === "skills" ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="me-auto text-xl font-semibold">
                    {source ? gt`Learn from this` : gt`Project skills`}
                  </h2>
                  {studio && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        close();
                        studio(source);
                      }}
                    >{gt`Skill Studio`}</Button>
                  )}
                  {!source && (
                    <Button size="sm" onClick={() => create(prompt)}>
                      <PlusIcon />
                      {prompt ? gt`Save prompt as skill` : gt`New skill`}
                    </Button>
                  )}
                </div>
                {source ? (
                  <>
                    <blockquote className="max-h-24 select-text overflow-y-auto rounded-lg bg-muted/40 p-3 text-sm whitespace-pre-wrap wrap-anywhere">
                      {source.text}
                    </blockquote>
                    <p className="text-sm text-muted-foreground">{gt`Choose a local skill or open Skill Studio to review a skill file.`}</p>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">{gt`Highlight a prompt or reply to capture a technique. Review each suggestion before saving. A checkmark in the composer means the instructions will be sent.`}</p>
                )}
                {skills.map((skill) => (
                  <div key={skill.id} className="space-y-2 rounded-xl border p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="me-auto font-semibold">{skill.name}</h3>
                      {skill.auto && <span className="text-xs text-aimax">{gt`Auto-boost`}</span>}
                      <span className="text-xs text-muted-foreground">
                        {skill.learning?.mode === "assisted" ? gt`Assisted` : gt`Static`}
                      </span>
                      {source ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setEdit({ data: skill, saved: true, context: "", source })}
                        >{gt`Learn from this`}</Button>
                      ) : (
                        <>
                          {studio && (
                            <Button
                              size="xs"
                              variant="ghost-muted"
                              onClick={() => {
                                const name = skill.name
                                  .toLowerCase()
                                  .replace(/[^a-z0-9]+/g, "-")
                                  .slice(0, 64)
                                  .replace(/^-|-$/g, "");
                                close();
                                studio(null, {
                                  name,
                                  description: skill.triggers.trim() || skill.name,
                                  instructions: skill.instructions,
                                });
                              }}
                            >{gt`Copy to Skill Studio`}</Button>
                          )}
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            aria-label={gt`Edit ${{ name: skill.name }}`}
                            onClick={() => setEdit({ data: skill, context: "", saved: true })}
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
                        </>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{skill.triggers}</p>
                    <p className="line-clamp-3 text-sm whitespace-pre-wrap">{skill.instructions}</p>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t px-5 py-3 text-xs text-muted-foreground">
            {tab === "learning" ? (
              gt`Preferences are stored on this device. Chat history and sync are managed separately.`
            ) : (
              <>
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
              </>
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
