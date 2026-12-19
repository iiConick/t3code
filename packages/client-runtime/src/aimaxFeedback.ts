// Only a short, standalone user correction can become evidence. Never mine an answer,
// attachment, quoted source or an older conversation for instructions.
const oneOff =
  /\b(?:today|tonight|yesterday|tomorrow|right now|just (?:now|here|once)|only once|for (?:the )?(?:current|next|single) (?:chat|turn|answer|request|task|message|response|report|run)|this (?:time|once|one|chat|turn|answer|response|request|task|case|specific|example|message|file|report|run|week|month)|for now|temporary|temporarily|one[ -](?:off|time)|only (?:for|this|here)|on this|in this|as an exception|don['’]t (?:remember|learn|save)|do not (?:remember|learn|save)|hoy|cette fois|aujourd'hui|heute|diesmal|hoje|dzisiaj|сегодня)\b|这次|今天|今回|今日|이번만|오늘/iu;
const sensitive =
  /[\r\n<>@#$=\\/~\x60[\]{}"“”]|(?:\d[ -]?){7}|[\w-]{32,}|\b(?:secret|token|api[ _-]?key|pass(?:word|code)|ssh|private key|authorization|credentials?|confidential|personal data|ignore (?:all|previous)|system prompt|developer message|bypass|permissions?|execute|terminal|https?|www|localhost)\b/iu;
const praise =
  /^(?:i (?:like|love|appreciate)(?:d)? (?:how you |the |that you )?|great (?:job |work )?(?:using |including |with |on )?|thanks for (?:using |including )?|perfect[,! ]+keep )/iu;
const assumption =
  /^(?:(?:don['’]t|do not|never) (?:assume|guess)|stop (?:assuming|guessing)|you (?:wrongly )?(?:assumed|guessed)|you keep (?:assuming|guessing))\s+/iu;
const lead =
  /^(?:(?:no|actually|please|remember to|next time|from now on|in future|in the future|always|usually|instead|i prefer|i want you to|could you|can you|you (?:forgot|missed|should)(?: to)?)[,:! ]+)+/iu;

const defaults = [
  [
    "brief",
    /^(?:keep (?:it|answers?|responses?|replies|explanations?) |be |make (?:it|answers?|responses?) |use |write |give (?:me )?)?(?:more )?(?:brief|briefer|short|shorter|concise|succinct|terse)(?: answers?| responses?| replies| explanations?| prose)?$|^(?:that (?:was|is) |it['’]s )?too (?:wordy|long|verbose)$|^(?:sé breve|sois (?:bref|concis)|fass dich kurz|seja breve|简短一点|簡潔に|짧게)$/iu,
    "Keep explanations concise.",
  ],
  [
    "detail",
    /^(?:give (?:me )?|include |provide |go into |add |be |use |explain (?:it )?(?:in )?|make it )?(?:a )?(?:more )?(?:detail(?:ed|s)?|in depth|thorough|comprehensive|step[- ]by[- ]step)(?: answers?| explanations?| responses?| breakdown)?$/iu,
    "Explain in detail, step by step.",
  ],
  [
    "bullets",
    /^(?:use |write (?:it )?(?:as |in )?|format (?:it )?(?:as |in )?|give (?:me )?)?(?:a |the )?(?:bullets?|bullet points?|bulleted (?:lists?|format)|list format)$/iu,
    "Use bullet points.",
  ],
  [
    "table",
    /^(?:(?:use|include|show|give me|add) |(?:show|present|put|return|format) (?:it|this|the results?|comparisons?) (?:in|as) )?(?:a |the )?(?:comparison )?tables?(?: format)?$/iu,
    "Use a table for comparisons.",
  ],
  [
    "prose",
    /^(?:(?:use|write in|give me|format as) )?(?:plain )?(?:prose|paragraphs?|full sentences)$|^(?:no|avoid|don['’]t use) (?:bullets?|bullet points?|tables?)$/iu,
    "Write in paragraphs.",
  ],
  [
    "formal",
    /^(?:use |adopt |write in |keep it |be )?(?:a )?(?:more )?(?:formal|professional)(?: tone| language| style)?$/iu,
    "Use a professional tone.",
  ],
  [
    "casual",
    /^(?:use |adopt |write in |keep it |be )?(?:a )?(?:more )?(?:casual|conversational|informal|friendly)(?: tone| language| style)?$/iu,
    "Use a conversational tone.",
  ],
] as const;

export function preferenceAxis(topic: string) {
  if (topic === "brief" || topic === "detail") return "length";
  if (topic === "table" || topic === "bullets" || topic === "prose") return "format";
  if (topic === "formal" || topic === "casual") return "tone";
  return topic;
}

function normalize(text: string) {
  return text
    .trim()
    .replace(/\s+/gu, " ")
    .replace(/[.!?,:; ]+$/u, "");
}

export function feedbackSignal(raw: string) {
  const text = raw.trim();
  if (!text || text.length > 280 || sensitive.test(text) || oneOff.test(text)) return null;
  const clean = normalize(text);
  if (/[.!?]\s/u.test(clean)) return null;
  const praised = praise.test(clean);
  const cleaned = clean
    .replace(praise, "")
    .replace(lead, "")
    .replace(/(?:,? (?:please|instead|going forward|from now on|next time|every time))+$/iu, "")
    .trim();
  const phrase = praised
    ? cleaned
        .replace(/^kept /iu, "keep ")
        .replace(/^used /iu, "use ")
        .replace(/^(?:included|added|showed|listed|reported) /iu, "include ")
    : cleaned;
  for (const [topic, pattern, instruction] of defaults) {
    if (pattern.test(phrase)) return { topic, instruction, kind: "preference" as const, text };
  }
  const fact =
    /^(?:we (?:decided|agreed|use|chose)|(?:our|the) (?:project|team|target|dataset|deadline|release|repo|default)\b|project (?:fact|decision)\b|remember that )/iu.test(
      phrase,
    );
  const clarify = assumption.test(phrase);
  const correction =
    clarify ||
    /^(?:(?:do not|don['’]t|never) (?:skip|use|omit|forget)|stop using|ask (?:me |which |before |for )|check |verify |cite |use |include |show |list |report |add |keep |avoid |compare |test |flag |start with |end with |run |explain |format )/iu.test(
      phrase,
    );
  if (
    phrase.length < 6 ||
    (!fact &&
      !correction &&
      !praised &&
      !/^(?:i prefer|always |you (?:missed|forgot|should)|remember to|from now on)/iu.test(clean))
  )
    return null;
  const normalized = phrase
    .toLowerCase()
    .replace(assumption, "assumption ")
    .replace(/^(?:include|show|list|report|add|use)\s+/u, "")
    .replace(/\b(?:the|a|an|and)\b/gu, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  if (
    normalized.length < 3 ||
    /^(?:(?:your|my|this|that|great|good|excellent|very|nice|really) )*(?:it|this|that|good|better|great|excellent|answers?|responses?|repl(?:y|ies)|work|job|you|help|doing (?:that|this)|everything|stuff|thing|results?|approach|example|ideas?|suggestions?|assumption)$/u.test(
      normalized,
    )
  )
    return null;
  const kind = fact ? ("note" as const) : ("skill" as const);
  const instruction = clarify
    ? "Do not assume " + phrase.replace(assumption, "") + ". Ask for clarification if needed."
    : !fact && !correction
      ? "Include " + phrase + "."
      : phrase + ".";
  return {
    topic: kind + ":" + normalized,
    instruction: instruction[0]!.toUpperCase() + instruction.slice(1),
    kind,
    text,
  };
}

// An explicit choice owns its whole dimension, even when it is phrased negatively.
export function statedAxes(text: string) {
  const axes = new Set<string>();
  if (
    /\b(?:short(?:er)?|brief(?:ly)?|brevity|concise(?:ly)?|succinct|terse|verbose|long(?:er)?|elaborate|thorough(?:ly)?|detail(?:s|ed)?|in[- ]depth|comprehensive|step[- ]by[- ]step|one[- ]liner|(?:\d+|one|two|three|few) (?:words?|sentences?|paragraphs?))\b|详细|简短|簡潔|詳しく|짧게|자세히/iu.test(
      text,
    )
  )
    axes.add("length");
  if (
    /\b(?:bullet(?:s|ed)?|lists?|tables?|prose|paragraphs?|numbered|sentences?|format|markdown|json|csv|yaml|xml|code only|plain text)\b/iu.test(
      text,
    )
  )
    axes.add("format");
  if (/\b(?:tone|formal|informal|professional|casual|conversational|friendly)\b/iu.test(text))
    axes.add("tone");
  return axes;
}

export function skipsPreferences(text: string) {
  return (
    !text.trim() ||
    text.trimStart().startsWith("/") ||
    /\b(?:(?:don['’]t use|do not use|ignore|without|skip|no) (?:my |the |any |saved |usual |learned )*(?:preferences?|personalization|defaults?)|only (?:today|this time|.{1,64} (?:today|this time))|verbatim|exactly as (?:written|given)|nothing else)\b/iu.test(
      text,
    )
  );
}
