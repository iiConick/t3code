import * as Schema from "effect/Schema";
import { readLocalStorageValue, writeLocalStorageValue } from "../../hooks/useLocalStorage";

// Only this public vocabulary crosses the network. Never pass a project name, prompt or thread title.
const topics = {
  "coding agents": ["openai/codex anthropics/claude-code", "coding agent", "openai-api"],
  Codex: ["openai/codex", "codex", "openai-codex"],
  "Claude Code": ["anthropics/claude-code", "claude code", "claude-code"],
  Cursor: ["getcursor/cursor", "cursor IDE", "cursor-ide"],
  "VS Code": ["microsoft/vscode", "VS Code", "visual-studio-code"],
  "local AI models": ["ollama/ollama ggml-org/llama.cpp", "local LLM", "ollama"],
  Electron: ["electron/electron", "electron", "electron"],
  "React Native": ["react/react-native expo/expo", "react native", "react-native"],
  React: ["react/react vercel/next.js", "react", "reactjs"],
  TypeScript: ["microsoft/TypeScript", "typescript", "typescript"],
  Python: ["python/cpython pandas-dev/pandas", "python", "python"],
  Rust: ["rust-lang/rust", "rust", "rust"],
  "GitHub Actions": ["actions/runner actions/checkout", "GitHub Actions", "github-actions"],
  Docker: ["docker/compose docker/for-win docker/for-mac", "docker", "docker"],
  Supabase: ["supabase/supabase", "supabase", "supabase"],
  Figma: ["figma/code-connect", "figma", "figma"],
  Blender: ["blender/blender", "blender", ""],
  "music production": ["audacity/audacity LMMS/lmms", "audio production", ""],
  photography: ["darktable-org/darktable RawTherapee/RawTherapee", "photography", ""],
  "machine learning": ["huggingface/transformers pytorch/pytorch", "machine learning", "pytorch"],
  "job hunting": ["AmruthPillai/Reactive-Resume", "job search", ""],
  "travel planning": ["osmandapp/OsmAnd organicmaps/organicmaps", "travel planning", ""],
  "personal finance apps": ["actualbudget/actual firefly-iii/firefly-iii", "personal finance", ""],
  "game development": ["godotengine/godot", "game development", ""],
  "online shopping": ["woocommerce/woocommerce medusajs/medusa", "ecommerce", "woocommerce"],
} as const;

export type PublicTopic = keyof typeof topics;
export const publicTopics = Object.keys(topics).toSorted((a, b) => a.localeCompare(b));
const communities: Partial<Record<PublicTopic, string>> = {
  Blender: "blender",
  "music production": "sound",
  photography: "photo",
  "job hunting": "workplace",
  "travel planning": "travel",
  "game development": "gamedev",
};

export function communityFor(topic: PublicTopic) {
  return communities[topic];
}
export function publicTopic(value: string | null): PublicTopic {
  return value && Object.hasOwn(topics, value) ? (value as PublicTopic) : "coding agents";
}

export function nextCheck(
  checked: number,
  timing: { minutes: number; clock?: string; weekdays?: readonly number[] },
) {
  if (!timing.clock) return checked + timing.minutes * 60000;
  const date = new Date(checked);
  const [hour, minute] = timing.clock.split(":");
  date.setHours(Number(hour), Number(minute), 0, 0);
  if (date.getTime() <= checked) date.setDate(date.getDate() + 1);
  if (timing.weekdays?.length) {
    for (let days = 0; days < 7 && !timing.weekdays.includes(date.getDay()); days++) {
      date.setDate(date.getDate() + 1);
    }
  }
  return date.getTime();
}

