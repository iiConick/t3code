export type AppView = "table" | "tracker" | "chart";
export type MiniApp = {
  title: string;
  columns: string[];
  rows: string[][];
  done: boolean[];
  view: AppView;
  label: number;
  metric: number;
};
export type AppSource = "auto" | "lines" | "csv" | "json";
export const appLimit = { chars: 120_000, column: 96, cell: 5000, rows: 500, columns: 20 };
const version = "t3-app-v1";
const validNames = (names: string[]) =>
  names.length > 0 &&
  names.length <= appLimit.columns &&
  names.every((s) => !!s.trim() && s.length <= appLimit.column) &&
  new Set(names.map((s) => s.trim().toLowerCase())).size === names.length;
export function validApp(app: MiniApp) {
  return (
    typeof app?.title === "string" &&
    app.title.length <= appLimit.column &&
    ["table", "tracker", "chart"].includes(app.view) &&
    Array.isArray(app.columns) &&
    app.columns.every((s) => typeof s === "string") &&
    validNames(app.columns) &&
    Array.isArray(app.rows) &&
    app.rows.length <= appLimit.rows &&
    app.rows.every(
      (r) =>
        Array.isArray(r) &&
        r.length === app.columns.length &&
        r.every((s) => typeof s === "string" && s.length <= appLimit.cell),
    ) &&
    Array.isArray(app.done) &&
    app.done.length === app.rows.length &&
    app.done.every((d) => typeof d === "boolean") &&
    Number.isInteger(app.label) &&
    app.label >= 0 &&
    app.label < app.columns.length &&
    Number.isInteger(app.metric) &&
    app.metric >= -1 &&
    app.metric < app.columns.length &&
    serializeApp(app).length <= appLimit.chars
  );
}
export function serializeApp({ title, columns, rows, done, view, label, metric }: MiniApp) {
  return JSON.stringify({ format: version, title, columns, rows, done, view, label, metric });
}

export function appValue(value: string) {
  const field = value.trim();
  if (!/^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+|\.\d+)(?:\.\d+)?(?:[eE][+-]?\d+)?%?$/.test(field))
    return null;
  const n = Number(field.replaceAll(",", "").replace("%", ""));
  return Number.isFinite(n) ? n : null;
}

export function numericColumns(rows: string[][], columns: string[]) {
  return columns.flatMap((_, i) => {
    const cells = rows.map((r) => r[i]?.trim() ?? "").filter(Boolean);
    if (
      !cells.length ||
      cells.some((s) => appValue(s) === null || s.endsWith("%") !== cells[0]?.endsWith("%"))
    )
      return [];
    return [i];
  });
}

function splitCsv(text: string, separator: string) {
  const rows: string[][] = [];
  let row: string[] = [],
    item = "",
    quoted = false,
    closed = false;
  for (let i = 0; i <= text.length; i++) {
    const token = text[i] ?? "\n";
    if (quoted) {
      if (token !== '"') item += token;
      else if (text[i + 1] === '"') {
        item += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (token === separator || token === "\n") {
      row.push(item);
      if (row.length > appLimit.columns) return null;
      item = "";
      closed = false;
      if (token === "\n") {
        if (row.length > 1 || row[0]?.trim()) rows.push(row);
        if (rows.length > appLimit.rows + 1) return null;
        row = [];
      }
    } else if (closed) {
      if (!/\s/.test(token)) return null;
    } else if (token === '"' && !item) quoted = true;
    else item += token;
    if (item.length > appLimit.cell) return null;
  }
  return quoted ? null : rows;
}

function splitMarkdown(line: string) {
  const cells: string[] = [];
  let item = "";
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === "\\" && line[i + 1] === "|") {
      item += "|";
      i++;
    } else if (c === "|") {
      if (i !== 0) cells.push(item.trim());
      item = "";
    } else item += c;
  }
  if (item.trim() || !line.endsWith("|")) cells.push(item.trim());
  return cells;
}

const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const cell = (value: unknown) =>
  value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);

function table(columns: string[], rows: string[][], done?: boolean[]): MiniApp {
  const numeric = numericColumns(rows, columns);
  const metric = numeric.find((i) => i !== 0) ?? numeric[0] ?? -1;
  const label = columns.findIndex((_, i) => !numeric.includes(i));
  return {
    title: "",
    columns,
    rows,
    done: done ?? rows.map(() => false),
    view: done ? "tracker" : "table",
    label: label < 0 ? 0 : label,
    metric,
  };
}

