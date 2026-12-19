import type { ClarificationStyle, ServerProviderSkill } from "@t3tools/contracts";
import { collectComposerInlineTokens } from "@t3tools/shared/composerInlineTokens";
import {
  collectComposerContextReferences,
  replaceComposerContextReferences,
} from "@t3tools/shared/composerContextReferences";

export function draftSkills(prompt: string, catalog: readonly ServerProviderSkill[]) {
  return resolveDraftSkills(prompt, catalog).skills;
}

export function resolveDraftSkills(prompt: string, catalog: readonly ServerProviderSkill[]) {
  if (!prompt.includes("$")) return { skills: [], unresolved: false };
  const mentions = new Map<string, { start: number; end: number }[]>();
  for (const token of collectComposerInlineTokens(prompt + " ")) {
    if (token.type !== "skill" || !token.source.startsWith("$")) continue;
    const ranges = mentions.get(token.value);
    if (ranges) ranges.push(token);
    else mentions.set(token.value, [token]);
  }
  if (!mentions.size) return { skills: [], unresolved: false };
  const enabled = new Map<string, ServerProviderSkill | null>();
  for (const item of catalog) {
    if (item.enabled && item.userInvocable !== false && mentions.has(item.name))
      enabled.set(item.name, enabled.has(item.name) ? null : item);
  }
  const skills = Array.from(mentions).flatMap(([name, ranges]) => {
    const entry = enabled.get(name);
    if (!entry) return [];
    return [
      {
        name,
        path: entry.path,
        description: entry.description || entry.shortDescription || "",
        ranges,
      },
    ];
  });
  return { skills, unresolved: skills.length !== mentions.size };
}

export function removeSkillMention(prompt: string, skill: ReturnType<typeof draftSkills>[number]) {
  let text = prompt;
  for (const range of skill.ranges.toReversed()) {
    const end = prompt[range.end] === " " ? range.end + 1 : range.end;
    text = text.slice(0, range.start) + text.slice(end);
  }
  return text;
}

// The editor needs chip labels, never local attachment, thread or terminal identifiers.
export function editablePrompt(prompt: string) {
  const markers = new Map<string, string>();
  let index = 0;
  const text = replaceComposerContextReferences(prompt, ({ label, source }) => {
    const name = label.replace(/[⟦⟧]/g, "");
    let marker;
    do {
      marker = `⟦${++index} · ${name}⟧`;
    } while (prompt.includes(marker));
    markers.set(marker, source);
    return marker;
  });
  return {
    text,
    restore: (revision: string) =>
      revision.replace(/⟦\d+ · [^⟦⟧]*⟧/g, (marker) => markers.get(marker) ?? marker),
  };
}

function references(text: string) {
  // A trailing space confirms mentions at the end of a draft, as the editor does on send.
  const tokens = collectComposerInlineTokens(text + " ");
  const chips = collectComposerContextReferences(text);
  const links = Array.from(
    text.matchAll(/\]\(([^)\s]+)\)|https?:\/\/[^\s<>)]+/g),
    (match) => match[1] ?? match[0].replace(/[.,!?]+$/, ""),
  );
  return JSON.stringify([
    tokens.map((token) => token.source),
    chips.map((chip) => chip.source),
    links,
  ]);
}

export function preservesComposerReferences(before: string, after: string) {
  return !after.trimStart().startsWith("/") && references(before) === references(after);
}

const dataFile = /\.(?:csv|tsv|xls[xm]?|parquet|jsonl?|sqlite|sav|dta)$/i;
export function datasetNames(names: readonly string[]) {
  return Array.from(new Set(names.filter((name) => dataFile.test(name))));
}

export function savedFormat(prompt: string, instructions: readonly string[]) {
  if (
    /\b(only|instead|without|except|today|avoid|never|no|not|skip|list|paragraph|table|csv|json|format|bullet|chart|prose|plain text)\b/i.test(
      replaceComposerContextReferences(prompt, () => " "),
    )
  )
    return null;
  for (const text of instructions) {
    const rule = text
      .split(/\r?\n/)
      .find(
        (line) =>
          /^(?:[-*] |\d+\. )?(?:use|return|present|format|show|report|provide|output)\b.*\b(?:a |as |in )(?:markdown )?table\b/i.test(
            line,
          ) &&
          line.length <= 120 &&
          !/\b(?:if|unless|except|never|no|not|avoid|only|optional)\b/i.test(line),
      );
    if (rule) return rule.trim();
  }
  return null;
}
const audience =
  /\b(audience|executives?|academics?|students?|teams?|boards?|clients?|investors?|beginners?|customers?|public|technical|researchers?|stakeholders?)\b/i;
const outputFormat =
  /\b(tables?|lists?|bullets?|summary|brief|short|detailed|paragraphs?|charts?|format|markdown|json|csv)\b/i;
export function composerHint(
  prompt: string,
  names: readonly string[],
  style: ClarificationStyle,
  context: readonly string[] = [],
) {
  // Attaching a dataset adds its name to the draft. That alone is not a choice of dataset.
  const text = replaceComposerContextReferences(prompt, () => " ")
    .trim()
    .toLowerCase();
  if (!text || text.startsWith("/") || style === "manual") return null;
  const datasets = datasetNames(names);
  if (
    datasets.length > 1 &&
    /\b(analysis|analyse|analyze|dataset|train|classify|predict|fit the model)\b/.test(text) &&
    !/\b(each|both|all|every|combine|merge|compare|first|second|last|datasets|files)\b/.test(
      text,
    ) &&
    !datasets.some((n) => text.includes(n.toLowerCase()))
  )
    return "dataset";
  if (style === "independent") return null;
  if (
    text.length < 230 &&
    /\b(presentation|slide deck|slides|presentación|présentation|präsentation)\b/.test(text) &&
    !/\b(for|para|pour|für)\b/.test(text) &&
    !audience.test(text) &&
    !context.some((item) => audience.test(item))
  )
    return "audience";
  if (
    style === "collaborative" &&
    text.length < 100 &&
    /\b(summarize|summarise|analyze|analyse|review|compare|report)\b/.test(text) &&
    !/\b(only|usual)\b/.test(text) &&
    !outputFormat.test(text) &&
    !context.some((item) => outputFormat.test(item))
  )
    return "format";
  return null;
}
