import { useState } from "react";
import { useGT } from "gt-react";
import {
  ArrowDownToLineIcon,
  ArrowUpFromLineIcon,
  CloudSyncIcon,
  ArrowLeftIcon,
  Trash2Icon,
  RefreshCwIcon,
} from "lucide-react";
import { type BrainSyncSummary, type PortableSkill, SYNC_SKILLS_BYTES } from "@t3tools/contracts";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Checkbox } from "../ui/checkbox";
import { useDashboardState } from "../dashboard/dashboardState";
import { applySync, loadSync, syncKeys } from "../dashboard/syncStorage";
import {
  makeSnapshot,
  parseSnapshot,
  serializeSnapshot,
  type SyncSnapshot,
} from "../dashboard/sync.logic";
import type { BrainView } from "./BrainDialog";

type Draft = {
  source: BrainSyncSummary | null;
  data: SyncSnapshot;
  skills?: readonly PortableSkill[];
  skipped?: number;
};
type List = { snapshots: readonly BrainSyncSummary[]; skipped: number };
const hint = "text-xs leading-relaxed text-muted-foreground";
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function BrainSync({ view }: { view: BrainView }) {
  const gt = useGT();
  const { key: profile } = useDashboardState();
  const { library, project, busy, write } = view;
  const keys = syncKeys(profile, JSON.stringify([project.environmentId, project.projectId]));
  const [list, setList] = useState<List | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [remove, setRemove] = useState<string | null>(null);
  const [message, notify] = useState("");
  const connected = library.ready && !library.unavailable && library.connection.kind !== "local";

  function begin() {
    try {
      const { state, book } = loadSync(keys);
      setDraft({ source: null, data: makeSnapshot(state, book) });
      setRemove(null);
      notify("");
      view.error("");
    } catch (e) {
      view.error(errorText(e));
    }
  }

  async function browse() {
    setRemove(null);
    notify("");
    const result = await view.send({ action: "syncList" });
    if (result?.action === "sync") setList(result);
  }

  async function open(item: BrainSyncSummary) {
    setRemove(null);
    notify("");
    const result = await view.send({ action: "syncOpen", id: item.id, revision: item.revision });
    if (result?.action === "snapshot") {
      try {
        setDraft({ source: item, data: parseSnapshot(result.data), skills: result.skills });
      } catch (e) {
        view.error(errorText(e));
      }
    }
  }
  async function withdraw(item: BrainSyncSummary) {
    const result = await view.send({ action: "syncRemove", id: item.id, revision: item.revision });
    if (result?.action === "sync") {
      setList(result);
      setRemove(null);
      notify(gt`Snapshot removed from the folder. Imported copies stay on each device.`);
    }
  }
  if (draft && connected)
    return (
      <Review
        key={profile}
        view={view}
        draft={draft}
        keys={keys}
        close={(note, updated) => {
          if (updated) setList(updated);
          setDraft(null);
          notify(note);
          view.dirty(false);
          view.error("");
        }}
      />
    );
  return (
    <div className="space-y-4 p-4 text-sm sm:p-5">
      {window.desktopBridge ? (
        <p className="rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-xs leading-relaxed">{gt`Want all your projects and chats to stay in sync? Open Settings → Sharing & access → Automatic sync. You can still use snapshots below for individual items.`}</p>
      ) : null}
      <section className="space-y-3 rounded-xl border bg-muted/20 p-4">
        <div className="flex items-center gap-2 font-medium">
          <CloudSyncIcon className="size-4" />
          {gt`Sync across devices`}
        </div>
        <p>{gt`Use a private folder synced by OneDrive, Google Drive or another desktop app. Notes travel with the notebook. Move selected dashboards, add-ons, workflows and skills with a snapshot.`}</p>
        {connected ? (
          <>
            <div className="select-text font-mono text-xs wrap-anywhere">{library.root}</div>
            <p
              className={hint}
            >{gt`On the other computer, choose Open an existing T3 notebook in Storage, select this same folder and check for snapshots. Anyone with access to this folder can read them.`}</p>
            <div className="flex flex-wrap gap-2">
              {write ? (
                <Button size="sm" disabled={busy} onClick={begin}>
                  <ArrowUpFromLineIcon />
                  {gt`Create snapshot`}
                </Button>
              ) : null}
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void browse()}>
                <RefreshCwIcon />
                {gt`Check for snapshots`}
              </Button>
              <Button
                size="sm"
                variant="ghost-muted"
                disabled={busy}
                onClick={() => view.go("storage")}
              >{gt`Change folder`}</Button>
            </div>
          </>
        ) : (
          <>
            <p
              className={hint}
            >{gt`On the first computer, connect a synced folder and choose whether to copy existing notes. On the second, open that same notebook after the folder finishes syncing.`}</p>
            <Button
              size="sm"
              disabled={busy}
              onClick={() => view.go("storage")}
            >{gt`Open storage settings`}</Button>
          </>
        )}
      </section>
      {message ? (
        <div className="rounded-lg border px-3 py-2 text-sm wrap-anywhere" role="status">
          {message}
        </div>
      ) : null}
      {list && connected ? (
        <section className="space-y-2">
          <h3 className="font-medium">{gt`Available snapshots`}</h3>
          {list.skipped ? (
            <p className={hint}>
              {gt`Unreadable snapshots skipped`} · {list.skipped}
            </p>
          ) : null}
          {!list.snapshots.length ? (
            <p
              className={hint}
            >{gt`No snapshots in this folder yet. Check again after your sync app finishes.`}</p>
          ) : null}
          {list.snapshots.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-xl border p-3">
              <div className="min-w-40 flex-1">
                <div className="font-medium wrap-anywhere">{item.label}</div>
                <div className={hint}>
                  {new Date(item.updated).toLocaleString()} · {gt`Skills`} {item.skillCount}
                  {item.hasData ? " · " + gt`Workspace items` : null}
                </div>
              </div>
              {remove === item.id ? (
                <div className="flex w-full flex-wrap items-center gap-2">
                  <p className="min-w-40 flex-1 text-xs">{gt`Remove this snapshot from the shared folder on all devices?`}</p>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => setRemove(null)}
                  >{gt`Cancel`}</Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busy}
                    onClick={() => void withdraw(item)}
                  >{gt`Remove snapshot`}</Button>
                </div>
              ) : (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void open(item)}
                  >
                    <ArrowDownToLineIcon />
                    {gt`Review import`}
                  </Button>
                  {write ? (
                    <Button
                      size="icon-sm"
                      variant="ghost-muted"
                      disabled={busy}
                      aria-label={gt`Remove snapshot` + " " + item.label}
                      onClick={() => setRemove(item.id)}
                    >
                      <Trash2Icon />
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          ))}
        </section>
      ) : null}
      <p
        className={hint}
      >{gt`Snapshots exclude chats, run history, logins, scratchpad text and project links. A snapshot can include private text in your own prompts. Check it before saving.`}</p>
    </div>
  );
}

