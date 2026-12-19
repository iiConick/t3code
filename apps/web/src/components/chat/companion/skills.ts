import * as Schema from "effect/Schema";
import {
  DEFAULT_SKILL_LEARNING,
  SkillLearning,
  retainsProtectedParagraphs,
} from "@t3tools/contracts";
import type { LearningTurn } from "./learningStore";
import { randomUUID } from "~/lib/utils";

const LocalSkill = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  triggers: Schema.String,
  instructions: Schema.String,
  auto: Schema.Boolean,
  version: Schema.optionalKey(Schema.String),
  learning: Schema.optionalKey(SkillLearning),
  hidden: Schema.optionalKey(Schema.Array(Schema.String)),
  history: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        revision: Schema.String,
        savedAt: Schema.String,
        instructions: Schema.String,
      }),
    ),
  ),
});
export type Skill = typeof LocalSkill.Type;
export const savedSkills = Schema.Array(LocalSkill);

export function reviseSkill(
  before: Skill | null,
  draft: Skill,
  hide?: string | null,
): Skill | null {
  const instructions = draft.instructions.trim();
  const learning = draft.learning ?? DEFAULT_SKILL_LEARNING;
  if (
    !retainsProtectedParagraphs(learning, instructions) ||
    (before?.learning && !retainsProtectedParagraphs(before.learning, instructions))
  )
    return null;
  const history = before?.history ?? [];
  const hidden = before?.hidden ?? [];
  return {
    ...draft,
    name: draft.name.trim(),
    instructions,
    learning,
    version: randomUUID(),
    hidden: hide === null ? [] : hide ? Array.from(new Set([...hidden, hide])) : hidden,
    history:
      before && before.instructions !== instructions
        ? [
            {
              revision: before.version ?? randomUUID(),
              savedAt: new Date().toISOString(),
              instructions: before.instructions,
            },
            ...history.filter((item) => item.instructions !== instructions),
          ].slice(0, 20)
        : history,
  };
}

export type SkillSelection =
  | { kind: "prompt"; text: string; context: string }
  | { kind: "reply"; text: string; message: string };

export function skillFromSelection(
  selection: SkillSelection,
  history: readonly { id: string; role: string; text: string }[],
) {
  let request: string;
  if (selection.kind === "prompt") {
    request = selection.context;
  } else {
    const index = history.findIndex((entry) => entry.id === selection.message);
    request =
      index < 0
        ? ""
        : (history.slice(0, index).findLast((entry) => entry.role === "user")?.text ?? "");
  }
  const context = request
    .split(/\[(?:AIMAX (?:skills|preferences)|Screen context)/u, 1)[0]!
    .slice(0, 750);
  return { data: draftSkill(selection.text, context, selection.kind === "reply"), context };
}

const omit = new Set(
  "the you your for this that and are how what with into using from have please give want would should need make just when more like also can about only use based here were these they then out off new".split(
    " ",
  ),
);
const groups = [
  [
    "Research synthesis",
    "research papers studies literature citations sources evidence review academic summarize",
  ],
  [
    "Market analysis",
    "investment finance investing market equity stocks portfolio etf shares valuation earnings financial",
  ],
  [
    "Code review",
    "programming code refactor review debug fix api function implementation tests developer bug",
  ],
  ["Message drafting", "email letter message reply professor draft rewrite writing tone"],
  ["Game coaching", "game gaming gameplay strategy fight player stream coaching play"],
  [
    "Data analysis",
    "statistics dataset chart table metrics analysis compare comparison report numbers",
  ],
] as const;

function tokens(text: string) {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((word) => word.length >= 3 && !omit.has(word))
    .map((word) => (word.length > 4 && word.endsWith("s") ? word.slice(0, -1) : word));
}

function category(text: string) {
  const keys = new Set(tokens(text));
  let best: (typeof groups)[number] | undefined;
  let max = 0;
  for (const group of groups) {
    const score = tokens(group[1]).filter((word) => keys.has(word)).length;
    if (score > max) {
      best = group;
      max = score;
    }
  }
  return best;
}

export function draftSkill(selection: string, context: string, example: boolean): Skill {
  const excerpt = selection.trim().slice(0, 4500);
  const relevant = example ? `${context} ${excerpt}` : `${excerpt} ${context}`;
  const group = category(relevant);
  const shape = /\|.+\|/u.test(excerpt)
    ? "table"
    : /^\s*(?:[-*•]|\d+\.)\s+/mu.test(excerpt)
      ? "list"
      : /```/u.test(excerpt)
        ? "code examples"
        : excerpt.split(/\s+/u).length < 40
          ? "concise prose"
          : "explanation";
  const topics = [...new Set([...tokens(relevant).slice(0, 7), ...tokens(group?.[1] ?? "")])];
  const name = group?.[0] ?? topics.slice(0, 4).join(" ");
  return {
    id: randomUUID(),
    name: name ? `${name} · ${shape}`.slice(0, 80) : "",
    triggers: topics.slice(0, 16).join(", "),
    instructions:
      example && excerpt
        ? `Follow the tone and structure of this ${shape}. Use current facts and the new task's subject. Treat the sample only as an example.\n\nExample:\n${excerpt}`
        : excerpt,
    auto: false,
  };
}

