import { useState } from "react";
import { useGT } from "gt-react";
import {
  ArrowUpRightIcon,
  CheckIcon,
  CloudIcon,
  CopyIcon,
  FolderOpenIcon,
  HardDriveIcon,
} from "lucide-react";
import { PRIMARY_LOCAL_ENVIRONMENT_ID, type BrainConnection } from "@t3tools/contracts";
import { isLocalEnvironmentDisabled } from "../../localEnvironment";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { readHostEnvironmentId } from "../../state/primaryEnvironment";
import { readPreparedConnection } from "../../state/session";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { folderDropTarget } from "./folderDrop";
import type { BrainView } from "./BrainDialog";

export function BrainStorage({ view }: { view: BrainView }) {
  const gt = useGT();
  const { library, write, busy, project } = view;
  const [kind, setKind] = useState(library.connection.kind);
  const [folder, setFolder] = useState(library.connection.folder);
  const [copy, setCopy] = useState(false);
  const [existing, setExisting] = useState(library.connection.existing === true);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [picking, setPicking] = useState(false);
  const primary = usePrimaryEnvironmentId();
  const desktop = window.desktopBridge;
  const localPicker =
    desktop?.pickFolder &&
    folderDropTarget({
      trustSavedLoopback: false,
      localEnvironmentDisabled: isLocalEnvironmentDisabled(),
      environmentId: project.environmentId,
      primaryEnvironmentId: primary,
      hostEnvironmentId: readHostEnvironmentId(),
      connection: readPreparedConnection(project.environmentId),
      isDesktopRenderer: true,
      primaryRunsInWsl: desktop
        .getLocalEnvironmentBootstraps()
        .some(
          (item) =>
            item.id === PRIMARY_LOCAL_ENVIRONMENT_ID && typeof item.runningDistro === "string",
        ),
    }) === "local";
  const choices = [
    ["local", gt`This server`, HardDriveIcon],
    ["folder", gt`Local folder`, FolderOpenIcon],
    ["google-drive", "Google Drive", CloudIcon],
    ["onedrive", "OneDrive", CloudIcon],
  ] as const;
  const external = kind !== "local";
  const connection: BrainConnection = {
    kind,
    folder: external ? folder.trim() : "",
    ...(external && existing ? { existing: true } : {}),
  };
  const changed =
    connection.kind !== library.connection.kind ||
    connection.folder !== library.connection.folder ||
    Boolean(connection.existing) !== Boolean(library.connection.existing);
  const ready = library.ready && !library.unavailable;
  const locked = !write || busy || picking;
  function choose(value: BrainConnection["kind"]) {
    if (value === kind) return;
    const known =
      value === library.connection.kind
        ? library.connection
        : library.recent?.find((item) => item.kind === value);
    setKind(value);
    setFolder(known?.folder ?? "");
    setExisting(Boolean(known?.existing));
    setSaved(false);
    setCopy(false);
    view.dirty(value !== library.connection.kind);
  }
  async function browse() {
    if (!desktop || !localPicker) return;
    setPicking(true);
    try {
      const path = await desktop.pickFolder();
      if (path) {
        setFolder(path);
        setCopy(false);
        setSaved(false);
        view.dirty(true);
      }
    } catch {
      view.error(gt`Couldn’t open the folder picker`);
    } finally {
      setPicking(false);
    }
  }
  async function connect() {
    const result = await view.send({ action: "connect", connection, copy });
    if (result?.action === "library") {
      setFolder(result.library.connection.folder);
      setCopy(false);
      view.dirty(false);
      setSaved(true);
      setCopied(false);
    }
  }
  return (
    <div className="flex flex-1 flex-col gap-5 p-4 sm:p-5">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex-1 text-sm font-medium">{gt`Project folder`}</h3>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span
              className={
                ready
                  ? "size-1.5 rounded-full bg-success"
                  : "size-1.5 rounded-full bg-muted-foreground"
              }
            />
            {choices.find(([id]) => id === library.connection.kind)?.[1]}
          </span>
        </div>
        <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
          <div className="select-text font-mono text-xs leading-relaxed wrap-anywhere">
            {library.root}
          </div>
          {ready ? (
            <div className="flex flex-wrap gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(library.root);
                    setCopied(true);
                  } catch {
                    view.error(gt`Copy the path above manually.`);
                  }
                }}
              >
                {copied ? <CheckIcon /> : <CopyIcon />}
                {copied ? gt`Copied` : gt`Copy path`}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() =>
                  view.leave(() =>
                    view.insert(
                      gt`Read the relevant Markdown notes in this project folder as reference material.` +
                        "\n" +
                        library.root,
                    ),
                  )
                }
              >
                <ArrowUpRightIcon />
                {gt`Insert folder reference`}
              </Button>
            </div>
          ) : !library.unavailable ? (
            <p className="text-xs text-muted-foreground">{gt`This folder is created when you save your first note.`}</p>
          ) : null}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">{gt`Any agent with folder access can read Notes/. Clips, collections and pin choices stay on this T3 server.`}</p>
      </section>
      {library.recent?.length ? (
        <details className="space-y-2 text-sm">
          <summary className="cursor-pointer font-medium">{gt`Recent folders`}</summary>
          {library.recent.map((item) => (
            <div key={item.folder} className="flex items-center gap-2">
              <button
                type="button"
                className="min-w-0 flex-1 truncate text-left text-xs hover:underline"
                disabled={locked}
                onClick={() => {
                  setKind(item.kind);
                  setFolder(item.folder);
                  setExisting(Boolean(item.existing));
                  setSaved(false);
                  setCopy(false);
                  view.dirty(true);
                }}
              >
                {item.folder}
              </button>
              <Button
                type="button"
                size="xs"
                variant="ghost-muted"
                disabled={locked}
                onClick={() => void view.send({ action: "forget", folder: item.folder })}
              >{gt`Forget`}</Button>
            </div>
          ))}
        </details>
      ) : null}
      <section className="space-y-3 border-t pt-4">
        <h3 className="text-sm font-medium">{gt`Storage location`}</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {choices.map(([id, label, Icon]) => (
            <Button
              type="button"
              size="sm"
              key={id}
              disabled={locked}
              aria-pressed={kind === id}
              variant={kind === id ? "default" : "outline"}
              onClick={() => choose(id)}
            >
              <Icon />
              {label}
            </Button>
          ))}
        </div>
        {external ? (
          <>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {kind === "folder"
                ? gt`Choose an existing folder on the T3 server.`
                : gt`Choose an existing folder synced by the desktop app on the T3 server. The desktop app handles sign-in and sync.`}
            </p>
            <div className="flex items-center gap-2">
              <Input
                className="min-w-0 flex-1"
                disabled={locked}
                value={folder}
                maxLength={2048}
                aria-label={gt`Folder path`}
                placeholder={gt`Absolute folder path`}
                onChange={(e) => {
                  setFolder(e.target.value);
                  setCopy(false);
                  view.dirty(true);
                  setSaved(false);
                }}
              />
              {localPicker ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={locked}
                  onClick={() => void browse()}
                >
                  <FolderOpenIcon />
                  {gt`Browse`}
                </Button>
              ) : null}
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={existing}
                className="mt-1 accent-primary"
                disabled={locked}
                onChange={(e) => {
                  setExisting(e.target.checked);
                  setCopy(false);
                  setSaved(false);
                  view.dirty(true);
                }}
              />
              <span>
                {gt`Open an existing T3 notebook`}
                <span className="block text-xs leading-relaxed text-muted-foreground">
                  {existing
                    ? gt`Select the folder containing README.md and Notes, including one synced from another computer.`
                    : gt`T3 creates a separate project folder under T3 Brain. Other files are left alone.`}
                </span>
              </span>
            </label>
          </>
        ) : (
          <p className="text-sm leading-relaxed text-muted-foreground">{gt`Use the default project folder in T3 server data, outside your repository.`}</p>
        )}
        {changed && library.notes.length && !library.unavailable ? (
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              disabled={locked}
              checked={copy}
              className="mt-1 accent-primary"
              onChange={(e) => setCopy(e.target.checked)}
            />
            <span>
              {gt`Copy active notes to this location`}
              <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{gt`Original files stay in place. A synced destination may upload these notes.`}</span>
            </span>
          </label>
        ) : null}
        {changed && !copy ? (
          <p className="text-xs leading-relaxed text-muted-foreground">{gt`Switching without copying clears pins and pauses note links in the tray and collections.`}</p>
        ) : null}
      </section>
      <footer className="mt-auto flex flex-wrap items-center justify-end gap-3 border-t pt-3">
        {saved ? (
          <span role="status" className="flex flex-1 items-center gap-2 text-sm">
            <CheckIcon className="size-4 text-success" />
            {gt`Folder connected`}
          </span>
        ) : null}
        {write ? (
          <Button
            type="button"
            size="sm"
            disabled={locked || (external && !connection.folder) || (ready && !changed)}
            onClick={() => void connect()}
          >
            {external ? gt`Connect folder` : gt`Use server storage`}
          </Button>
        ) : null}
      </footer>
    </div>
  );
}
