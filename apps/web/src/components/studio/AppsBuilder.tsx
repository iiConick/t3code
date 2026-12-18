import { useState } from "react";
import { useGT } from "gt-react";
import { FileUpIcon, PanelsTopLeftIcon, PlusIcon, XIcon } from "lucide-react";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { Modal } from "../dashboard/parts";
import { AppViews } from "./AppsView";
import { LabSelect, labField, labPanel, labHint } from "./LabsShared";
import {
  appLimit,
  appendRows,
  parseApp,
  validApp,
  type AppSource,
  type AppView,
  type MiniApp,
} from "./apps.logic";

export type Draft = { text: string; name?: string; source?: string; target?: MiniApp };

export function AppsBuilder({
  draft,
  save,
  cancel,
  suggested,
}: {
  draft: Draft;
  save: (app: MiniApp) => void;
  cancel: (() => void) | null;
  suggested: string;
}) {
  const gt = useGT();
  const view = useOwnerWindow();
  const [text, setText] = useState(draft.text);
  const [title, rename] = useState<string | null>(draft.name ?? null);
  const [mode, pick] = useState<AppView | null>(null);
  const [source, setSource] = useState<AppSource>("auto");
  const [failure, fail] = useState("");
  const [loading, load] = useState(false);
  const formats: { id: AppSource; label: string }[] = [
    { id: "auto", label: gt`Detect format` },
    { id: "lines", label: gt`One item per line` },
    { id: "csv", label: gt`CSV or TSV` },
    { id: "json", label: gt`JSON` },
  ];
  const demo =
    gt`Experiment,F1,Seconds` +
    "\n" +
    gt`Baseline,0.71,14` +
    "\n" +
    gt`Fine-tuned,0.86,23` +
    "\n" +
    gt`Distilled,0.82,8`;
  const target = draft.target;
  const result = parseApp(
    text,
    target?.columns.length === 1 ? (target.columns[0] ?? gt`Item`) : gt`Item`,
    source,
  );
  const app = result.ok ? result.app : null;
  const name = title ?? (app?.title || suggested);
  const selected = mode ?? app?.view ?? "table";
  const next = app
    ? target
      ? appendRows(target, app)
      : { ...app, view: selected, title: name.trim() }
    : null;
  const issues = {
    size: gt`Use up to 500 rows and 120,000 characters.`,
    invalid: gt`Use up to 20 unique column names and 500 rows of equal width. Each cell can hold 5,000 characters. Try “One item per line” for prose.`,
    json: gt`Check your JSON or choose “One item per line” for text.`,
    blank: "",
  };
  const warning = !result.ok
    ? issues[result.issue]
    : !next || !validApp(next)
      ? target
        ? gt`Columns must match the saved app. The combined data must fit the row and size limits.`
        : gt`Shorten the contents to fit the app’s size limit.`
      : "";
  const rowCount = app?.rows.length ?? 0;
  const columnCount = app?.columns.length ?? 0;
  async function read(file: File) {
    fail("");
    if (file.size > appLimit.chars * 4) {
      fail(issues.size);
      return;
    }
    load(true);
    try {
      const body = await file.text();
      if (body.length > appLimit.chars) {
        fail(issues.size);
        return;
      }
      setText(body);
      setSource(
        /\.json$/i.test(file.name) ? "json" : /\.[ct]sv$/i.test(file.name) ? "csv" : "auto",
      );
      pick(null);
    } catch {
      fail(gt`Couldn’t read the selected file.`);
    } finally {
      load(false);
    }
  }
  function chooseFile() {
    const input = view.document.createElement("input");
    input.type = "file";
    input.accept = ".csv,.tsv,.md,.txt,.json";
    input.onchange = () => {
      const file = input.files?.item(0);
      if (file) void read(file);
    };
    input.click();
  }
  return (
    <div className={labPanel}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-info/10 text-info-foreground">
          <PanelsTopLeftIcon className="size-5" />
        </span>
        <div className="min-w-44 flex-1 space-y-0.5">
          <h3 className="text-base font-semibold">
            {target ? gt`Append rows` : gt`Make interactive`}
          </h3>
          <p className={labHint}>
            {target
              ? gt`Use the same column names. Your current rows and checks will stay in place.`
              : gt`Start with a table, list, JSON or notes. The data stays on this device unless you share it.`}
          </p>
        </div>
        {cancel ? (
          <Button size="sm" variant="ghost-muted" onClick={cancel}>{gt`Cancel`}</Button>
        ) : null}
      </div>
      {target ? (
        <p className="break-words text-xs font-medium">
          {target.title} · {target.columns.join(" · ")}
        </p>
      ) : (
        <label className={labField}>
          {gt`App name`}
          <Input
            value={name}
            maxLength={appLimit.column}
            onChange={(e) => rename(e.target.value)}
          />
        </label>
      )}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="max-w-full">
            <LabSelect
              value={source}
              label={gt`Source format`}
              placeholder={gt`Detect format`}
              items={formats}
              choose={(id) => setSource(formats.find((f) => f.id === id)?.id ?? "auto")}
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {!target && !text ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSource("auto");
                  setText(demo);
                  pick("chart");
                }}
                disabled={loading}
              >{gt`Try a sample`}</Button>
            ) : null}
            <Button size="sm" variant="outline" onClick={chooseFile} disabled={loading}>
              <FileUpIcon />
              {gt`Import file`}
            </Button>
          </div>
        </div>
        <Textarea
          rows={5}
          value={text}
          disabled={loading}
          onChange={(e) => {
            if (e.target.value.length > appLimit.chars) {
              fail(issues.size);
              return;
            }
            setText(e.target.value);
            fail("");
          }}
          aria-label={gt`Source data`}
          placeholder={gt`Paste data here or highlight a chat response and choose Make interactive.`}
        />
        {warning || failure ? (
          <p role="alert" className="text-xs text-destructive-foreground">
            {failure || warning}
          </p>
        ) : null}
      </div>
      {app ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span role="status">{gt`Preview · ${rowCount} rows · ${columnCount} columns`}</span>
            {rowCount > 4 ? <span>{gt`First four rows`}</span> : null}
          </div>
          <div className="max-h-56 overflow-auto rounded-lg border">
            <table className="w-full divide-y text-left text-xs">
              <thead className="bg-muted/50">
                <tr>
                  {app.columns.map((column) => (
                    <th key={column} className="min-w-24 px-3 py-2 font-medium">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {Array.from(app.rows.slice(0, 4).entries()).map(([i, r]) => (
                  <tr key={i}>
                    {r.map((value, j) => (
                      <td key={app.columns[j]} className="max-w-60 truncate px-3 py-2">
                        {value}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!target ? <AppViews view={selected} choose={pick} /> : null}
        <Button
          size="sm"
          disabled={loading || !next || !!failure || !!warning || !next.title}
          onClick={() => {
            if (next) save(next);
          }}
        >
          <PlusIcon />
          {target ? gt`Append rows` : gt`Create app`}
        </Button>
      </div>
    </div>
  );
}

export function ConfigureApp({
  app,
  save,
  close,
}: {
  app: MiniApp;
  save: (next: MiniApp) => boolean;
  close: () => void;
}) {
  const gt = useGT();
  const [title, rename] = useState(app.title);
  const [columns, edit] = useState(app.columns);
  const next = {
    ...app,
    title: title.trim(),
    columns: columns.map((s) => s.trim()),
    rows: app.rows.map((r) => [...r, ...columns.slice(r.length).map(() => "")]),
  };
  return (
    <Modal
      title={gt`Customize app`}
      description={gt`Rename this app, change field names or add blank columns.`}
      close={close}
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={close}>{gt`Cancel`}</Button>
          <Button
            size="sm"
            disabled={!next.title || !validApp(next)}
            onClick={() => {
              if (save(next)) close();
            }}
          >{gt`Save changes`}</Button>
        </>
      }
    >
      <label className={labField}>
        {gt`App name`}
        <Input value={title} maxLength={appLimit.column} onChange={(e) => rename(e.target.value)} />
      </label>
      <div className="space-y-2">
        {columns.map((name, i) => {
          const number = i + 1;
          return (
            <div key={app.columns[i] ?? number} className="flex items-center gap-2">
              <label className="flex min-w-0 flex-1 items-center gap-2">
                <span className="w-6 shrink-0 text-right text-xs text-muted-foreground">
                  {number}
                </span>
                <Input
                  value={name}
                  size="sm"
                  aria-label={gt`Column ${number}`}
                  maxLength={appLimit.column}
                  onChange={(e) => edit(columns.with(i, e.target.value))}
                />
              </label>
              {i >= app.columns.length ? (
                <Button
                  size="icon-sm"
                  variant="ghost-muted"
                  aria-label={gt`Remove column ${number}`}
                  onClick={() => edit(columns.filter((_, j) => j !== i))}
                >
                  <XIcon />
                </Button>
              ) : null}
            </div>
          );
        })}
        <Button
          size="sm"
          variant="outline"
          disabled={columns.length >= appLimit.columns}
          onClick={() => edit([...columns, ""])}
        >
          <PlusIcon />
          {gt`Add column`}
        </Button>
        {!validApp(next) ? (
          <p
            role="alert"
            className={labHint}
          >{gt`Check for missing or duplicate names and the app size limit.`}</p>
        ) : null}
      </div>
    </Modal>
  );
}
