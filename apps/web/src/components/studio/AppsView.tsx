import { useState } from "react";
import { useGT } from "gt-react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowUpDownIcon,
  ChartNoAxesColumnIcon,
  ListChecksIcon,
  PencilIcon,
  PlusIcon,
  Table2Icon,
} from "lucide-react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { Checkbox } from "../ui/checkbox";
import { Modal } from "../dashboard/parts";
import { LabSelect, labField, labHint } from "./LabsShared";
import {
  appBars,
  appLimit,
  appValue,
  numericColumns,
  validApp,
  type MiniApp,
  type AppView,
} from "./apps.logic";

export function AppViews({ view, choose }: { view: AppView; choose: (view: AppView) => void }) {
  const gt = useGT();
  const items = [
    { id: "table", name: gt`Table`, Icon: Table2Icon },
    { id: "tracker", name: gt`Tracker`, Icon: ListChecksIcon },
    { id: "chart", name: gt`Chart`, Icon: ChartNoAxesColumnIcon },
  ] as const;
  return (
    <div
      role="group"
      aria-label={gt`App view`}
      className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-muted/40 p-1"
    >
      {items.map(({ id, name, Icon }) => (
        <Button
          key={id}
          size="sm"
          aria-pressed={view === id}
          variant={view === id ? "outline" : "ghost-muted"}
          onClick={() => choose(id)}
        >
          <Icon />
          {name}
        </Button>
      ))}
    </div>
  );
}