function Review({
  view,
  draft,
  keys,
  close,
}: {
  view: BrainView;
  draft: Draft;
  keys: ReturnType<typeof syncKeys>;
  close: (note: string, list?: List) => void;
}) {
  const gt = useGT();
  const { source, data } = draft;
  const [skills, setSkills] = useState(draft.skills);
  const [skipped, skip] = useState(0);
  const [selected, select] = useState<string[]>([]);
  const [label, setLabel] = useState("");
  const [result, setResult] = useState("");
  const [saving, setSaving] = useState(false);
  const busy = view.busy || saving;
  const items = {
    boards: data.boards.map((item) => ({
      name: item.name,
      body: item.cards
        .map((c) =>
          "widget" in c
            ? c.widget
            : [c.addon.name, c.addon.description, c.addon.content].join("\n"),
        )
        .join("\n\n"),
    })),
    addons: data.addons.map((item) => ({
      name: item.name,
      body: item.description + "\n\n" + item.content,
    })),
    workflows: data.workflows.map((item) => ({
      name: item.goal,
      body: item.steps.map((step) => step.title + "\n" + step.brief).join("\n\n"),
    })),
    skills: (skills ?? []).map((item) => ({
      name: item.name + " · " + (item.scope === "personal" ? gt`Personal` : gt`Project`),
      body: item.description + "\n\n" + item.instructions,
    })),
  };
  const groups = [
    ["boards", gt`Dashboards`],
    ["addons", gt`Add-ons`],
    ["workflows", gt`Workflows`],
    ["skills", gt`Skills`],
  ] as const;
  function toggle(ids: string[], checked: boolean) {
    const rest = selected.filter((x) => !ids.includes(x));
    const next = checked ? [...rest, ...ids] : rest;
    view.dirty(Boolean(next.length || label));
    view.error("");
    select(next);
  }
  async function fetchSkills() {
    const reply = await view.send({ action: "syncSkills" });
    if (reply?.action === "syncSkills") {
      setSkills(reply.skills);
      skip(reply.skipped);
    }
  }
  async function submit() {
    if (!selected.length || busy) return;
    const choose = (name: string) => (_: unknown, i: number) => selected.includes(name + i);
    const payload: SyncSnapshot = {
      version: 1,
      boards: data.boards.filter(choose("boards")),
      addons: data.addons.filter(choose("addons")),
      workflows: data.workflows.filter(choose("workflows")),
    };
    const chosen = (skills ?? []).filter(choose("skills"));
    setSaving(true);
    view.error("");
    try {
      if (
        chosen.length > 32 ||
        new TextEncoder().encode(JSON.stringify(chosen)).byteLength > SYNC_SKILLS_BYTES
      )
        throw new Error(gt`Choose up to 32 skills with at most 1 MB of text.`);
      if (!source) {
        if (!view.write || !label.trim() || (chosen.length && !view.readSkills)) return;
        const reply = await view.send({
          action: "syncPublish",
          data: serializeSnapshot(payload),
          label: label.trim(),
          skills: chosen,
        });
        if (reply?.action === "sync")
          close(
            gt`Snapshot saved. Wait for the folder to sync before opening it on the other computer.`,
            reply,
          );
        return;
      }
      let note = result;
      if (payload.boards.length || payload.workflows.length || payload.addons.length) {
        const { added, renamed } = applySync(keys, payload);
        note = [
          gt`Added to this profile`,
          gt`Dashboards` + " " + added.boards,
          gt`Add-ons` + " " + added.addons,
          gt`Workflows` + " " + added.workflows,
          ...renamed,
        ].join(" · ");
        setResult(note);
        select(selected.filter((x) => x.startsWith("skills")));
      }
      if (chosen.length) {
        if (!view.installSkills) return;
        const reply = await view.send({
          action: "syncInstall",
          id: source.id,
          revision: source.revision,
          selected: chosen.map(({ scope, name }) => ({ scope, name })),
        });
        if (reply?.action !== "syncInstall") return;
        note = [note, gt`Skills installed` + " " + reply.added, gt`Skipped` + " " + reply.skipped]
          .filter(Boolean)
          .join(" · ");
      }
      close(note);
    } catch (e) {
      view.error(errorText(e));
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="space-y-4 p-4 text-sm sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="icon-sm"
          variant="outline"
          aria-label={gt`Back to sync`}
          disabled={busy}
          onClick={() => view.leave(() => close(result))}
        >
          <ArrowLeftIcon />
        </Button>
        <h3 className="min-w-0 flex-1 font-medium wrap-anywhere">
          {source ? source.label : gt`New snapshot`}
        </h3>
      </div>
      {source ? (
        <p
          className={hint}
        >{gt`Only import trusted content. Open an item to read it. Matching layouts and templates are skipped, conflicting dashboards get a new name and existing skills stay untouched. Personal skills apply across projects on the receiving host.`}</p>
      ) : (
        <label className="grid gap-2">
          {gt`Snapshot name`}
          <Input
            disabled={busy}
            value={label}
            maxLength={80}
            placeholder={gt`For example, Laptop setup`}
            onChange={(e) => {
              setLabel(e.target.value);
              view.dirty(Boolean(e.target.value || selected.length));
            }}
          />
        </label>
      )}
      <p
        className={hint}
      >{gt`Select items to include. Dashboards include their attached add-ons. Workflows belong to this project. Skills include instructions only, without supporting files.`}</p>
      {groups.map(([key, title]) => {
        if (key === "skills" && !skills)
          return view.readSkills ? (
            <Button
              key={key}
              size="sm"
              disabled={busy}
              variant="outline"
              onClick={() => void fetchSkills()}
            >{gt`Load available skills`}</Button>
          ) : null;
        const rows = items[key];
        const locked = busy || (key === "skills" && Boolean(source) && !view.installSkills);
        if (!rows.length)
          return key === "skills" && !source ? (
            <p key={key} className={hint}>{gt`No portable skills found.`}</p>
          ) : null;
        const ids = rows.map((_, i) => key + i);
        const all = ids.every((id) => selected.includes(id));
        return (
          <section key={key} className="divide-y rounded-xl border">
            <div className="flex items-center justify-between gap-3 px-3 py-1.5">
              <h4 className="font-medium">
                {title} · {rows.length}
              </h4>
              {!locked ? (
                <Button size="xs" variant="ghost-muted" onClick={() => toggle(ids, !all)}>
                  {all ? gt`Clear selection` : gt`Select all`}
                </Button>
              ) : null}
            </div>
            {rows.map(({ name, body }, i) => (
              <div key={ids[i]} className="flex items-start gap-3 px-3 py-2">
                <Checkbox
                  className="mt-0.5"
                  disabled={locked}
                  aria-label={name}
                  checked={selected.includes(key + i)}
                  onCheckedChange={(next) => toggle([key + i], next)}
                />
                <details className="min-w-0 flex-1">
                  <summary className="cursor-pointer text-sm wrap-anywhere">{name}</summary>
                  <pre className="mt-2 max-h-52 overflow-auto rounded-md bg-muted p-3 select-text text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere">
                    {body}
                  </pre>
                </details>
              </div>
            ))}
          </section>
        );
      })}
      {skipped ? (
        <p className={hint}>
          {gt`Skills unavailable or too large`} · {skipped}
        </p>
      ) : null}
      {source && skills?.length && !view.installSkills ? (
        <p className={hint}>{gt`This connection can’t install skills.`}</p>
      ) : null}
      {result ? (
        <p role="status" className="wrap-anywhere">
          {result}
        </p>
      ) : null}
      <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 border-t bg-background py-3">
        <span className={hint}>
          {gt`Selected`} · {selected.length}
        </span>
        <Button
          size="sm"
          disabled={busy || !selected.length || (!source && !label.trim())}
          onClick={() => void submit()}
        >
          {source ? gt`Import selected` : gt`Save to folder`}
        </Button>
      </div>
    </div>
  );
}
