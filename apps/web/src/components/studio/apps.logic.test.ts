import { expect, it } from "vite-plus/test";
import {
  appBars,
  appendRows,
  numericColumns,
  parseApp,
  serializeApp,
  type AppSource,
} from "./apps.logic";

function parse(text: string, format: AppSource = "auto") {
  const result = parseApp(text, "Item", format);
  if (!result.ok) throw new Error(result.issue);
  return result.app;
}

it("preserves escaped pipes, literal text, and missing cells through app export", () => {
  const app = parse(
    "| Study | Score | Notes |\n|:---|---:|---|\n| A \\| B | 83% | <script>alert(1)</script> |\n| C | 71.2% | |",
  );
  expect(app.rows).toEqual([
    ["A | B", "83%", "<script>alert(1)</script>"],
    ["C", "71.2%", ""],
  ]);
  const saved = { ...app, title: "Results", done: [true, false] };
  expect(parse(serializeApp(saved))).toEqual(saved);
  expect(appBars(saved, [1, 0]).map((b) => b.value)).toEqual([71.2, 83]);
});

it("keeps values aligned when more records arrive with reordered columns or missing fields", () => {
  const data = parse('[{"Team":"A","points":0},{"points":-2}]');
  const next = parse('Points,Team\n"1,200","Lions, Inc."\n7,"Two\nlines"');
  const combined = appendRows(data, next);
  expect(combined?.rows).toEqual([
    ["A", "0"],
    ["", "-2"],
    ["Lions, Inc.", "1,200"],
    ["Two\nlines", "7"],
  ]);
  expect(appendRows(data, parse("Count,Team\n9,Blue"))).toBeNull();
  expect(parse("Team\tPoints\nA\t9\nB\t").rows).toEqual([
    ["A", "9"],
    ["B", ""],
  ]);
  expect(numericColumns([["1.0"], ["1%"]], ["Value"])).toEqual([]);
});

it("round trips task progress and handles keys with special JavaScript names as text", () => {
  const tasks = parse("- [x] First\n- [ ] Next");
  expect(tasks.done).toEqual([true, false]);
  expect(parse(serializeApp(tasks))).toEqual(tasks);
  const categories = parse(
    '[{"__proto__":"constructor"},{"__proto__":"constructor"},{"constructor":"a"}]',
  );
  expect(categories.rows).toEqual([
    ["constructor", ""],
    ["constructor", ""],
    ["", "a"],
  ]);
  expect(appBars(categories, [0, 1, 2])[0]).toEqual({ label: "constructor", value: 2, text: "2" });
});

it("rejects malformed or oversized input before it can replace a saved dataset", () => {
  for (const value of [
    "A,B\n1,2,3",
    "A,A\n1,2",
    'A,B\n1,"unfinished',
    '{"format":"t3-app-v1","rows":"not an array"}',
    JSON.stringify(Array.from({ length: 501 }, () => ({ a: "x" }))),
    "a".repeat(120001),
    "| A | B |\n|---|---|\n| wrong |",
  ])
    expect(parseApp(value, "Item").ok).toBe(false);
  expect(parse("An update, today\nA plan, tomorrow", "lines").rows).toEqual([
    ["An update, today"],
    ["A plan, tomorrow"],
  ]);
});
