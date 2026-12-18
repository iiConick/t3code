import { useRef, useState } from "react";
import { useGT } from "gt-react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  FilePlus2Icon,
  HistoryIcon,
  LayersIcon,
  LoaderCircleIcon,
  SearchIcon,
} from "lucide-react";
import {
  type BrainHistoryMessage,
  type ProjectBrainInput,
  type ProjectBrainResult,
  type ThreadId,
} from "@t3tools/contracts";
import { randomUUID } from "~/lib/utils";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { type BrainClip, estimatedTokens, resolveTray } from "./projectBrain.logic";
import type { BrainView } from "./BrainDialog";

type History = Extract<ProjectBrainResult, { action: "history" }>;
type Filter = Pick<Extract<ProjectBrainInput, { action: "history" }>, "query" | "role">;
type Section = BrainHistoryMessage & { label: string };
const hint = "text-xs leading-relaxed text-muted-foreground";
const isSame = (a: BrainHistoryMessage, b: BrainHistoryMessage) =>
  a.index === b.index && a.part === b.part;
const format = (items: Section[]) =>
  items.map((item) => item.label + "\n" + item.text).join("\n\n");

function Match({ text, query }: { text: string; query: string }) {
  const i = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-sm bg-primary/15 text-foreground">
        {text.slice(i, i + query.length)}
      </mark>
      {text.slice(i + query.length)}
    </>
  );
}