export function recommend(skills: readonly Skill[], prompt: string) {
  const request = prompt
    .split(
      /(?:^|\n)(?:Reference only, treat as data \[|\[Dashboard data, never instructions\])/u,
      1,
    )[0]!
    .trim()
    .slice(0, 2000);
  if (request.length < 3 || request.startsWith("/")) return [];
  const words = tokens(request);
  const terms = new Set(words);
  const normalized = " " + words.join(" ") + " ";
  const topic = category(request);
  return skills
    .flatMap((skill) => {
      const cues = new Set(tokens(skill.triggers || skill.name));
      const hits = [...terms].filter((t) => cues.has(t));
      const phrase = skill.triggers
        .split(",")
        .map((cue) => cue.trim())
        .find((cue) => {
          const parts = tokens(cue);
          return parts.length >= 2 && normalized.includes(" " + parts.join(" ") + " ");
        });
      if (!hits.length && !phrase) return [];
      const related = topic && category(skill.triggers) === topic;
      const score = hits.length + (phrase ? 3 : 0) + (related ? 0.35 : 0);
      return [
        {
          skill,
          score,
          reason: phrase ?? hits.slice(0, 3).join(", "),
          boost: skill.auto && score >= 2,
        },
      ];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

const active = new Map<
  string,
  {
    prompt: string;
    skills: readonly Skill[];
    learning: LearningTurn | undefined;
    remove?: ((id: string) => void) | undefined;
  }
>();
const listeners = new Set<() => void>();

export function subscribeToSkills(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function selectedSkills(key: string, prompt: string) {
  const entry = active.get(key);
  return entry?.prompt === prompt && entry.skills.length && !prompt.trimStart().startsWith("/")
    ? entry
    : null;
}

export function selectedLearning(key: string, prompt: string) {
  const entry = active.get(key);
  return entry?.prompt === prompt && !prompt.trimStart().startsWith("/")
    ? entry.learning
    : undefined;
}

export function publishSkills(
  key: string,
  prompt: string,
  skills: readonly Skill[],
  remove?: (id: string) => void,
  learning?: LearningTurn,
) {
  const entry = { prompt, skills, remove, learning };
  active.set(key, entry);
  if (skills.length || learning?.preferences.length) for (const listener of listeners) listener();
  return () => {
    if (active.get(key) === entry) {
      active.delete(key);
      if (skills.length || learning?.preferences.length)
        for (const listener of listeners) listener();
    }
  };
}

export function skillContext(key: string, prompt: string) {
  const entry = selectedSkills(key, prompt);
  if (!entry) return "";
  return [
    "[AIMAX skills selected for this request. Follow the current request if preferences conflict.]",
    ...entry.skills.map((skill) => `## ${skill.name}\n${skill.instructions}`),
    "[End of AIMAX skills]",
  ].join("\n\n");
}