const patterns = {
  capacity:
    /at capacity|(?:server|service)[ _-]*(?:overload|busy)|\boverloaded\b|too many requests|\b429\b/i,
  usage:
    /\b(allowance|quota|credits?|billing|charged?|usage limits?|usage (?:counter|reset|budget)|token(?:s| limit)|costs?|rate limit|spending|deplet\w*)\b/i,
  history:
    /resum(e|ing)|compac(t|tion)|\bcontext\b|lost (?:a |my )?(?:chat|work|progress)|chat history|conversation history|restore (?:a |my )?session/i,
  access:
    /sign[ -]?in|log[ -]?in|access denied|unauthori[sz]ed|authenticat|oauth|\b40[13]\b|permission|approval/i,
  connection:
    /disconnect|reconnect|tim(e|ed)[ -]?out|connect(?:ion|ing)?\b|unreachable|network|socket|ssh\b|connection (?:refused|lost)|offline|\bsync\b/i,
  speed:
    /slow|performanc|\blag(?:gy|ging)?\b|memory|cpu\b|gpu\b|leak|latency|battery|excessive|high ram/i,
  stability:
    /crash|freez|\bfroz|unresponsive|unexpectedly|stuck|\bhang[s ]|panic|segfault|deadlock|aborts?\b|shuts? down/i,
  install:
    /\b(setup|install\w*|launch(?:ing|es)? (?:error|fail)|start[ -]?up|upgrade\w*|updat(?:e|ing|er)|dependency|dependencies|won.t start)\b/i,
  build: /\b(build|compil\w+|import|lint|type ?check|deploy\w*|workflow|CI|tests? fail\w*)\b/i,
  files:
    /\b(files?|folders?|attachments?|upload\w*|saving|saved?|download\w*|worktree\w*|git|pasting|paste|clipboard|images?)\b/i,
  display:
    /render|displays?|incorrect.*(text|size)|layout|scroll|sidebar|button|font|screen|missing (?:menu|icon|tab|button)|panel|blank|invisible|window\b|flicker|keyboard|shortcut/i,
  tools: /\b(mcp|tools?|subagents?|plugins?|extensions?|integrations?|command|terminal)\b/i,
};
const specific = [
  [
    "Figma",
    "styles",
    /(?:^|[\W_])(?:tokens?|styles?|colou?rs?|opacity|fills?|strokes?|fonts?|shadows?)(?:[\W_]|$)/i,
  ],
  [
    "Blender",
    "geometry",
    /\b(mesh\w*|uvs?|geometr\w+|vertices|vertex|boolean|polygons?|modifier\w*|normals?)\b/i,
  ],
  [
    "Blender",
    "rendering",
    /\b(render\w*|viewport|materials?|textures?|shader\w*|transparen\w+|eevee|cycles)\b/i,
  ],
  [
    "travel planning",
    "routes",
    /\b(routes?|routing|maps?|offline search|waypoints?|highway\w*|paths?|navigat\w+|directions?|turns?|shortcuts?|stops?)\b/i,
  ],
  [
    "music production",
    "recording",
    /\b(track\w*|playback|recording\w*|samples?|clips?|mixing|waveform\w*|volume|microphone\w*|audio)\b/i,
  ],
  [
    "job hunting",
    "applications",
    /\b(resumes?|résumés?|cv|applications?|interviews?|recruit\w*|hiring|applicant\w*)\b/i,
  ],
] as const;
export type Theme = keyof typeof patterns | (typeof specific)[number][1];
const general = Object.keys(patterns) as (keyof typeof patterns)[];
const themes: Theme[] = [...specific.map(([, key]) => key), ...general];
export function themeFor(title: string, topic?: string): Theme | undefined {
  const match = specific.find(([name, , pattern]) => name === topic && pattern.test(title));
  if (match) return match[1];
  if (/\bmcp\b/i.test(title) && !patterns.capacity.test(title)) return "tools";
  return general.find((key) => patterns[key].test(title));
}