function fromJson(raw: unknown, itemLabel: string): MiniApp | null {
  if (record(raw) && raw.format === version) {
    const { title, columns, rows, done, view, label, metric } = raw;
    const app = { title, columns, rows, done, view, label, metric } as MiniApp;
    return validApp(app) ? app : null;
  }
  const data = record(raw) ? [raw] : raw;
  if (!Array.isArray(data) || !data.length || data.length > appLimit.rows + 1) return null;
  if (data.every(record)) {
    const columns = [...new Set(data.flatMap((r) => Object.keys(r)))];
    if (!validNames(columns)) return null;
    return table(
      columns,
      data.map((r) => columns.map((k) => (Object.hasOwn(r, k) ? cell(r[k]) : ""))),
    );
  }
  if (data.every(Array.isArray)) {
    const [header, ...rows] = data;
    if (!header || header.length > appLimit.columns || !rows.length) return null;
    return table(
      header.map(cell),
      rows.map((r) => r.map(cell)),
    );
  }
  return table(
    [itemLabel],
    data.map((s) => [cell(s)]),
  );
}

export type Parsed =
  | { ok: true; app: MiniApp }
  | { ok: false; issue: "size" | "invalid" | "json" | "blank" };
export function parseApp(source: string, itemLabel: string, format: AppSource = "auto"): Parsed {
  if (source.length > appLimit.chars) return { ok: false, issue: "size" };
  const raw = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const text = raw.trimStart().startsWith("```")
    ? raw.trim().replace(/^```(?:json|csv|tsv|md|markdown|text)?[ \t]*\n([\s\S]+)\n```$/i, "$1")
    : raw;
  if (!text.trim()) return { ok: false, issue: "blank" };
  const lines = text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  const first = lines[0] ?? "";
  const json =
    format === "json" ||
    (format === "auto" &&
      (/^\{/.test(first) || (/^\[/.test(first) && !/^\[[ xX]\]\s/.test(first))));
  const auto = format === "auto";
  let app: MiniApp | null = null;
  if (lines.length > appLimit.rows + 2 && !json && format !== "csv" && !text.includes('"'))
    return { ok: false, issue: "size" };
  if (json) {
    try {
      app = fromJson(JSON.parse(text), itemLabel);
    } catch {
      return { ok: false, issue: "json" };
    }
  } else if (
    auto &&
    first.includes("|") &&
    lines[1]?.includes("-") &&
    splitMarkdown(lines[1]).every((c) => /^:?-+:?$/.test(c))
  ) {
    const columns = splitMarkdown(first);
    if (
      !validNames(columns) ||
      columns.length !== splitMarkdown(lines[1]).length ||
      lines.length < 3
    )
      return { ok: false, issue: "invalid" };
    app = table(columns, lines.slice(2).map(splitMarkdown));
  } else if (
    format === "csv" ||
    (auto &&
      lines.length > 1 &&
      (first.includes("\t") ||
        (first.includes(",") &&
          !/^(?:[-*+•]|\d+[.)])\s/.test(first) &&
          (lines.every((line) => line.includes(",")) || text.includes('"')))))
  ) {
    const rows = splitCsv(text, first.includes("\t") ? "\t" : ",");
    const [header, ...body] = rows ?? [];
    if (header && body.length)
      app = table(
        header.map((s) => s.trim()),
        body,
      );
  } else {
    if (lines.length > appLimit.rows) return { ok: false, issue: "size" };
    const values = lines.map((line) => line.replace(/^(?:[-*+•]|\d+[.)])\s+/, ""));
    const rows = values.map((line) => [line.replace(/^\[[ xX]\]\s+/, "")]);
    app = table(
      [itemLabel],
      rows,
      values.map((line) => /^\[[xX]\]\s+/.test(line)),
    );
  }
  return app && validApp(app) ? { ok: true, app } : { ok: false, issue: "invalid" };
}

export function appendRows(base: MiniApp, incoming: MiniApp) {
  const indexes = base.columns.map((c) =>
    incoming.columns.findIndex((other) => c.trim().toLowerCase() === other.trim().toLowerCase()),
  );
  if (indexes.includes(-1) || incoming.columns.length !== indexes.length) return null;
  const rows = incoming.rows.map((r) => indexes.map((i) => r[i] ?? ""));
  const merged = { ...base, rows: [...base.rows, ...rows], done: [...base.done, ...incoming.done] };
  return validApp(merged) ? merged : null;
}

export function appBars(app: MiniApp, matching: number[]) {
  if (app.metric === -1) {
    const counts = new Map<string, number>();
    for (const i of matching) {
      const key = app.rows[i]?.[app.label] ?? "";
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts].map(([label, value]) => ({ label, value, text: String(value) }));
  }
  return matching.flatMap((i) => {
    const row = app.rows[i];
    const text = row?.[app.metric] ?? "";
    const value = appValue(text);
    return value === null ? [] : [{ label: row?.[app.label] ?? "", value, text }];
  });
}