type AppProps = { app: MiniApp; save: (next: MiniApp) => boolean };
function AppChart({ app, save, matching }: AppProps & { matching: number[] }) {
  const gt = useGT();
  const columns = app.columns.map((label, i) => ({ id: String(i), label }));
  const metrics = numericColumns(app.rows, app.columns);
  const counts = gt`Count by label`;
  const metric = metrics.includes(app.metric) ? app.metric : -1;
  const points = appBars({ ...app, metric }, matching);
  const low = Math.min(0, ...points.map((p) => p.value));
  const high = Math.max(0, ...points.map((p) => p.value));
  const scale = Math.max(Math.abs(low), high) || 1;
  const span = high / scale - low / scale || 1;
  const baseline = ((-low / scale) * 100) / span;
  return (
    <div className="space-y-4">
      <div className="grid gap-2 @sm:grid-cols-2">
        <div className={labField}>
          {gt`Labels`}
          <LabSelect
            label={gt`Labels`}
            value={String(app.label)}
            items={columns}
            choose={(id) => save({ ...app, label: Number(id) })}
            placeholder={gt`Column`}
          />
        </div>
        <div className={labField}>
          {gt`Measure`}
          <LabSelect
            label={gt`Measure`}
            value={String(metric)}
            items={[{ id: "-1", label: counts }, ...columns.filter((_, i) => metrics.includes(i))]}
            choose={(id) => save({ ...app, metric: Number(id) })}
            placeholder={counts}
          />
        </div>
      </div>
      {metric === -1 && app.metric !== -1 ? (
        <p
          className={labHint}
        >{gt`The original measure has mixed or empty values. Showing counts.`}</p>
      ) : null}
      {metric !== -1 && matching.length > points.length ? (
        <p className={labHint}>{gt`Rows without measurements are omitted.`}</p>
      ) : null}
      <ul className="max-h-[55dvh] space-y-2 overflow-y-auto rounded-lg border bg-background/50 p-3">
        {points.map((point, i) => {
          const width = (Math.abs(point.value / scale) * 100) / span;
          return (
            <li
              key={metric === -1 ? point.label : matching[i]}
              className="grid grid-cols-[minmax(64px,24%)_1fr_minmax(40px,auto)] items-center gap-3 text-xs"
            >
              <span className="wrap-anywhere" dir="auto">
                {point.label || gt`(blank)`}
              </span>
              <div className="relative h-5 rounded bg-muted/35" aria-hidden>
                <div
                  className="absolute inset-y-0 w-px bg-border"
                  style={{ left: baseline + "%" }}
                />
                <div
                  className={
                    point.value < 0
                      ? "absolute inset-y-0.5 rounded-sm bg-warning/85"
                      : "absolute inset-y-0.5 rounded-sm bg-info/85"
                  }
                  style={{
                    left: (point.value < 0 ? baseline - width : baseline) + "%",
                    width: width + "%",
                  }}
                />
              </div>
              <span className="max-w-24 wrap-anywhere text-right font-medium tabular-nums">
                {point.text}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function AppRow({ app, index, save, close }: AppProps & { index: number; close: () => void }) {
  const gt = useGT();
  const adding = index < 0;
  const [row, setRow] = useState(() => app.rows[index] ?? app.columns.map(() => ""));
  const [confirm, confirmDelete] = useState(false);
  const updated = {
    ...app,
    rows: adding ? [...app.rows, row] : app.rows.with(index, row),
    done: adding ? [...app.done, false] : app.done,
  };
  const overflow = !validApp(updated);
  return (
    <Modal
      title={adding ? gt`Add row` : gt`Edit row`}
      description={app.title}
      close={close}
      footer={
        <>
          {!adding ? (
            <div className="mr-auto">
              <Button
                variant="ghost-destructive"
                size="sm"
                onClick={() => {
                  if (!confirm) {
                    confirmDelete(true);
                    return;
                  }
                  if (
                    save({
                      ...app,
                      rows: app.rows.filter((_, i) => i !== index),
                      done: app.done.filter((_, i) => i !== index),
                    })
                  )
                    close();
                }}
              >
                {confirm ? gt`Confirm deletion` : gt`Remove row`}
              </Button>
            </div>
          ) : null}
          <Button size="sm" variant="ghost" onClick={close}>{gt`Cancel`}</Button>
          <Button
            size="sm"
            disabled={overflow || !row.some((s) => s.trim())}
            onClick={() => {
              if (save(updated)) close();
            }}
          >{gt`Save row`}</Button>
        </>
      }
    >
      {app.columns.map((c, i) => (
        <label key={c} className={labField}>
          <span className="break-words">{c}</span>
          <Textarea
            size="sm"
            rows={1}
            maxLength={appLimit.cell}
            value={row[i] ?? ""}
            onChange={(e) => {
              confirmDelete(false);
              setRow(row.with(i, e.target.value));
            }}
          />
        </label>
      ))}
      {overflow ? (
        <p
          role="alert"
          className="text-destructive-foreground"
        >{gt`This exceeds the app’s size limit. Shorten a field or remove a row.`}</p>
      ) : null}
    </Modal>
  );
}

export function AppsView({ app, save }: { app: MiniApp; save: (next: MiniApp) => boolean }) {
  const gt = useGT();
  const [search, change] = useState("");
  const [editing, edit] = useState<number | null>(null);
  const [openOnly, showOpen] = useState(false);
  const [sort, order] = useState<{ col: number; dir: number } | null>(null);
  const [size, show] = useState(40);
  const tracker = app.view === "tracker";
  const query = search.trim().toLowerCase();
  const done = app.done.filter(Boolean).length;
  const indexes = app.rows.flatMap((r, i) =>
    (!tracker || !openOnly || !app.done[i]) &&
    (!query || r.some((s) => s.toLowerCase().includes(query)))
      ? [i]
      : [],
  );
  const col = sort?.col ?? -1;
  const numeric = col >= 0 && numericColumns(app.rows, app.columns).includes(col);
  const matching = !sort
    ? indexes
    : indexes.toSorted((a, b) => {
        const x = app.rows[a]?.[col] ?? "",
          y = app.rows[b]?.[col] ?? "";
        if (!x || !y) return Number(Boolean(y)) - Number(Boolean(x));
        const comparison = numeric
          ? (appValue(x) ?? 0) - (appValue(y) ?? 0)
          : x.localeCompare(y, undefined, { numeric: true });
        return sort.dir * comparison;
      });
  const summary = gt`${matching.length} of ${app.rows.length} rows`;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <AppViews view={app.view} choose={(view) => save({ ...app, view })} />
        <div className="min-w-36 flex-1">
          <Input
            type="search"
            size="sm"
            aria-label={gt`Search rows`}
            placeholder={gt`Search all columns`}
            value={search}
            onChange={(e) => {
              change(e.target.value);
              show(40);
            }}
          />
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => edit(-1)}
          disabled={app.rows.length >= appLimit.rows}
        >
          <PlusIcon />
          {gt`Add row`}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span role="status" className="tabular-nums">
          {summary}
        </span>
        {tracker ? (
          <>
            <span>{gt`${done} complete`}</span>
            <div
              aria-hidden
              className="h-1.5 min-w-10 flex-1 overflow-hidden rounded-full bg-muted"
            >
              <div
                className="h-full rounded-full bg-success"
                style={{ width: (100 * done) / (app.rows.length || 1) + "%" }}
              />
            </div>
            <label className="inline-flex items-center gap-2">
              <Checkbox checked={openOnly} onCheckedChange={showOpen} />
              {gt`Open only`}
            </label>
          </>
        ) : null}
        {sort ? (
          <Button
            size="xs"
            variant="ghost-muted"
            onClick={() => order(null)}
          >{gt`Clear sorting`}</Button>
        ) : null}
      </div>
      {!matching.length ? (
        <div className="rounded-lg border border-dashed px-4 py-7 text-center text-sm text-muted-foreground">
          {app.rows.length ? gt`No matching rows.` : gt`Add a row to get started.`}
          {app.rows.length ? (
            <Button
              variant="link"
              size="sm"
              onClick={() => {
                showOpen(false);
                change("");
              }}
            >{gt`Clear filters`}</Button>
          ) : null}
        </div>
      ) : app.view === "chart" ? (
        <AppChart app={app} save={save} matching={matching} />
      ) : (
        <>
          <div className="max-h-[55dvh] overflow-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-muted text-xs">
                <tr>
                  <th scope="col" className="px-2">
                    <span className="sr-only">{gt`Edit row`}</span>
                  </th>
                  {tracker ? <th scope="col" className="p-2 font-medium">{gt`Done`}</th> : null}
                  {app.columns.map((c, i) => (
                    <th
                      key={c}
                      scope="col"
                      aria-sort={
                        sort?.col !== i ? "none" : sort.dir === 1 ? "ascending" : "descending"
                      }
                      className="px-1 py-1.5"
                    >
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() =>
                          order(
                            sort?.col !== i
                              ? { col: i, dir: 1 }
                              : sort.dir === 1
                                ? { col: i, dir: -1 }
                                : null,
                          )
                        }
                      >
                        <span className="max-w-60 truncate">{c}</span>
                        {sort?.col !== i ? (
                          <ArrowUpDownIcon />
                        ) : sort.dir === 1 ? (
                          <ArrowUpIcon />
                        ) : (
                          <ArrowDownIcon />
                        )}
                      </Button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {matching.slice(0, size).map((i) => {
                  const number = i + 1;
                  const checked = !!app.done[i];
                  return (
                    <tr key={i} className="hover:bg-muted/35">
                      <td className="w-9 px-1 py-1">
                        <Button
                          size="icon-sm"
                          variant="ghost-muted"
                          aria-label={gt`Edit row ${number}`}
                          onClick={() => edit(i)}
                        >
                          <PencilIcon />
                        </Button>
                      </td>
                      {tracker ? (
                        <td className="w-10 px-3 py-2">
                          <Checkbox
                            checked={checked}
                            aria-label={gt`Complete row ${number}`}
                            onCheckedChange={(v) => save({ ...app, done: app.done.with(i, v) })}
                          />
                        </td>
                      ) : null}
                      {app.rows[i]?.map((value, j) => (
                        <td
                          key={app.columns[j]}
                          className="min-w-28 max-w-96 px-3 py-2 tabular-nums"
                        >
                          <div
                            dir="auto"
                            className={
                              tracker && checked
                                ? "line-clamp-4 wrap-anywhere whitespace-pre-wrap text-muted-foreground line-through"
                                : "line-clamp-4 wrap-anywhere whitespace-pre-wrap"
                            }
                          >
                            {value}
                          </div>
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {matching.length > size ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => show(size + 40)}
            >{gt`Show more rows`}</Button>
          ) : null}
        </>
      )}
      {editing !== null ? (
        <AppRow
          app={app}
          save={(next) => {
            if (!save(next)) return false;
            if (editing < 0) {
              showOpen(false);
              change("");
              show(next.rows.length);
              order(null);
            }
            return true;
          }}
          index={editing}
          close={() => edit(null)}
        />
      ) : null}
    </div>
  );
}