export const BriefLink = Schema.Struct({
  title: Schema.String,
  url: Schema.String.check(
    Schema.isPattern(
      /^https:\/\/(?:github\.com\/[\w.-]+\/[\w.-]+\/(?:(?:issues|pull)\/\d+|releases\/tag\/[\w%.+/-]+)|news\.ycombinator\.com\/item\?id=\d+|stackoverflow\.com\/questions\/\d+|(?:blender|sound|photo|workplace|travel|gamedev)\.stackexchange\.com\/(?:questions|a)\/\d+|doi\.org\/10\.\d{4,9}\/[\w.+():/-]+|arxiv\.org\/abs\/\d{4}\.\d{4,5}(?:v\d+)?)$/,
    ),
  ),
  label: Schema.String,
  result: Schema.optionalKey(Schema.String),
  excerpts: Schema.optionalKey(Schema.Array(Schema.String)),
  index: Schema.optionalKey(Schema.Literals(["Crossref", "OpenAlex"])),
  date: Schema.Number,
});
export type BriefLink = typeof BriefLink.Type;
const validLink = Schema.is(BriefLink);
export const PublicFeed = Schema.Struct({
  topic: Schema.String,
  checked: Schema.Number,
  previousCheck: Schema.optionalKey(Schema.Number),
  items: Schema.Array(BriefLink),
  sample: Schema.Number,
});
export type PublicFeed = typeof PublicFeed.Type;
export type FeedKind = "pulse" | "patch" | "discover";
const week = 7 * 86400000;
const clean = (value: unknown) =>
  typeof value !== "string"
    ? ""
    : value
        .replace(/<[^>]{1,128}>/g, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&quot;|&#34;/gi, '"')
        .replace(/&#(?:x27|39);/gi, "'")
        .replace(/[\u202a-\u202e\u2066-\u2069]/gu, "")
        .replace(/^\s*\[(?:bug|bug report|issue)\]\s*:?\s*/i, "")
        .replace(/\s+/g, " ")
        .replace(/ +([!?,.])/g, "$1")
        .trim()
        .slice(0, 190);
function valid(item: BriefLink, since: number, now: number) {
  return item.title.length > 8 && validLink(item) && item.date >= since && item.date <= now + 60000;
}
type Report = BriefLink & { author: string };

export function reportsSinceCheck({ items, previousCheck, checked }: PublicFeed) {
  if (!previousCheck || previousCheck >= checked || previousCheck < checked - week) return [];
  return items
    .filter((item) => item.date > previousCheck && item.date <= checked)
    .toSorted((a, b) => b.date - a.date);
}

export function distinctReports(reports: readonly Report[], now: number, topic?: string) {
  const seen = new Set<string>();
  const authors = new Set<string>();
  const result: BriefLink[] = [];
  for (const { author, ...item } of reports) {
    if (!valid(item, now - week, now)) continue;
    const normalized = item.title
      .toLowerCase()
      .replace(/\[[^\]]{1,40}\]/g, "")
      .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
      .trim();
    const theme = themeFor(item.title, topic);
    const byAuthor = author && theme ? author + ":" + theme : "";
    if (
      !normalized ||
      seen.has(normalized) ||
      seen.has(item.url) ||
      (byAuthor && authors.has(byAuthor))
    )
      continue;
    seen.add(normalized);
    seen.add(item.url);
    if (byAuthor) authors.add(byAuthor);
    result.push(item);
  }
  return result;
}

export function rankedThemes(items: readonly BriefLink[], topic?: string) {
  const groups = new Map<string, BriefLink[]>();
  for (const item of items) {
    const key = themeFor(item.title, topic);
    if (!key) continue;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return themes
    .flatMap((theme) => {
      const reports = groups.get(theme);
      return reports && reports.length >= 2 ? [{ theme, reports }] : [];
    })
    .sort((a, b) => b.reports.length - a.reports.length)
    .slice(0, 3);
}

const records = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((raw) => raw !== null && typeof raw === "object") : [];
const record = (value: unknown) => records([value])[0] ?? {};
const epoch = (value: unknown) => (typeof value === "string" ? Date.parse(value) : NaN);

function fromIssues(
  data: unknown,
  topic: PublicTopic,
  matchTitle?: (title: string) => boolean,
): Report[] {
  const repos = topics[topic][0].toLowerCase().split(" ");
  if (record(data).incomplete_results === true) throw new Error("Incomplete search");
  return records(record(data).items).flatMap((item) => {
    const repo = clean(item.repository_url).split("/").slice(-2).join("/");
    const title = clean(item.title);
    const author = clean(record(item.user).login).toLowerCase();
    if (
      (matchTitle ? !matchTitle(title) : !repos.includes(repo.toLowerCase())) ||
      !Number.isInteger(item.number) ||
      item.pull_request ||
      author.endsWith("[bot]") ||
      /^(?:\[?(?:feat(?:ure)?(?: request)?|RFC|proposal|enhancement|docs|chore|tracking issue)[\]: ]|add support for )/i.test(
        title,
      )
    )
      return [];
    return [
      {
        title,
        label: repo.split("/")[1] + " #" + String(item.number),
        url: "https://github.com/" + repo + "/issues/" + String(item.number),
        date: epoch(item.created_at),
        author,
      },
    ];
  });
}

const hackerNews = "Hacker News";
const stackOverflow = "Stack Overflow";
const stackExchange = "Stack Exchange";
function questions(topic: PublicTopic, since: number) {
  const site = communityFor(topic);
  const tag = topics[topic][2];
  if (!site && !tag) return Promise.resolve(null);
  return request(
    "https://api.stackexchange.com/2.3/questions?pagesize=30&order=desc&sort=votes&site=" +
      (site ?? "stackoverflow") +
      (tag ? "&tagged=" + encodeURIComponent(tag) : "") +
      "&fromdate=" +
      Math.floor(since / 60000) * 60,
  );
}
function fromQuestions(data: unknown, site: string | undefined): Report[] {
  const host = site ? site + ".stackexchange.com" : "stackoverflow.com";
  return records(record(data).items).map((item) => ({
    title: clean(item.title),
    label: site ? stackExchange : stackOverflow,
    url: "https://" + host + "/questions/" + String(item.question_id),
    author: clean(record(item.owner).display_name),
    date: Number(item.creation_date) * 1000,
  }));
}

async function acceptedAnswers(topic: PublicTopic, site: string, now: number) {
  const since = now - week;
  const data = await questions(topic, since);
  const questionsByAnswer = new Map<number, Record<string, unknown>>();
  for (const q of records(record(data).items)) {
    if (
      typeof q.accepted_answer_id === "number" &&
      Number.isSafeInteger(q.accepted_answer_id) &&
      Number(q.creation_date) * 1000 >= since
    ) {
      questionsByAnswer.set(q.accepted_answer_id, q);
    }
    if (questionsByAnswer.size >= 6) break;
  }
  if (!questionsByAnswer.size) return [];
  const answers = await request(
    "https://api.stackexchange.com/2.3/answers/" +
      [...questionsByAnswer.keys()].join(";") +
      "?site=" +
      site +
      "&filter=withbody&sort=votes&order=desc",
  );
  return records(record(answers).items).flatMap((a) => {
    const q = questionsByAnswer.get(Number(a.answer_id));
    if (
      !q ||
      q.question_id !== a.question_id ||
      a.is_accepted !== true ||
      Number(a.score) < 0 ||
      typeof a.body !== "string"
    )
      return [];
    const result = clean(a.body.slice(0, 1200).split(/<\/(?:p|li)>/i)[0])
      .split(/(?<=[.!?])\s+/)
      .find(
        (s) =>
          s.length >= 15 &&
          s.length <= 150 &&
          s.split(/\s+/).length <= 23 &&
          /[.!?]$/.test(s) &&
          !/https?:|[{}<>]|try this|thanks|interesting question/i.test(s),
      );
    if (!result) return [];
    const item = {
      title: clean(q.title),
      url: "https://" + site + ".stackexchange.com/a/" + String(a.answer_id),
      label: stackExchange,
      date: Number(a.creation_date) * 1000,
      result,
    };
    return valid(item, since, now) ? [item] : [];
  });
}

function fromNews(data: unknown): Report[] {
  return records(record(data).hits).map((item) => ({
    title: clean(item.title),
    label: hackerNews,
    url: "https://news.ycombinator.com/item?id=" + String(item.objectID),
    date: epoch(item.created_at),
    author: clean(item.author),
  }));
}

function abstractText(value: unknown) {
  if (typeof value === "string")
    return value
      .slice(0, 4000)
      .replace(/<[^>]{1,128}>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const words: string[] = [];
  for (const [word, positions] of Object.entries(record(value))) {
    if (!Array.isArray(positions)) continue;
    for (const position of positions) {
      if (
        typeof position === "number" &&
        Number.isInteger(position) &&
        position >= 0 &&
        position < 600
      )
        words[position] = word;
    }
  }
  return words.join(" ");
}

function paperEvidence(value: unknown) {
  const sentences = abstractText(value)
    .split(/(?<=[.!?])\s+/)
    .filter(
      (sentence) =>
        sentence.length >= 30 &&
        sentence.length <= 190 &&
        /[.!?]$/.test(sentence) &&
        !/https?:|[$\\{}<>]|\b(?:keywords?|copyright|mailto)\b/i.test(sentence),
    )
    .map(clean);
  const found = sentences.findIndex(
    (sentence) =>
      sentence.length >= 45 &&
      sentence.length <= 162 &&
      sentence.split(/\s+/).length <= 24 &&
      /^[A-Z]/.test(sentence) &&
      /\d[%×]/.test(sentence),
  );
  const result = sentences[found];
  const excerpts = [
    ...new Set(
      found > 1 ? [sentences[0]!, sentences[found - 1]!, sentences[found]!] : sentences.slice(0, 2),
    ),
  ];
  return {
    ...(result ? { result } : {}),
    ...(excerpts.length ? { excerpts } : {}),
  };
}

function researchTopic(topic: PublicTopic) {
  if (["Codex", "Claude Code", "Cursor", "VS Code", "coding agents"].includes(topic))
    return "coding agent";
  if (topic === "local AI models") return "language model";
  if (topic === "Python") return topic + " programming";
  if (topic === "React") return topic + " JS";
  return topics[topic][1];
}

export function fromPapers(data: unknown, topic: PublicTopic): BriefLink[] {
  const keyword = researchTopic(topic).toLowerCase();
  const papers = records(record(data).results);
  const works = records(record(record(data).message).items);
  return [...papers, ...works]
    .flatMap((paper) => {
      if (
        ![
          "article",
          "preprint",
          "posted-content",
          "journal-article",
          "proceedings-article",
        ].includes(String(paper.type))
      )
        return [];
      const title = clean(Array.isArray(paper.title) ? paper.title[0] : paper.title);
      if (!title.replaceAll("-", " ").toLowerCase().includes(keyword)) return [];
      const doi =
        typeof paper.DOI === "string" ? "https://doi.org/" + clean(paper.DOI) : clean(paper.doi);
      const parts = record(paper.published)["date-parts"];
      const date =
        Array.isArray(parts) &&
        Array.isArray(parts[0]) &&
        parts[0].length === 3 &&
        parts[0].every(Number.isInteger)
          ? Date.UTC(parts[0][0], parts[0][1] - 1, parts[0][2])
          : epoch(paper.publication_date);
      const arxiv = /^https:\/\/doi\.org\/10\.48550\/arxiv\.(\d{4}\.\d{4,5})$/i.exec(doi)?.[1];
      return [
        {
          title,
          label: arxiv ? "arXiv" : paper.type === "preprint" ? "preprint" : "DOI",
          url: arxiv ? "https://arxiv.org/abs/" + arxiv : doi,
          date,
          index: typeof paper.DOI === "string" ? ("Crossref" as const) : ("OpenAlex" as const),
          ...paperEvidence(paper.abstract_inverted_index ?? paper.abstract),
        },
      ];
    })
    .sort((a, b) => Number(!!b.result) - Number(!!a.result) || b.date - a.date);
}

async function papers(topic: PublicTopic, now: number) {
  const iso = (value: number) => new Date(value).toISOString().slice(0, 10);
  const term = encodeURIComponent('"' + researchTopic(topic) + '"');
  const from = iso(now - 30 * 86400000);
  const until = iso(now);
  const results = (data: unknown) =>
    fromPapers(data, topic).filter((item) => valid(item, now - 31 * 86400000, now));
  const articles = await request(
    "https://api.crossref.org/works?query.title=" +
      term +
      "&filter=from-pub-date:" +
      from +
      ",until-pub-date:" +
      until +
      "&rows=25&select=title,published,abstract,DOI,type",
  )
    .then(results)
    .catch(() => []);
  if (articles.length) return articles;
  return request(
    "https://api.openalex.org/works?filter=title.search:" +
      term +
      ",from_publication_date:" +
      from +
      ",to_publication_date:" +
      until +
      "&sort=relevance_score:desc&per_page=24&select=title,publication_date,doi,abstract_inverted_index,type",
  ).then(results);
}

export function fromRelease(data: unknown, repo: string): BriefLink[] {
  const release = record(data);
  if (typeof release.body !== "string" || typeof release.tag_name !== "string") return [];
  const fixes: BriefLink[] = [];
  let inFixes = false;
  for (const line of release.body.split(/\r?\n/).slice(0, 180)) {
    if (/^#+ /.test(line)) {
      inFixes = /^#+ (?:bug )?fixes|^#+ bug fixes/i.test(line);
      continue;
    }
    if (
      !/^[-*] /.test(line) ||
      (!inFixes && !/^[-*] (?:fix(?:ed|es)?|prevent|resolve|correct|restore)\b/i.test(line))
    )
      continue;
    const title = clean(
      line
        .slice(2)
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*\x60]/g, "")
        .replace(/\s+\([a-f0-9]{7,40} by @[\w-]+\)$/i, "")
        .replace(/\s+\(?#\d+[^)]*\)?$/, ""),
    );
    if (title.length > 160 || !themeFor(title) || /https?:\/\//i.test(title)) continue;
    fixes.push({
      title,
      label: repo.split("/")[1] + " " + clean(release.tag_name).replace(/^rust-v/, "v"),
      url: "https://github.com/" + repo + "/releases/tag/" + encodeURIComponent(release.tag_name),
      date: epoch(release.published_at),
    });
    if (fixes.length === 14) break;
  }
  return fixes;
}

// A common symptom like "crash" or "timeout" alone cannot tie a release to an issue.
const fixSignals = [
  /\breconnect\w*/i,
  /\b(?:messages?|repl(?:y|ies)|responses?)\b/i,
  /\bmcp\b/i,
  /\bapprov/i,
  /\bsandbox/i,
  /\bpermission/i,
  /\b(?:clipboard|paste\w*|pasting)\b/i,
  /\b(?:screenshots?|images?)\b/i,
  /\bscroll/i,
  /\b(?:sign[ -]?in|login|oauth)\b/i,
  /\bre(?:sum|stor)/i,
  /\b(?:usage|quota|allowance)\b/i,
  /\bsync\b/i,
  /\b(?:overload|capacity)\b/i,
];

export function matchRelease(pulse: PublicFeed | undefined, patch: PublicFeed, position = 0) {
  const matches = pulse?.topic === patch.topic ? pulse.items : [];
  const fixes = patch.items.map((item) => {
    const repo = item.url.split("/").slice(0, 5).join("/") + "/issues/";
    const signals = fixSignals.filter((test) => test.test(item.title));
    const related = matches
      .filter((issue) => issue.url.startsWith(repo))
      .map((issue) => ({ issue, score: signals.filter((p) => p.test(issue.title)).length }))
      .filter(({ score }) => score >= 2)
      .sort((a, b) => b.score - a.score)
      .map(({ issue }) => issue);
    return { item, related };
  });
  return fixes.sort((a, b) => b.related.length - a.related.length)[position % fixes.length];
}

function mergedFixes(data: unknown, repo: string): BriefLink[] {
  return records(record(data).items).flatMap((item) => {
    const title = clean(item.title).replace(/^fix(?:\([^)]+\))?!?:\s*/i, "");
    const date = epoch(record(item.pull_request).merged_at);
    if (!themeFor(title) || !Number.isInteger(item.number) || !Number.isFinite(date)) return [];
    return [
      {
        title,
        date,
        url: "https://github.com/" + repo + "/pull/" + String(item.number),
        label: repo.split("/")[1] + " #" + String(item.number),
      },
    ];
  });
}

async function getFixes(repo: string, now: number) {
  const release = await request("https://api.github.com/repos/" + repo + "/releases/latest", true);
  const since = now - 45 * 86400000;
  const fixes = fromRelease(release, repo).filter((item) => valid(item, since, now));
  if (fixes.length) return fixes;
  const query =
    "is:pr is:merged repo:" +
    repo +
    " fix in:title merged:>=" +
    new Date(since).toISOString().slice(0, 10);
  const data = await request(
    "https://api.github.com/search/issues?per_page=24&sort=updated&order=desc&q=" +
      encodeURIComponent(query),
  );
  return mergedFixes(data, repo).filter((item) => valid(item, since, now));
}

const inflight = new Map<string, Promise<unknown>>();
const pending: Array<() => void> = [];
let active = 0;
async function read(url: string, allowMissing: boolean): Promise<unknown> {
  if (active >= 3) await new Promise<void>((resolve) => pending.push(resolve));
  active++;
  try {
    const { hostname, pathname } = new URL(url);
    const bucket =
      hostname === "api.github.com" && pathname.startsWith("/search/")
        ? hostname + "/search"
        : hostname;
    const key = "aimax:public-limit:v1:" + bucket;
    if (readLocalStorageValue(key, 0, Schema.Number) > Date.now())
      throw new Error("Feed rate limited");
    const response = await fetch(url, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
    });
    if (
      response.status === 429 ||
      (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")
    ) {
      const now = Date.now();
      const retry = response.headers.get("retry-after") ?? "";
      const retryAt = /^\d+$/.test(retry) ? now + Number(retry) * 1000 : Date.parse(retry);
      const reset = Number(response.headers.get("x-ratelimit-reset")) * 1000;
      const until = retryAt > now ? retryAt : reset > now ? reset : now + 15 * 60000;
      writeLocalStorageValue(key, Math.min(until, now + week), 0, Schema.Number);
    }
    if (allowMissing && response.status === 404) return null;
    if (!response.ok) throw new Error("Feed unavailable");
    return await response.json();
  } finally {
    active--;
    pending.shift()?.();
  }
}
function request(url: string, allowMissing = false) {
  const started = inflight.get(url);
  if (started) return started;
  const result = read(url, allowMissing).finally(() => inflight.delete(url));
  inflight.set(url, result);
  return result;
}

function discoveryScore(item: BriefLink) {
  const title = item.title;
  const desktop = typeof navigator !== "undefined" && /Win/.test(navigator.userAgent);
  const platformPenalty = desktop && /\bMac(?:OS)?\b|iPhone|iPad/i.test(title) ? -8 : 0;
  const practical =
    /parallel|slowing|cost|checklist|requirements|memory|context|reliab|recover|approv|failure|offline|in a browser|workflow|editor|test\b/i.test(
      title,
    )
      ? 2
      : 0;
  return platformPenalty + practical + Number(!!item.result);
}

export async function fetchPublicFeed(topic: PublicTopic, kind: FeedKind): Promise<PublicFeed> {
  const [repositories, keyword] = topics[topic];
  const community = communityFor(topic);
  const now = Date.now();
  const since = now - week;
  const repos = repositories.split(" ");
  const primary = repos[0]!;
  const keywords = keyword.toLowerCase().split(" ");
  const onTopic = (title: string) => {
    const words = title.toLowerCase().split(/[^a-z0-9]+/);
    return keywords.every((word) => words.some((w) => w === word || w === word + "s"));
  };
  const stories = () =>
    request(
      "https://hn.algolia.com/api/v1/search?query=" +
        encodeURIComponent(keyword) +
        "&tags=story&hitsPerPage=40&numericFilters=created_at_i%3E" +
        Math.floor(since / 60000) * 60,
    )
      .then(fromNews)
      .then((rows) => rows.filter((row) => onTopic(row.title)));
  let items: BriefLink[] = [];
  if (kind === "pulse") {
    const issues = (filters: string[]) =>
      request(
        "https://api.github.com/search/issues?per_page=70&sort=comments&order=desc&q=" +
          encodeURIComponent(
            [
              "is:issue",
              ...filters,
              "created:>=" + new Date(since).toISOString().slice(0, 19) + "Z",
            ].join(" "),
          ),
      );
    const query = [
      ...repos.map((name) => "repo:" + name),
      ...(primary === "openai/codex" || primary === "anthropics/claude-code" ? ["label:bug"] : []),
    ];
    const sources = await Promise.allSettled([
      issues(query).then((data) => fromIssues(data, topic)),
      stories().then((rows) =>
        rows.filter((r) =>
          /trouble|issues? with|struggl|frustrat|fail(?:ing|ure|s)?|broken|problems?|lost |overcharg|stuck|slow |errors?|bug[s ]|keeps |unusable|stopped\b|can[’']t|unable /i.test(
            r.title,
          ),
        ),
      ),
      questions(topic, since).then((data) => fromQuestions(data, community)),
    ]);
    if (!community && sources[0]?.status === "rejected")
      throw new Error("Issue search unavailable");
    items = distinctReports(
      sources.flatMap((r) => (r.status === "fulfilled" ? r.value : [])),
      now,
      topic,
    );
    if (!items.length && sources[0]?.status === "fulfilled") {
      const wider = await issues(["in:title", '"' + keyword + '"', "label:bug"]);
      items = distinctReports(fromIssues(wider, topic, onTopic), now, topic);
    }
  } else if (kind === "patch") {
    if (community) items = await acceptedAnswers(topic, community, now).catch(() => []);
    if (!items.length) items = await getFixes(primary, now);
  } else {
    const sources = await Promise.allSettled([
      stories().then((rows) =>
        rows
          .filter((r) => /^Show HN: /i.test(r.title))
          .map(({ title, label, url, date }) => ({
            title: title.slice(9).trim(),
            label,
            url,
            date,
          })),
      ),
      papers(topic, now),
    ]);
    items = sources
      .flatMap((result) => (result.status === "fulfilled" ? result.value.slice(0, 4) : []))
      .filter((item) => valid(item, now - 31 * 86400000, now))
      .sort((a, b) => discoveryScore(b) - discoveryScore(a));
  }
  if (!items.length) throw new Error("No verified findings");
  return { topic, checked: Date.now(), items, sample: items.length };
}
