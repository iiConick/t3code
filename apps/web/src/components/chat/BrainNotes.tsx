import { useState, type ReactNode } from "react";
import { TextChanges } from "./TextChanges";
import { useGT } from "gt-react";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ArrowLeftIcon,
  BotIcon,
  CheckIcon,
  ChevronRightIcon,
  FilePlus2Icon,
  FileTextIcon,
  FolderIcon,
  LayersIcon,
  ListPlusIcon,
  NotebookPenIcon,
  PinIcon,
  PlusIcon,
  Share2Icon,
} from "lucide-react";
import { BRAIN_NOTE_LIMIT, type BrainNote, type BrainProposal } from "@t3tools/contracts";
import { formatThreadLink } from "@t3tools/shared/threadLinks";
import ChatMarkdown from "../ChatMarkdown";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import type { BrainView } from "./BrainDialog";
import { brainStatus, estimatedTokens, pinnedContext, type BrainClip } from "./projectBrain.logic";

const hint = "text-xs font-normal leading-relaxed text-muted-foreground";
const blank = (path = "", body = ""): BrainProposal => ({ path, body, revision: null, reason: "" });

export function BrainNoteEditor({
  view,
  initial,
  back,
  done,
  skip,
  children,
}: {
  view: BrainView;
  initial: BrainProposal;
  back: () => void;
  done: () => void;
  skip?: () => void;
  children?: ReactNode;
}) {
  const gt = useGT();
  const { library, busy, write } = view;
  const previous = initial.previousPath ?? initial.path;
  const pin = library.pins.find((p) => p.path === previous);
  const [name, setName] = useState(initial.path);
  const [body, setBody] = useState(initial.body);
  const [preview, setPreview] = useState(
    Boolean(initial.revision && !skip && !initial.body.includes("![")),
  );
  const [pinned, setPinned] = useState(Boolean(pin && pin.revision === initial.revision));
  const approved = library.sharedRevisions?.find((entry) => entry.path === previous);
  const [share, setShare] = useState(
    Boolean(!skip && approved && approved.revision === initial.revision),
  );
  const [compare, setCompare] = useState(false);
  const [changes, setChanges] = useState(false);
  const prior = library.notes.find((n) => n.path === previous);
  const changedPin = pin && pin.revision !== initial.revision;
  const path = name.trim().endsWith(".md") ? name.trim() : name.trim() + ".md";
  const moving = initial.revision !== null && previous !== path;
  const valid =
    write &&
    !busy &&
    !library.unavailable &&
    name.trim() &&
    body.trim() &&
    path.length <= 180 &&
    body.length <= BRAIN_NOTE_LIMIT &&
    !compare;
  async function save() {
    if (!valid) return;
    const result = await view.send({
      action: "save",
      path,
      body,
      pinned,
      ...(library.shareTargets?.length ? { share } : {}),
      ...(moving ? { previousPath: previous } : {}),
      revision: initial.revision,
    });
    if (result?.action === "library") {
      view.dirty(false);
      done();
    }
  }
  return (
    <div className="flex flex-1 flex-col gap-3 p-4 sm:px-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="icon-sm"
          variant="ghost-muted"
          aria-label={gt`Back`}
          disabled={busy}
          onClick={() => view.leave(back)}
        >
          <ArrowLeftIcon />
        </Button>
        <div className="min-w-0 flex-1 text-sm font-medium">
          {children ?? (initial.revision ? gt`Edit note` : gt`New note`)}
        </div>
        <Button
          type="button"
          variant="outline"
          size="xs"
          aria-pressed={preview}
          onClick={() => {
            setChanges(false);
            setPreview(!preview);
          }}
        >
          {preview ? gt`Edit` : gt`Preview`}
        </Button>
        {skip && prior ? (
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="xs"
              aria-pressed={changes}
              onClick={() => {
                setCompare(false);
                setPreview(false);
                setChanges(!changes);
              }}
            >
              {changes ? gt`Edit` : gt`Changes`}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => {
                setChanges(false);
                setCompare(!compare);
              }}
            >
              {compare ? gt`Show suggestion` : gt`Show original`}
            </Button>
          </div>
        ) : null}
      </div>
      {initial.reason ? (
        <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm leading-relaxed break-words">
          {initial.reason}
        </p>
      ) : null}
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {gt`Note path`}
        <Input
          aria-label={gt`Note path`}
          value={name}
          maxLength={180}
          disabled={busy || !write}
          readOnly={compare}
          placeholder={gt`Decisions/Launch.md`}
          onChange={(e) => {
            setName(e.target.value);
            view.dirty(true);
          }}
        />
        {moving ? (
          <span className={"break-all " + hint}>
            {gt`Move from`} {previous}
          </span>
        ) : initial.revision === null ? (
          <span
            className={hint}
          >{gt`Use / for folders. The .md extension is added automatically.`}</span>
        ) : null}
      </label>
      {changes && prior ? (
        <TextChanges before={prior.body} after={body} />
      ) : preview ? (
        <div
          className="min-h-36 flex-1 overflow-auto rounded-lg border bg-background p-4 text-sm"
          data-testid="brain-markdown"
        >
          <ChatMarkdown
            text={compare && prior ? prior.body : body}
            cwd={undefined}
            environmentId={view.project.environmentId}
            parseRawHtml={false}
            renderInsights={false}
            previewMarkdownFences={false}
            headingLevelOffset={2}
          />
        </div>
      ) : (
        <label className="flex flex-1 flex-col gap-1.5 text-sm">
          <span className="flex items-center justify-between">
            {gt`Markdown`}
            <span className={hint}>
              ~{estimatedTokens(compare && prior ? prior.body : body)} {gt`tokens`}
            </span>
          </span>
          <Textarea
            aria-label={gt`Markdown`}
            rows={5}
            className="flex-1 [&_textarea]:max-h-none"
            value={compare && prior ? prior.body : body}
            maxLength={BRAIN_NOTE_LIMIT}
            readOnly={compare || !write || busy}
            placeholder={gt`Capture what the next agent should know.`}
            onChange={(e) => {
              setBody(e.target.value);
              view.dirty(true);
            }}
          />
        </label>
      )}
      {changedPin ? (
        <div className="text-sm text-warning">{gt`This note changed on disk. To pin the updated text, check Pin for new chats and save.`}</div>
      ) : null}
      {library.shareTargets?.length ? (
        <label className="flex items-start gap-2 rounded-lg bg-muted/40 p-2.5 text-sm">
          <input
            type="checkbox"
            className="mt-1 accent-primary"
            disabled={!write || busy || compare}
            aria-label={gt`Share with linked projects`}
            checked={share}
            onChange={(e) => {
              setShare(e.target.checked);
              view.dirty(true);
            }}
          />
          <span className="min-w-0">
            {gt`Share with linked projects`}
            <span className={"block wrap-anywhere " + hint}>
              {library.shareTargets.join(" · ")}
            </span>
            <span className={"block " + hint}>
              {share
                ? gt`Saving shares this version for optional use in chats.`
                : approved
                  ? gt`Saving will stop sharing this note.`
                  : gt`Only this project can see the note in Second Brain.`}
            </span>
          </span>
        </label>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 border-t pt-3">
        <label className="flex min-w-44 flex-1 items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1 accent-primary"
            disabled={!write || busy || compare}
            aria-label={gt`Pin for new chats`}
            checked={pinned}
            onChange={(e) => {
              setPinned(e.target.checked);
              view.dirty(true);
            }}
          />
          <span>
            {gt`Pin for new chats`}
            <span
              className={"block " + hint}
            >{gt`Adds this note to the first message in this project.`}</span>
          </span>
        </label>
        {skip ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={skip}
          >{gt`Skip`}</Button>
        ) : null}
        {write ? (
          <Button
            type="button"
            size="sm"
            data-brain-primary
            disabled={!valid}
            onClick={() => void save()}
          >
            <CheckIcon />
            {moving ? gt`Move and save` : skip ? gt`Approve and save` : gt`Save note`}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function SharedNotes({ view }: { view: BrainView }) {
  const gt = useGT();
  const notes = view.library.sharedNotes;
  if (!notes?.length) return null;
  return (
    <details className="rounded-xl border px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">
        {gt`Shared with this project`} · {notes.length}
      </summary>
      <p className={"mt-2 " + hint}>{gt`Read-only. Insert a note to include it in your draft.`}</p>
      <div className="divide-y">
        {notes.map((note) => (
          <details key={note.path} className="py-2">
            <summary className="cursor-pointer wrap-anywhere">{note.path}</summary>
            <pre className="my-2 max-h-52 overflow-auto rounded-md bg-muted/40 p-3 font-sans text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">
              {note.body}
            </pre>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={view.busy}
              onClick={() => view.insert(pinnedContext([note]))}
            >
              <ListPlusIcon />
              {gt`Insert into chat`}
            </Button>
          </details>
        ))}
      </div>
    </details>
  );
}

export function BrainNotes({
  view,
  pinsOnly,
  reviewHandoff,
  seed,
}: {
  view: BrainView;
  pinsOnly: boolean;
  reviewHandoff: boolean;
  seed: BrainClip | undefined;
}) {
  const gt = useGT();
  const { library, write, busy } = view;
  const draft = view.handoff;
  const recorded =
    draft &&
    (library.notes.some((n) => n.path === draft.path) || library.archive.includes(draft.path));
  const proposal =
    draft && view.threadId && write && !recorded
      ? {
          path: draft.path,
          revision: null,
          reason: draft.preference
            ? gt`Review the excerpts before saving. For recurring instructions, use Project tools → Skill reviews.`
            : gt`Local draft from the latest exchange. Check the facts and remove sensitive details before saving.`,
          body: [
            "# " + gt`Session handoff`,
            "## " + gt`Request`,
            draft.request,
            "## " + gt`Reported outcome`,
            draft.outcome,
            ...(draft.followUp ? ["## " + gt`Follow-up`, draft.followUp] : []),
            formatThreadLink(
              { environmentId: view.project.environmentId, threadId: view.threadId },
              gt`Source chat`,
            ),
          ].join("\n\n"),
        }
      : null;
  const [editor, setEditor] = useState<BrainProposal | null>(() => {
    if (reviewHandoff) return proposal;
    if (!seed) return null;
    const source = seed.source
      ? formatThreadLink(
          { environmentId: view.project.environmentId, threadId: seed.source },
          gt`Source chat`,
        )
      : "";
    return blank("", seed.text + (source ? "\n\n" + source : ""));
  });
  const [query, setQuery] = useState("");
  const [archive, setArchive] = useState(false);
  const [confirm, setConfirm] = useState<BrainNote | null>(null);
  if (editor)
    return (
      <BrainNoteEditor
        view={view}
        initial={editor}
        back={() => (reviewHandoff ? view.go("notes") : setEditor(null))}
        done={() => {
          if (editor.path === draft?.path) view.hideHandoff?.();
          setEditor(null);
          setQuery("");
          setArchive(false);
          if (pinsOnly || reviewHandoff) view.go("notes");
        }}
      >
        {reviewHandoff ? gt`Session handoff` : undefined}
      </BrainNoteEditor>
    );
  const normalized = query.trim().toLowerCase();
  const pinned = new Set(library.pins.map((p) => p.path));
  const priority = (note: BrainNote) =>
    note.path === "Overview.md"
      ? 0
      : pinned.has(note.path)
        ? 1
        : note.path === "Current State.md"
          ? 2
          : 3;
  const filtered = library.notes
    .filter(
      (n) =>
        (!pinsOnly || pinned.has(n.path)) &&
        (!normalized ||
          n.path.toLowerCase().includes(normalized) ||
          n.body.toLowerCase().includes(normalized)),
    )
    .sort((a, b) => priority(a) - priority(b));
  const groups = new Map<string, BrainNote[]>();
  for (const note of filtered) {
    const folder = note.path.split("/").slice(0, -1).join("/");
    const group = groups.get(folder);
    if (group) group.push(note);
    else groups.set(folder, [note]);
  }
  const status = brainStatus(library);
  const canWrite = write && !busy && !library.unavailable;
  async function addToTray(note: BrainNote) {
    const tray = library.tray;
    if (tray.items.some((i) => i.kind === "note" && i.path === note.path)) {
      view.go("tray");
      return;
    }
    if (tray.items.length >= 32) {
      view.error(gt`The tray is full. Remove a clip first.`);
      return;
    }
    const result = await view.send({
      action: "tray",
      tray: { ...tray, items: [...tray.items, { kind: "note", path: note.path, enabled: true }] },
    });
    if (result) view.go("tray");
  }
  return (
    <div className="flex flex-1 flex-col gap-3 p-4 sm:px-5">
      {pinsOnly ? (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="icon-sm"
              variant="ghost-muted"
              aria-label={gt`Back`}
              onClick={() => view.go("notes")}
            >
              <ArrowLeftIcon />
            </Button>
            <h3 className="text-sm font-medium">{gt`Pinned for first message`}</h3>
          </div>
          {status.pinned.length ? (
            <pre className="max-h-52 overflow-auto rounded-lg border bg-muted/30 p-3 text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere">
              {pinnedContext(status.pinned)}
            </pre>
          ) : null}
          {library.pins
            .filter((pin) => !library.notes.some((n) => n.path === pin.path))
            .map((pin) => (
              <div key={pin.path} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{pin.path}</span>
                {write ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={busy}
                    onClick={() => void view.send({ action: "unpin", path: pin.path })}
                  >{gt`Unpin`}</Button>
                ) : null}
              </div>
            ))}
          {status.stale ? (
            <p
              className={hint}
            >{gt`Missing or changed pins are skipped. Open a changed note to approve its new text.`}</p>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-32 flex-1">
            <Input
              type="search"
              aria-label={gt`Search notes`}
              placeholder={gt`Search notes`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {proposal && !archive ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!canWrite}
              onClick={() => view.go("handoff")}
            >
              <NotebookPenIcon />
              {gt`Review handoff`}
            </Button>
          ) : null}
          {library.archive.length || archive ? (
            <Button type="button" size="sm" variant="outline" onClick={() => setArchive(!archive)}>
              <ArchiveIcon />
              {archive ? gt`Notes` : gt`Archive`}
            </Button>
          ) : null}
          {write && !archive ? (
            <Button type="button" size="sm" disabled={!canWrite} onClick={() => setEditor(blank())}>
              <PlusIcon />
              {gt`New note`}
            </Button>
          ) : null}
        </div>
      )}
      {reviewHandoff && recorded ? (
        <p role="status" className={hint}>{gt`This handoff has already been saved.`}</p>
      ) : null}
      {!archive && !pinsOnly && !normalized ? <SharedNotes view={view} /> : null}
      {library.skipped ? (
        <p className={hint}>{gt`Some linked, unsupported or oversized files were skipped.`}</p>
      ) : null}
      {confirm ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm"
        >
          <span className="min-w-0 flex-1 wrap-anywhere">
            {gt`Archive`} {confirm.path}?
          </span>
          <Button
            type="button"
            variant="ghost-muted"
            size="sm"
            disabled={busy}
            onClick={() => setConfirm(null)}
          >{gt`Cancel`}</Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={async () => {
              if (
                await view.send({
                  action: "archive",
                  path: confirm.path,
                  revision: confirm.revision,
                })
              )
                setConfirm(null);
            }}
          >{gt`Archive`}</Button>
        </div>
      ) : null}
      {archive ? (
        <div className="divide-y">
          {library.archive
            .filter((path) => path.toLowerCase().includes(normalized))
            .map((path) => (
              <div className="flex items-center gap-3 py-3" key={path}>
                <FileTextIcon className="size-4 text-muted-foreground" />
                <span className="flex-1 truncate text-sm">{path}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!canWrite}
                  onClick={async () => {
                    if (await view.send({ action: "restore", path })) {
                      setArchive(false);
                      setQuery("");
                    }
                  }}
                >
                  <ArchiveRestoreIcon />
                  {gt`Restore`}
                </Button>
              </div>
            ))}
        </div>
      ) : !library.notes.length && !normalized && !pinsOnly ? (
        <div className="mx-auto my-auto w-full max-w-lg py-5">
          <h3 className="text-base font-semibold">{gt`What should this project remember?`}</h3>
          <p className="mt-1 mb-4 text-sm text-muted-foreground">{gt`Start with a goal or decision. Pin a note to include it in the first message of new project chats.`}</p>
          <div className="divide-y rounded-xl border">
            {(
              [
                ["Overview.md", FilePlus2Icon, gt`Goals and constraints`],
                ["Decisions/Architecture.md", FilePlus2Icon, gt`Architecture decisions`],
                ["Tasks/Open questions.md", FilePlus2Icon, gt`Open questions`],
                ["", BotIcon, gt`Review with the librarian`],
              ] as const
            ).map(([path, Icon, title]) => (
              <button
                key={title}
                type="button"
                className="flex w-full items-center gap-3 px-3 py-3 text-left text-sm hover:bg-muted/50 disabled:opacity-50"
                disabled={!canWrite}
                onClick={() => (path ? setEditor(blank(path)) : view.go("review"))}
              >
                <Icon className="size-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">{title}</span>
                <ChevronRightIcon className="size-4 text-muted-foreground" />
              </button>
            ))}
          </div>
        </div>
      ) : !filtered.length ? (
        <p className="m-auto text-sm text-muted-foreground">{gt`No matching notes`}</p>
      ) : (
        Array.from(groups, ([folder, notes]) => (
          <section key={folder}>
            <h3 className="mb-1 flex items-center gap-1.5 pt-1 text-xs font-medium text-muted-foreground">
              <FolderIcon className="size-3.5" />
              {folder || gt`Notes`}
            </h3>
            <div className="divide-y">
              {notes.map((note) => {
                const inTray = library.tray.items.some(
                  (i) => i.kind === "note" && i.path === note.path,
                );
                const label = inTray ? gt`View in tray` : gt`Add to context`;
                const stale = library.pins.some(
                  (pin) => pin.path === note.path && pin.revision !== note.revision,
                );
                return (
                  <div key={note.path} className="flex items-center gap-1 py-1.5">
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-muted/50"
                      disabled={busy}
                      onClick={() => setEditor({ ...note, reason: "" })}
                    >
                      <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm font-medium">
                          <span className="truncate">{note.path.split("/").at(-1)}</span>
                          {library.sharedRevisions?.some(
                            (entry) => entry.path === note.path && entry.revision === note.revision,
                          ) ? (
                            <Share2Icon
                              aria-label={gt`Shared with linked projects`}
                              className="size-3 text-primary"
                            />
                          ) : null}
                          {pinned.has(note.path) ? (
                            <PinIcon
                              aria-label={gt`Pinned for first message`}
                              className={stale ? "size-3 text-warning" : "size-3 text-primary"}
                            />
                          ) : null}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {note.body
                            .slice(0, 180)
                            .replace(/^#+\s*/, "")
                            .replaceAll("**", "")
                            .replace(/\s*\n+\s*/g, " · ")}
                        </span>
                      </span>
                    </button>
                    {write ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost-muted"
                          title={label}
                          aria-label={label}
                          disabled={!canWrite}
                          onClick={() => void addToTray(note)}
                        >
                          {inTray ? <LayersIcon /> : <ListPlusIcon />}
                          <span className="hidden sm:inline">{label}</span>
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost-muted"
                          title={gt`Archive`}
                          aria-label={gt`Archive`}
                          disabled={!canWrite}
                          onClick={() => setConfirm(note)}
                        >
                          <ArchiveIcon />
                        </Button>
                      </>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        ))
      )}
      {!archive && !pinsOnly && library.notes.length ? (
        <div className="mt-auto flex flex-wrap items-center gap-2 border-t pt-3">
          <span className={"min-w-32 flex-1 truncate " + hint}>{library.root}</span>
          {library.pins.length ? (
            <Button type="button" size="xs" variant="ghost-muted" onClick={() => view.go("pins")}>
              <PinIcon />
              {library.pins.length}
            </Button>
          ) : null}
          <Button type="button" size="sm" variant="outline" onClick={() => view.go("review")}>
            <BotIcon />
            {gt`Review with the librarian`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
