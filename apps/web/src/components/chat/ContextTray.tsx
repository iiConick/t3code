import { useRef, useState } from "react";
import { randomUUID } from "~/lib/utils";
import { useGT } from "gt-react";
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowUpIcon,
  ArrowUpRightIcon,
  BookmarkIcon,
  CheckIcon,
  FilePlus2Icon,
  FileTextIcon,
  LayersIcon,
  MessagesSquareIcon,
  PencilIcon,
  PlusIcon,
  QuoteIcon,
  Trash2Icon,
  UploadIcon,
  XIcon,
} from "lucide-react";
import { BRAIN_TRAY_LIMIT, type BrainTray } from "@t3tools/contracts";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import type { BrainView } from "./BrainDialog";
import { estimatedTokens, moveItem, resolveTray, type BrainClip } from "./projectBrain.logic";

const hint = "text-xs font-normal leading-relaxed text-muted-foreground";
type Draft = { index: number | null; clip: BrainClip };
export function ContextTray({ view }: { view: BrainView }) {
  const gt = useGT();
  const { library, write, busy } = view;
  const { tray } = library;
  const { items, collections } = tray;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ message: string; action: () => Promise<void> } | null>(
    null,
  );
  const [showSaved, setShowSaved] = useState(false);
  const upload = useRef<HTMLInputElement>(null);
  const resolved = resolveTray(tray, library.notes);
  async function save(next: BrainTray) {
    if (next.items.length > 32 || next.collections.length > 24) {
      view.error(gt`Keep up to 32 tray items and 24 collections.`);
      return false;
    }
    if (await view.send({ action: "tray", tray: next })) {
      view.dirty(false);
      setConfirm(null);
      return true;
    }
    return false;
  }
  const setItems = (next: BrainTray["items"]) => save({ ...tray, items: next });
  function create(label = "", text = "") {
    setDraft({
      index: null,
      clip: { kind: "clip", id: randomUUID(), source: null, label, text, enabled: true },
    });
    view.dirty(Boolean(label || text));
  }
  async function readFile(file: File) {
    try {
      if (file.size > BRAIN_TRAY_LIMIT * 4) throw new Error();
      const content = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      if (
        !content.trim() ||
        content.includes("\0") ||
        content.length > BRAIN_TRAY_LIMIT ||
        content.startsWith("%PDF-")
      )
        throw new Error();
      view.error("");
      create(file.name.slice(0, 140), content);
    } catch {
      view.error(gt`Choose a UTF-8 text file up to 48,000 characters or paste a shorter excerpt.`);
    }
  }
  if (draft) {
    const { clip, index } = draft;
    const valid =
      !busy && clip.label.trim() && clip.text.trim() && clip.text.length <= BRAIN_TRAY_LIMIT;
    const change = (value: BrainClip) => {
      setDraft({ index, clip: value });
      view.dirty(true);
    };
    return (
      <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-sm"
            aria-label={gt`Back`}
            disabled={busy}
            onClick={() => view.leave(() => setDraft(null))}
          >
            <ArrowLeftIcon />
          </Button>
          {index === null ? gt`New clip` : gt`Edit clip`}
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          {gt`Clip name`}
          <Input
            aria-label={gt`Clip name`}
            value={clip.label}
            maxLength={140}
            placeholder={gt`Example, API error log`}
            disabled={busy}
            onChange={(e) => change({ ...clip, label: e.target.value })}
          />
        </label>
        <label className="flex flex-1 flex-col gap-1.5 text-sm font-medium">
          <span className="flex justify-between">
            {gt`Text`}
            <span className={hint}>
              ~{estimatedTokens(clip.text)} {gt`tokens`}
            </span>
          </span>
          <Textarea
            className="flex-1 [&_textarea]:max-h-none"
            aria-label={gt`Text`}
            rows={7}
            value={clip.text}
            maxLength={BRAIN_TRAY_LIMIT}
            disabled={busy}
            placeholder={gt`Paste code, a PDF excerpt, a prompt or terminal output.`}
            onChange={(e) => change({ ...clip, text: e.target.value })}
          />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <span className={hint}>{gt`Clips and collections stay on this T3 server.`}</span>
          <Button
            type="button"
            size="sm"
            data-brain-primary
            disabled={!valid}
            onClick={async () => {
              if (!valid) return;
              const next = { ...clip, label: clip.label.trim() };
              if (await setItems(index === null ? [...items, next] : items.with(index, next)))
                setDraft(null);
            }}
          >
            <CheckIcon />
            {index === null ? gt`Add to context` : gt`Save clip`}
          </Button>
        </div>
      </div>
    );
  }
  const exists = collections.findIndex((c) => c.name.toLowerCase() === name?.trim().toLowerCase());
  const saveCollection = async () => {
    const value = { name: name?.trim() ?? "", items };
    if (!value.name) return;
    if (
      await save({
        ...tray,
        collections: exists < 0 ? [...collections, value] : collections.with(exists, value),
      })
    ) {
      setName(null);
      setShowSaved(true);
    }
  };
  const add = (title: string) => (
    <div className="flex items-center gap-1.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        title={gt`Import text file`}
        aria-label={gt`Import text file`}
        disabled={busy}
        onClick={() => upload.current?.click()}
      >
        <UploadIcon />
      </Button>
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => create()}>
        <PlusIcon />
        {title}
      </Button>
    </div>
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <input
        type="file"
        hidden
        ref={upload}
        aria-label={gt`Import text file`}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void readFile(file);
        }}
      />
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:overflow-hidden">
        <section className="flex min-w-0 flex-col gap-3 p-4 sm:min-h-0 sm:overflow-y-auto sm:border-r sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h3 className="text-sm font-medium">
              {gt`In the tray`} · {items.length}
            </h3>
            {write ? add(gt`New clip`) : null}
          </div>
          {confirm ? (
            <div role="alert" className="space-y-2 rounded-lg border bg-muted/30 p-3 text-sm">
              <p>{confirm.message}</p>
              <div className="flex gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setConfirm(null)}
                >{gt`Cancel`}</Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => void confirm.action()}
                >{gt`Continue`}</Button>
              </div>
            </div>
          ) : null}
          <fieldset
            disabled={busy || Boolean(confirm)}
            className="flex min-w-0 flex-1 flex-col gap-3"
          >
            {!items.length ? (
              <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-6 text-center">
                <LayersIcon className="size-6 text-muted-foreground" />
                <p className="text-sm leading-relaxed text-muted-foreground">{gt`Highlight a prompt or reply, add a note, or import a text file.`}</p>
                <Button type="button" size="sm" variant="outline" onClick={() => view.go("notes")}>
                  <FilePlus2Icon />
                  {gt`Browse notes`}
                </Button>
              </div>
            ) : null}
            {resolved.entries.map(({ label, body, item }, index) => (
              <div
                key={item.kind === "note" ? "note:" + item.path : "clip:" + item.id}
                className="space-y-1 rounded-lg border px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <input
                    type="checkbox"
                    aria-label={label}
                    className="accent-primary"
                    checked={item.enabled}
                    disabled={!write || name !== null}
                    onChange={() =>
                      void setItems(items.with(index, { ...item, enabled: !item.enabled }))
                    }
                  />
                  {item.kind === "note" ? (
                    <FileTextIcon className="size-3.5 shrink-0 text-primary" />
                  ) : (
                    <QuoteIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  )}
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{label}</span>
                  {write ? (
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost-muted"
                      disabled={name !== null}
                      title={gt`Remove`}
                      aria-label={gt`Remove`}
                      onClick={() => void setItems(items.toSpliced(index, 1))}
                    >
                      <XIcon />
                    </Button>
                  ) : null}
                </div>
                <p className="line-clamp-2 text-xs leading-relaxed wrap-anywhere text-muted-foreground">
                  {body?.slice(0, 240) ?? gt`Note unavailable`}
                </p>
                <div className="flex items-center gap-1">
                  <span className="flex-1 text-xs text-muted-foreground">
                    ~{estimatedTokens(body ?? "")} {gt`tokens`}
                  </span>
                  {item.kind === "clip" && item.source && name === null ? (
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost-muted"
                      aria-label={gt`Source chat`}
                      title={gt`Source chat`}
                      onClick={() => view.openSource(item)}
                    >
                      <MessagesSquareIcon />
                    </Button>
                  ) : null}
                  {write && name === null ? (
                    <>
                      {item.kind === "clip" ? (
                        <>
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="ghost-muted"
                            title={gt`Edit clip`}
                            aria-label={gt`Edit clip`}
                            onClick={() => setDraft({ index, clip: item })}
                          >
                            <PencilIcon />
                          </Button>
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="ghost-muted"
                            title={gt`Save as note`}
                            aria-label={gt`Save as note`}
                            onClick={() => view.go("notes", item)}
                          >
                            <FilePlus2Icon />
                          </Button>
                        </>
                      ) : null}
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost-muted"
                        disabled={!index}
                        title={gt`Move up`}
                        aria-label={gt`Move up`}
                        onClick={() => void setItems(moveItem(items, index, -1))}
                      >
                        <ArrowUpIcon />
                      </Button>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost-muted"
                        disabled={index === items.length - 1}
                        title={gt`Move down`}
                        aria-label={gt`Move down`}
                        onClick={() => void setItems(moveItem(items, index, 1))}
                      >
                        <ArrowDownIcon />
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            ))}
            {write && items.length ? (
              name === null ? (
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <Button type="button" size="xs" variant="outline" onClick={() => setName("")}>
                    <BookmarkIcon />
                    {gt`Save collection`}
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost-muted"
                    onClick={() =>
                      setConfirm({
                        message: gt`Clear the tray? Saved collections will stay.`,
                        action: async () => {
                          await setItems([]);
                        },
                      })
                    }
                  >{gt`Clear tray`}</Button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-1">
                  <Input
                    className="min-w-24 flex-1"
                    aria-label={gt`Collection name`}
                    placeholder={gt`Collection name`}
                    maxLength={80}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      view.dirty(Boolean(e.target.value));
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={!name.trim()}
                    onClick={() => {
                      if (exists < 0) void saveCollection();
                      else
                        setConfirm({
                          message: gt`Replace this saved collection?`,
                          action: saveCollection,
                        });
                    }}
                  >{gt`Save`}</Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost-muted"
                    aria-label={gt`Cancel`}
                    onClick={() => {
                      setName(null);
                      view.dirty(false);
                    }}
                  >
                    <XIcon />
                  </Button>
                </div>
              )
            ) : null}
            {collections.length && name === null ? (
              <div className="space-y-1 border-t pt-3">
                <Button
                  type="button"
                  variant="ghost-muted"
                  size="sm"
                  onClick={() => setShowSaved(!showSaved)}
                  aria-expanded={showSaved || !items.length}
                >
                  <BookmarkIcon />
                  {gt`Collections`} · {collections.length}
                </Button>
                {showSaved || !items.length
                  ? collections.map((set, index) => (
                      <div key={set.name} className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={!write}
                          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1 text-left text-sm hover:bg-muted/60"
                          onClick={() => {
                            if (items.length)
                              setConfirm({
                                message: gt`Replace the tray with this collection?`,
                                action: async () => {
                                  await setItems(set.items);
                                },
                              });
                            else void setItems(set.items);
                          }}
                        >
                          <span className="flex-1 truncate">{set.name}</span>
                          <span className={hint}>{set.items.length}</span>
                        </button>
                        {write ? (
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost-muted"
                            aria-label={gt`Delete collection`}
                            title={gt`Delete collection`}
                            onClick={() =>
                              setConfirm({
                                message: gt`Delete this collection?`,
                                action: async () => {
                                  await save({
                                    ...tray,
                                    collections: collections.toSpliced(index, 1),
                                  });
                                },
                              })
                            }
                          >
                            <Trash2Icon />
                          </Button>
                        ) : null}
                      </div>
                    ))
                  : null}
              </div>
            ) : null}
          </fieldset>
        </section>
        <section className="flex min-w-0 flex-col gap-3 border-t p-4 sm:min-h-0 sm:border-none sm:p-5">
          <h3 className="flex h-7 items-center gap-2 text-sm font-medium">
            {gt`Context preview`}
            <span className={hint}>
              ~{resolved.tokens} {gt`tokens`}
            </span>
          </h3>
          {resolved.text ? (
            <pre className="min-h-32 flex-1 overflow-auto rounded-lg border bg-muted/25 p-3 text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere">
              {resolved.text}
            </pre>
          ) : (
            <div className="flex min-h-24 flex-1 items-center justify-center rounded-lg bg-muted/30 px-6 py-4 text-center text-sm text-muted-foreground">
              {gt`Enabled items appear here in the order you choose.`}
            </div>
          )}
          <p
            className={hint}
          >{gt`Notes use the latest loaded text. Clips keep the original selection.`}</p>
        </section>
      </div>
      <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t px-4 py-3 sm:px-5">
        <span className={"min-w-28 flex-1 " + hint}>
          {resolved.missing
            ? gt`Remove or disable missing notes.`
            : resolved.overBudget
              ? gt`Reduce the preview to 48,000 characters.`
              : gt`Inserts editable text. Nothing is sent yet.`}
        </span>
        <Button
          type="button"
          size="sm"
          data-brain-primary
          disabled={
            busy ||
            !resolved.text ||
            resolved.overBudget ||
            resolved.missing ||
            Boolean(confirm) ||
            name !== null
          }
          onClick={() => view.insert(resolved.text)}
        >
          <ArrowUpRightIcon />
          {gt`Insert into chat`}
        </Button>
      </footer>
    </div>
  );
}
