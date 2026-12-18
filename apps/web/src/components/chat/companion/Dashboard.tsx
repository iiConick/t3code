import { randomUUID } from "~/lib/utils";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import {
  ArrowRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  LayersIcon,
  MessageSquarePlusIcon,
  NewspaperIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  TrendingUpIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { removeLocalStorageItem, useLocalStorage } from "../../../hooks/useLocalStorage";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Textarea } from "../../ui/textarea";
import {
  readWidget,
  sparkline,
  validWidget,
  widgetQuote,
  type Kind,
  type Op,
  type Reading,
  type Sample,
  type Widget,
} from "./widgets";

const widgets = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    title: Schema.String,
    source: Schema.String,
    selector: Schema.String,
    kind: Schema.Literals(["news", "feed", "stocks", "crypto", "stat"] as const),
    op: Schema.Literals(["count", "sum", "average", "minimum", "maximum"] as const),
  }),
);
const samples = Schema.Array(Schema.Struct({ time: Schema.String, value: Schema.Number }));
const empty: readonly Sample[] = [];

function Editor({
  item,
  cancel,
  save,
  remove,
  move,
}: {
  item: Widget;
  cancel: () => void;
  save: (widget: Widget) => void;
  remove: (() => void) | undefined;
  move: (by: number) => void;
}) {
  const gt = useGT();
  const [draft, setDraft] = useState(item);
  const [confirm, setConfirm] = useState(false);
  const labels: Record<Kind, string> = {
    news: gt`Hacker News`,
    feed: gt`RSS or Atom`,
    stocks: gt`Stocks and ETFs`,
    crypto: gt`Crypto`,
    stat: gt`Web statistic`,
  };
  const instructions: Record<Kind, string> = {
    news: gt`Search topic`,
    feed: gt`Public HTTPS feed URL`,
    stocks: gt`Up to eight Alpha Vantage tickers, separated by commas`,
    crypto: gt`Up to eight Coinbase symbols, separated by commas`,
    stat: gt`Public HTTPS page URL`,
  };
  const operations: Record<Op, string> = {
    count: gt`Count`,
    sum: gt`Sum`,
    average: gt`Average`,
    minimum: gt`Minimum`,
    maximum: gt`Maximum`,
  };
  return (
    <div className="mx-auto max-w-xl space-y-4 text-sm">
      <h2 className="text-xl font-semibold">{remove ? gt`Edit widget` : gt`Add widget`}</h2>
      <div className="flex flex-wrap gap-1">
        {(Object.keys(labels) as Kind[]).map((kind) => (
          <Button
            key={kind}
            size="sm"
            variant={draft.kind === kind ? "secondary" : "outline"}
            aria-pressed={draft.kind === kind}
            onClick={() => setDraft({ ...draft, kind, source: "" })}
          >
            {labels[kind]}
          </Button>
        ))}
      </div>
      <label className="block space-y-1">
        <span>{gt`Title`}</span>
        <Input
          value={draft.title}
          maxLength={64}
          onChange={(e) => setDraft({ ...draft, title: e.currentTarget.value })}
        />
      </label>
      <label className="block space-y-1">
        <span>{instructions[draft.kind]}</span>
        <Input
          value={draft.source}
          maxLength={420}
          onChange={(e) => setDraft({ ...draft, source: e.currentTarget.value })}
        />
      </label>
      {draft.kind === "stat" && (
        <>
          <label className="block space-y-1">
            <span>{gt`CSS selector`}</span>
            <Input
              font="mono"
              placeholder={gt`.product .price`}
              value={draft.selector}
              maxLength={160}
              onChange={(e) => setDraft({ ...draft, selector: e.currentTarget.value })}
            />
          </label>
          <div className="flex flex-wrap gap-1">
            {(Object.keys(operations) as Op[]).map((op) => (
              <Button
                key={op}
                size="sm"
                variant={draft.op === op ? "secondary" : "outline"}
                aria-pressed={draft.op === op}
                onClick={() => setDraft({ ...draft, op })}
              >
                {operations[op]}
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{gt`Count matching elements or take the first number in each. Use decimal points and comma thousands separators. No scripts run. If the site blocks reading, paste permitted HTML in the widget.`}</p>
        </>
      )}
      <p className="text-xs text-muted-foreground">{gt`Use public sources you have permission to read. Never put credentials in a URL. Changing the data source starts a new history.`}</p>
      {remove && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="xs" variant="outline" onClick={() => move(-1)}>
            <ChevronLeftIcon />
            {gt`Move earlier`}
          </Button>
          <Button size="xs" variant="outline" onClick={() => move(1)}>
            {gt`Move later`}
            <ChevronRightIcon />
          </Button>
        </div>
      )}
      <div className="flex justify-end gap-2">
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
          disabled={!validWidget(draft)}
          onClick={() => save({ ...draft, title: draft.title.trim(), source: draft.source.trim() })}
        >
          {gt`Save widget`}
        </Button>
      </div>
    </div>
  );
}

function Metric({ data, history }: { data?: Reading | undefined; history: readonly Sample[] }) {
  const gt = useGT();
  const last = history.at(-1);
  const value = data?.metric ?? last?.value;
  if (value === undefined) return null;
  const previous = history.at(-2);
  const diff = previous ? value - previous.value : null;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <strong className="text-3xl tabular-nums">{value.toLocaleString()}</strong>
        {diff !== null && (
          <span className="rounded-md bg-muted px-2 py-1 text-xs tabular-nums">
            {diff > 0 ? "+" : ""}
            {diff.toLocaleString()} {gt`since last refresh`}
          </span>
        )}
      </div>
      {history.length > 1 && (
        <svg
          viewBox="0 0 400 64"
          role="img"
          aria-label={gt`Recent samples in order`}
          className="w-full text-aimax"
        >
          <polyline fill="none" stroke="currentColor" strokeWidth="2" points={sparkline(history)} />
        </svg>
      )}
      {last && (
        <p className="text-xs text-muted-foreground">{new Date(last.time).toLocaleString()}</p>
      )}
    </div>
  );
}

function Card({
  scope,
  item,
  sequence,
  token,
  edit,
  disabled,
  insert,
}: {
  scope: string;
  item: Widget;
  sequence: number;
  token: string;
  edit: () => void;
  disabled: boolean;
  insert: (text: string) => void;
}) {
  const gt = useGT();
  const [history, setHistory] = useLocalStorage(
    `aimax.samples.${scope}.${item.id}`,
    empty,
    samples,
  );
  const [data, setData] = useState<Reading | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [html, setHtml] = useState<string | null>(null);
  const task = useRef<AbortController | null>(null);
  const last = useRef(sequence);
  const stat = item.kind === "stat";
  const news = item.kind === "news" || item.kind === "feed";
  const locked = item.kind === "stocks" && !token.trim();
  const refresh = async (manual?: string) => {
    if (locked) return;
    task.current?.abort();
    const job = new AbortController();
    task.current = job;
    setPending(true);
    setFailed(false);
    const next = await readWidget(item, token, job.signal, manual).catch(() => null);
    if (job.signal.aborted) return;
    if (next) {
      setData(next);
      const number = next.metric;
      if (number !== null)
        setHistory((all) => [...all, { time: next.time, value: number }].slice(-60));
      setHtml(null);
    } else setFailed(true);
    setPending(false);
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Refresh all is a user action. Mounting a widget must not spend API quota.
  useEffect(() => {
    if (last.current === sequence) return;
    last.current = sequence;
    void refresh();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Stop network work on removal, edit or dialog close.
  useEffect(() => () => task.current?.abort(), []);
  const Icon = news ? NewspaperIcon : stat ? LayersIcon : TrendingUpIcon;
  return (
    <section className="flex min-h-52 min-w-0 flex-col gap-3 rounded-2xl border bg-muted/25 p-4">
      <header className="flex items-center gap-2 border-b pb-2">
        <Icon className="size-5 shrink-0 text-aimax" />
        <h3 className="me-auto truncate font-semibold">{item.title}</h3>
        <Button
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Add widget data to draft`}
          disabled={!data || disabled}
          onClick={() => {
            if (data) insert(widgetQuote(item.title, data));
          }}
        >
          <MessageSquarePlusIcon />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Refresh widget`}
          disabled={pending || locked}
          onClick={() => void refresh()}
        >
          <RefreshCwIcon />
        </Button>
        <Button size="icon-xs" variant="ghost-muted" aria-label={gt`Edit widget`} onClick={edit}>
          <PencilIcon />
        </Button>
      </header>
      {stat && <Metric data={data ?? undefined} history={history} />}
      {!data && !history.length && !pending && !failed && (
        <div className="my-auto space-y-2">
          <p className="break-words text-sm">{item.source}</p>
          {locked ? (
            <p className="text-xs text-muted-foreground">{gt`Enter an Alpha Vantage key to refresh.`}</p>
          ) : (
            <Button size="sm" variant="outline" onClick={() => void refresh()}>
              {news ? gt`Load headlines` : stat ? gt`Calculate statistic` : gt`Load prices`}
            </Button>
          )}
        </div>
      )}
      {data && !stat && (
        <div className="max-h-60 divide-y overflow-y-auto">
          {data.rows.map((row) => (
            <div
              key={JSON.stringify([row.link, row.label, row.detail])}
              className="flex items-center justify-between gap-3 py-2"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium break-words select-text">{row.label}</p>
                <p className="text-xs text-muted-foreground">{row.detail}</p>
              </div>
              {row.link && (
                <a
                  href={row.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={row.label}
                  className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <ArrowRightIcon className="size-4" />
                </a>
              )}
              {row.value && (
                <span className="text-sm whitespace-nowrap tabular-nums">
                  {row.value.split(" · ")[0]}{" "}
                  <span className={row.value.includes("· -") ? "text-error" : "text-success"}>
                    {row.value.split(" · ")[1]}
                  </span>
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      {pending && <p role="status" className="text-xs">{gt`Refreshing…`}</p>}
      {failed && (
        <p role="alert" className="text-xs text-warning">
          {item.kind === "stocks"
            ? gt`Check the key, tickers and request quota. Previous readings may be stale.`
            : gt`No fresh result. Check the source, browser access and input. Previous readings may be stale.`}
        </p>
      )}
      {stat && (
        <div className="space-y-1">
          {html !== null && (
            <Textarea
              rows={3}
              maxLength={2000000}
              value={html}
              aria-label={gt`Saved page HTML`}
              onChange={(e) => setHtml(e.currentTarget.value)}
            />
          )}
          <div className="flex gap-1">
            <Button size="xs" variant="outline" onClick={() => setHtml(html === null ? "" : null)}>
              {html === null ? gt`Paste HTML` : gt`Cancel`}
            </Button>
            {html !== null && (
              <Button
                size="xs"
                disabled={!html.trim() || pending}
                onClick={() => void refresh(html)}
              >
                {gt`Calculate`}
              </Button>
            )}
          </div>
        </div>
      )}
      <footer className="mt-auto text-xs break-all text-muted-foreground">
        {data?.origin ??
          (item.kind === "news"
            ? gt`Hacker News · Algolia`
            : item.kind === "feed"
              ? gt`RSS / Atom`
              : stat
                ? `${item.source} · ${item.selector} · ${item.op}`
                : item.kind === "stocks"
                  ? gt`Alpha Vantage`
                  : gt`Coinbase · USD`)}
        {data && !stat && ` · ${new Date(data.time).toLocaleString()}`}
      </footer>
    </section>
  );
}

export default function Dashboard({
  scope,
  disabled,
  insert,
}: {
  scope: string;
  disabled: boolean;
  insert: (text: string) => void;
}) {
  const gt = useGT();
  const initial: readonly Widget[] = [
    {
      id: "hn",
      title: gt`AI research`,
      kind: "news",
      source: "AI research",
      op: "count",
      selector: "",
    },
    {
      id: "spot",
      title: gt`Watchlist`,
      kind: "crypto",
      source: "BTC, ETH, SOL",
      op: "count",
      selector: "",
    },
  ];
  const [items, save] = useLocalStorage(`aimax.dashboard.v1.${scope}`, initial, widgets);
  const [edit, setEdit] = useState<Widget | null>(null);
  const [token, setToken] = useState("");
  const [sequence, setSequence] = useState(0);
  const add = () =>
    setEdit({ id: randomUUID(), title: "", kind: "news", source: "", selector: "", op: "count" });
  const old = items.find((item) => item.id === edit?.id);
  const move = (by: number) => {
    const next = [...items];
    const index = next.findIndex((item) => item.id === edit?.id);
    if (index < 0) return;
    const [entry] = next.splice(index, 1);
    next.splice(Math.max(0, index + by), 0, entry!);
    save(next);
    setEdit(null);
  };
  return (
    <>
      {edit && (
        <Editor
          item={edit}
          cancel={() => setEdit(null)}
          move={move}
          remove={
            old
              ? () => {
                  removeLocalStorageItem(`aimax.samples.${scope}.${old.id}`);
                  save(items.filter((item) => item.id !== old.id));
                  setEdit(null);
                }
              : undefined
          }
          save={(value) => {
            const changed =
              old &&
              (old.kind !== value.kind ||
                old.source !== value.source ||
                old.op !== value.op ||
                old.selector !== value.selector);
            if (old && changed) removeLocalStorageItem(`aimax.samples.${scope}.${old.id}`);
            const next = changed ? { ...value, id: randomUUID() } : value;
            save(old ? items.map((item) => (item.id === old.id ? next : item)) : [...items, value]);
            setEdit(null);
          }}
        />
      )}
      <div hidden={!!edit} className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="me-auto text-2xl font-semibold tracking-tight">{gt`My dashboard`}</h2>
          <Button variant="outline" onClick={() => setSequence((n) => n + 1)}>
            <RefreshCwIcon />
            {gt`Refresh`}
          </Button>
          <Button onClick={add}>
            <PlusIcon />
            {gt`Add widget`}
          </Button>
        </div>
        {items.some((item) => item.kind === "stocks") && (
          <label className="block space-y-1 text-xs text-muted-foreground">
            <span>{gt`Alpha Vantage key · Only held while this dashboard is open. Each symbol uses one request. Quotes may be end-of-day.`}</span>
            <Input
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.currentTarget.value.trim())}
            />
          </label>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((item) => (
            <Card
              key={item.id}
              item={item}
              scope={scope}
              sequence={sequence}
              token={token}
              disabled={disabled}
              insert={insert}
              edit={() => setEdit(item)}
            />
          ))}
          <button
            type="button"
            onClick={add}
            className="flex min-h-44 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed text-muted-foreground hover:bg-muted/40 hover:text-foreground"
          >
            <PlusIcon className="size-6" />
            {gt`Add widget`}
          </button>
        </div>
      </div>
    </>
  );
}
