import { useRef, useState } from "react";
import { useGT } from "gt-react";
import {
  CheckIcon,
  FileUpIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchXIcon,
  ServerIcon,
} from "lucide-react";
import { LAYOUT_FILE_LIMIT, readGalleryFile } from "./portableLayout";
import { randomUUID } from "../../lib/utils";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { toastManager } from "../ui/toast";
import { starters, communityEntry, portable, type Entry } from "./catalog";
import { EntryIcon, useLabels } from "./parts";
import { BoardPicker, ProjectPicker } from "./DashboardPickers";
import type { Space } from "./useDashboard";

type Filter = "all" | "skill" | "checklist" | "widget" | "shared" | "local";
export function AddonGallery({ space }: { space: Space }) {
  const gt = useGT();
  const { catalog, sharing, show } = space;
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const labels = useLabels();
  const server = sharing.entries.map(communityEntry);
  const categories = [
    { key: "all", name: gt`All` },
    { key: "skill", name: gt`Skills` },
    { key: "widget", name: gt`Widgets` },
    { key: "checklist", name: gt`Checklists` },
    { key: "shared", name: gt`Shared` },
    { key: "local", name: gt`My library` },
  ] as const;
  const query = search.trim().toLowerCase();
  const groups = [
    { id: "local", name: gt`My library`, items: catalog.local },
    { id: "server", name: gt`Shared on this server`, items: server },
    { id: "starter", name: gt`Starter collection`, items: starters },
    { id: "widgets", name: gt`Built-in widgets`, items: catalog.widgets },
  ]
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const type = item.addon?.kind ?? "widget";
        if (
          filter === "local"
            ? group.id !== "local"
            : filter === "shared"
              ? group.id !== "server"
              : filter !== "all" && type !== filter
        )
          return false;
        return (
          !query ||
          [item.name, item.description, labels.source(item), labels.kind(item)].some((value) =>
            value.toLowerCase().includes(query),
          )
        );
      }),
    }))
    .filter((group) => group.items.length);
  async function read(file: File) {
    try {
      if (file.size > LAYOUT_FILE_LIMIT) throw new Error();
      const packet = readGalleryFile(await file.arrayBuffer());
      if (packet.format === "t3-dashboard")
        show({ mode: "transfer", file: packet, importing: true });
      else show({ mode: "inspect", entry: portable(randomUUID(), "file", packet.addon) });
    } catch {
      toastManager.add({
        type: "error",
        title: gt`This file isn’t a valid T3 add-on or layout.`,
        description: gt`Choose a .t3addon.json file up to 256 KB or a .t3dashboard.json file up to 1 MB.`,
      });
    }
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">{gt`Add-ons`}</h1>
          <p className="text-sm text-muted-foreground">{gt`Add free skills, widgets and checklists to your dashboard.`}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInput}
            type="file"
            hidden
            accept=".json,application/json"
            aria-label={gt`Import add-on`}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void read(file);
            }}
          />
          <Button size="sm" variant="outline" onClick={() => fileInput.current?.click()}>
            <FileUpIcon />
            {gt`Import`}
          </Button>
          <Button size="sm" onClick={() => show({ mode: "new" })}>
            <PlusIcon />
            {gt`New add-on`}
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-44 flex-1">
          <Input
            type="search"
            value={search}
            aria-label={gt`Search add-ons`}
            placeholder={gt`Search add-ons`}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="min-w-0 max-w-full @2xl:max-w-52">
          <BoardPicker space={space} />
        </div>
        <div className="min-w-0 max-w-full @2xl:max-w-52">
          <ProjectPicker space={space} />
        </div>
      </div>
      <div
        className="flex flex-wrap items-center gap-1.5 border-b pb-4"
        role="group"
        aria-label={gt`Filter add-ons`}
      >
        {categories.map(({ key, name }) => (
          <Button
            size="sm"
            key={key}
            variant={filter === key ? "secondary" : "ghost-muted"}
            aria-label={name}
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
          >
            {name}
            {key === "shared" && server.length > 0 ? (
              <span className="text-xs tabular-nums">{server.length}</span>
            ) : null}
            {key === "local" && catalog.local.length > 0 ? (
              <span className="text-xs tabular-nums">{catalog.local.length}</span>
            ) : null}
          </Button>
        ))}
      </div>
      {filter === "shared" || sharing.error || (filter !== "local" && server.length) ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <ServerIcon className="size-4" />
          <span className="truncate font-medium text-foreground">{space.hostName}</span>
          {space.connecting
            ? gt`Loading…`
            : !sharing.allowed
              ? gt`Server gallery unavailable`
              : sharing.loading
                ? gt`Loading…`
                : sharing.error}
          {sharing.allowed ? (
            <Button
              size="xs"
              variant="ghost-muted"
              disabled={sharing.loading}
              onClick={sharing.refresh}
            >
              <RefreshCwIcon />
              {gt`Refresh`}
            </Button>
          ) : null}
        </div>
      ) : null}
      {groups.length ? (
        groups.map((group) => (
          <section className="space-y-3 pb-3" key={group.id}>
            <h2 className="flex items-baseline gap-2 text-base font-semibold">
              {group.name}
              <span className="text-xs font-normal tabular-nums text-muted-foreground">
                {group.items.length}
              </span>
            </h2>
            <div className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @4xl:grid-cols-3">
              {group.items.map((item) => (
                <GalleryCard key={item.id} item={item} space={space} />
              ))}
            </div>
          </section>
        ))
      ) : (
        <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-12 text-center text-sm text-muted-foreground">
          <SearchXIcon className="size-6" />
          {filter === "shared" && !query
            ? sharing.loading
              ? gt`Loading…`
              : !sharing.allowed || sharing.error
                ? gt`You can still import an add-on file.`
                : gt`No one has shared an add-on here yet. Open a skill or checklist and choose Share.`
            : filter === "local" && !query
              ? gt`Create an add-on, import a file or add a saved skill from Skill Manager.`
              : gt`No matching add-ons`}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setFilter("all");
              setSearch("");
            }}
          >{gt`Browse all`}</Button>
        </div>
      )}
    </>
  );
}

function GalleryCard({ item, space }: { item: Entry; space: Space }) {
  const gt = useGT();
  const labels = useLabels();
  const added = space.current(item);
  const inspect = () => space.show({ mode: "inspect", entry: item });
  return (
    <article
      aria-label={item.name}
      className="group flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs/5 transition-colors hover:border-foreground/25"
    >
      <button
        type="button"
        aria-label={item.name}
        onClick={inspect}
        className="-m-1 flex min-w-0 flex-1 cursor-pointer flex-col gap-3 rounded-lg p-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <div className="flex w-full min-w-0 items-center gap-3">
          <EntryIcon item={item} large />
          <div className="min-w-0">
            <h3 dir="auto" className="truncate text-sm font-semibold">
              {item.name}
            </h3>
            <span className="text-xs text-muted-foreground">{labels.kind(item)}</span>
          </div>
        </div>
        <p
          dir="auto"
          className="line-clamp-3 text-sm leading-relaxed break-words text-muted-foreground"
        >
          {item.description}
        </p>
      </button>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <Button size="xs" variant="ghost-muted" onClick={inspect}>{gt`Details`}</Button>
        <Button
          size="xs"
          variant={added ? "ghost-muted" : "outline"}
          onClick={() => {
            if (added || item.origin === "community") inspect();
            else space.add(item);
          }}
        >
          {added ? <CheckIcon className="text-success" /> : <PlusIcon />}
          {added ? gt`Added` : item.origin === "community" ? gt`Review` : gt`Add`}
        </Button>
      </div>
    </article>
  );
}