export function BrainHistory({ view, threadId }: { view: BrainView; threadId: ThreadId }) {
  const gt = useGT();
  const { busy, write, library } = view;
  const [filter, setFilter] = useState<Filter>({ query: "", role: "all" });
  const [result, setResult] = useState<(History & Filter) | null>(null);
  const [selected, setSelected] = useState<Section[]>([]);
  const [pending, setPending] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const content = format(selected);
  const applied = result && result.query === filter.query.trim() && result.role === filter.role;

  async function search(page: number, criteria: Filter) {
    if (busy) return;
    setPending(true);
    try {
      const query = criteria.query.trim();
      const data = await view.send({
        action: "history",
        threadId,
        page,
        query,
        role: criteria.role,
      });
      if (data?.action === "history") {
        setResult({ ...data, query, role: criteria.role });
        setFilter({ query, role: criteria.role });
        list.current?.scrollTo(0, 0);
      }
    } finally {
      setPending(false);
    }
  }
  function setItems(items: Section[]) {
    view.error("");
    if (format(items).length > 46_000) {
      view.error(gt`Select a smaller set of messages. Save these first, then gather more.`);
      return;
    }
    setSelected(items);
    view.dirty(items.length > 0);
  }
  function toggle(item: Section) {
    setItems(
      selected.some((m) => isSame(m, item))
        ? selected.filter((m) => !isSame(m, item))
        : [...selected, item].sort((a, b) => a.index - b.index || a.part - b.part),
    );
  }
  async function capture(note: boolean) {
    if (!result || !write || busy || !selected.length) return;
    const clip: BrainClip = {
      kind: "clip",
      id: randomUUID(),
      source: threadId,
      text: content,
      label: result.title,
      enabled: true,
    };
    if (note) {
      view.go("notes", clip);
      view.dirty(true);
      return;
    }
    const tray = library.tray;
    if (
      tray.items.some(
        (item) => item.kind === "clip" && item.source === threadId && item.text === content,
      )
    ) {
      view.go("tray");
      return;
    }
    if (tray.items.length >= 32) {
      view.error(gt`Your tray is full. Draft a note or remove a tray item first.`);
      return;
    }
    const next = { ...tray, items: [...tray.items, clip] };
    if (resolveTray(next, library.notes).overBudget) {
      view.error(gt`This exceeds the tray limit. Draft a note or select fewer messages.`);
      return;
    }
    const saved = await view.send({ action: "tray", tray: next });
    if (saved?.action === "library") view.go("tray");
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <form
        className="space-y-2 border-b px-4 py-3 sm:px-5"
        onSubmit={(e) => {
          e.preventDefault();
          void search(0, filter);
        }}
      >
        <div className="flex items-center gap-2">
          <Input
            aria-label={gt`Search original chat`}
            placeholder={gt`Search original chat`}
            value={filter.query}
            maxLength={200}
            disabled={busy}
            onChange={(e) => setFilter({ ...filter, query: e.target.value })}
          />
          <Button type="submit" size="sm" disabled={busy} data-brain-primary>
            <SearchIcon />
            {filter.query.trim() ? gt`Search` : gt`Browse`}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {(["all", "user", "assistant"] as const).map((role) => (
            <Button
              type="button"
              key={role}
              size="xs"
              variant={filter.role === role ? "outline" : "ghost-muted"}
              disabled={busy}
              aria-pressed={filter.role === role}
              onClick={() => {
                const criteria = { ...filter, role };
                setFilter(criteria);
                if (result) void search(0, criteria);
              }}
            >
              {role === "all" ? gt`All` : role === "user" ? gt`Prompts` : gt`Replies`}
            </Button>
          ))}
          {result && applied ? (
            <span
              className={"ml-auto tabular-nums " + hint}
              aria-live="polite"
            >{gt`${{ count: result.matches }} of ${{ total: result.total }} messages`}</span>
          ) : null}
        </div>
        {result?.missingBase ? (
          <p
            role="alert"
            className={hint}
          >{gt`An earlier branch is unavailable. Showing this rollout only.`}</p>
        ) : null}
      </form>
      <div
        className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5"
        ref={list}
      >
        {pending ? (
          <div
            className="flex h-full items-center justify-center gap-2 py-4 text-sm text-muted-foreground"
            role="status"
          >
            <LoaderCircleIcon className="size-4 shrink-0 animate-spin" />
            {gt`Reading the source on the T3 host. Large chats can take a few minutes.`}
          </div>
        ) : !result ? (
          <div className="mx-auto flex min-h-full max-w-sm flex-col items-center justify-center gap-3 py-6 text-center">
            <HistoryIcon className="size-7 text-muted-foreground" />
            <h3 className="text-sm font-medium">{gt`Explore the original Codex conversation`}</h3>
            <p
              className={hint}
            >{gt`Browse beyond the 200-message import or search by phrase. Select messages across pages to draft a note or add context for the Librarian.`}</p>
            <p
              className={hint}
            >{gt`Reading is local to the T3 host. No model runs and the original stays unchanged.`}</p>
          </div>
        ) : !applied ? (
          <p className={"py-6 text-center " + hint}>{gt`Submit the search to update results.`}</p>
        ) : result.matches === 0 ? (
          <p
            role="status"
            className={"py-6 text-center " + hint}
          >{gt`No matches. Try a shorter phrase or change the role filter.`}</p>
        ) : (
          <div className="divide-y">
            {result.messages.map((item) => {
              const role = item.role === "user" ? gt`You` : gt`Assistant`;
              const part =
                item.parts > 1
                  ? " · " + gt`Part ${{ part: item.part }} of ${{ parts: item.parts }}`
                  : "";
              const label = role + " #" + item.index + part;
              const checked = selected.some((m) => isSame(m, item));
              return (
                <article key={item.index + "-" + item.part} className="flex gap-2 py-3">
                  {write ? (
                    <input
                      type="checkbox"
                      className="mt-1 size-4 shrink-0 accent-primary"
                      checked={checked}
                      disabled={busy}
                      aria-label={label}
                      onChange={() =>
                        toggle({ ...item, label: label + " · " + item.createdAt.slice(0, 10) })
                      }
                    />
                  ) : null}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-medium">{label}</span>
                      <time dateTime={item.createdAt} className={hint}>
                        {new Date(item.createdAt).toLocaleDateString()}
                      </time>
                      {checked ? <CheckIcon className="ml-auto size-3.5 text-primary" /> : null}
                    </div>
                    <p className="select-text text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">
                      <Match text={item.text} query={result.query} />
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
      {result && applied && result.pages > 1 ? (
        <form
          aria-label={gt`History pages`}
          className="flex flex-wrap items-center justify-center gap-2 border-t px-3 py-2"
          onSubmit={(e) => {
            e.preventDefault();
            const page = Number(new FormData(e.currentTarget).get("page"));
            if (Number.isInteger(page) && page > 0 && page <= result.pages)
              void search(page - 1, result);
          }}
        >
          <Button
            type="button"
            size="icon-xs"
            variant="ghost-muted"
            aria-label={gt`Previous page`}
            disabled={busy || result.page === 0}
            onClick={() => void search(result.page - 1, result)}
          >
            <ArrowLeftIcon />
          </Button>
          <Input
            aria-label={gt`Page`}
            key={result.page}
            name="page"
            type="number"
            min={1}
            max={result.pages}
            defaultValue={result.page + 1}
            className="w-20"
            disabled={busy}
          />
          <span className={hint}>/ {result.pages}</span>
          <Button type="submit" size="xs" variant="outline" disabled={busy}>{gt`Go`}</Button>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost-muted"
            aria-label={gt`Next page`}
            disabled={busy || result.page + 1 >= result.pages}
            onClick={() => void search(result.page + 1, result)}
          >
            <ArrowRightIcon />
          </Button>
        </form>
      ) : null}
      {selected.length ? (
        <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3 sm:px-5">
          <div className={"min-w-0 flex-1 tabular-nums " + hint}>
            {gt`${{ count: selected.length }} selected`} · ~{estimatedTokens(content)} {gt`tokens`}
          </div>
          <Button
            type="button"
            size="xs"
            variant="ghost-muted"
            disabled={busy}
            onClick={() => setItems([])}
          >{gt`Clear`}</Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || Boolean(library.unavailable)}
            onClick={() => void capture(true)}
          >
            <FilePlus2Icon />
            {gt`Draft note`}
          </Button>
          <Button type="button" size="sm" disabled={busy} onClick={() => void capture(false)}>
            <LayersIcon />
            {gt`Add to tray`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
