import { useState } from "react";
import { useGT } from "gt-react";
import {
  BookPlusIcon,
  CheckIcon,
  DownloadIcon,
  FilePenLineIcon,
  GlobeIcon,
  PenLineIcon,
  PlusIcon,
  Share2Icon,
  Trash2Icon,
} from "lucide-react";
import type { DashboardAddon } from "@t3tools/contracts";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { useSkillStudio } from "../chat/SkillStudio";
import { isLocal, type Entry } from "./catalog";
import { exportAddon, forget, sameAddon, toSkillName } from "./dashboard.logic";
import { downloadFile } from "./portableLayout";
import { EntryIcon, Modal, useLabels } from "./parts";
import { skillPrompt } from "./DashboardWidgets";
import { SourceLink } from "./CommunityActions";
import type { Space } from "./useDashboard";

function download(addon: DashboardAddon) {
  downloadFile(addon.name, exportAddon(addon), "addon");
}
type Mode = "inspect" | "publish" | "unlist" | "forget";
export function AddonDetails({ space, item, mode }: { space: Space; item: Entry; mode: Mode }) {
  const gt = useGT();
  const labels = useLabels();
  const studio = useSkillStudio(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const { sharing, show } = space;
  const close = () => {
    if (!pending) show(null);
  };
  const go = (next: Mode | "edit" | "public") => show({ mode: next, entry: item });
  const addon = item.addon;
  const current = space.current(item);
  const shared = item.shared ?? sharing.entries.find((e) => addon && sameAddon(e.addon, addon));
  const local = isLocal(item);
  const published = mode === "publish";
  const listing = published || mode === "unlist";
  const trustedSource =
    item.origin === "starter" || item.origin === "studio" || item.origin === "custom" || !addon;
  const preview = addon ? (
    <div className="space-y-2">
      <p dir="auto" className="whitespace-pre-wrap break-words">
        {item.description}
      </p>
      <pre
        dir="auto"
        className="max-h-72 overflow-y-auto overscroll-contain rounded-lg border bg-muted/50 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words"
        tabIndex={0}
      >
        {addon.content}
      </pre>
    </div>
  ) : (
    <p>{item.description}</p>
  );
  const confirm = async () => {
    if (!addon || pending) return;
    if (mode === "forget" && local) {
      if (space.save((s) => forget(s, item.id))) close();
      return;
    }
    if (!listing || (!published && !shared)) return;
    setPending(true);
    setError("");
    try {
      if (published) await sharing.change({ action: "publish", addon });
      else if (shared) await sharing.change({ action: "unlist", id: shared.id });
      toastManager.add({
        type: "success",
        title: published ? gt`Shared on this server` : gt`Add-on unlisted`,
      });
      show(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : gt`Couldn’t update the gallery.`);
    } finally {
      setPending(false);
    }
  };
  if (mode !== "inspect") {
    const text = published
      ? gt`Share add-on`
      : mode === "unlist"
        ? gt`Unlist add-on`
        : gt`Remove from library`;
    const action = published ? gt`Publish to this server` : text;
    return (
      <Modal
        title={text}
        description={item.name}
        icon={<EntryIcon item={item} large />}
        close={close}
        footer={
          <>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => go("inspect")}
            >{gt`Back`}</Button>
            {published && addon ? (
              <Button
                variant="outline"
                onClick={() => {
                  try {
                    download(addon);
                  } catch {
                    setError(gt`Couldn’t export this add-on.`);
                  }
                }}
              >
                <DownloadIcon />
                {gt`Download file`}
              </Button>
            ) : null}
            {published && shared ? (
              shared.canUnlist ? (
                <Button
                  variant="destructive-outline"
                  onClick={() => go("unlist")}
                >{gt`Unlist add-on`}</Button>
              ) : null
            ) : (
              <Button
                variant={published ? "default" : "destructive"}
                disabled={
                  pending || (listing && (!sharing.writable || sharing.loading || !!sharing.error))
                }
                onClick={confirm}
              >
                {action}
              </Button>
            )}
          </>
        }
      >
        {published && addon ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => go("public")}
            className="flex w-full cursor-pointer items-center gap-3 rounded-lg border border-primary/25 bg-primary/5 p-3 text-left outline-none hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <GlobeIcon className="size-5 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0">
              <span className="block font-medium">{gt`Share with the community`}</span>
              <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{gt`Review a public listing anyone can find and install.`}</span>
            </span>
          </button>
        ) : null}
        {listing ? (
          <div className="rounded-lg border p-3 text-sm leading-relaxed">
            <p className="mb-1 break-words font-medium">{space.hostName}</p>
            {published ? (
              <p>{gt`Anyone with gallery access on this server can save the name, type, description and text below. Remove secrets and private context before sharing.`}</p>
            ) : (
              <p>{gt`This removes the listing from this server. Copies people saved will keep working.`}</p>
            )}
            {published ? (
              <p className="mt-2 text-xs text-muted-foreground">{gt`Download a file to share with another T3 installation. Notes and checklist progress stay private.`}</p>
            ) : null}
            {published && shared ? (
              <p className="mt-2 text-xs font-medium">{gt`Already shared here`}</p>
            ) : null}
            {!sharing.writable && !space.connecting ? (
              <p className="mt-2 text-xs">{gt`You can’t publish to this server.`}</p>
            ) : null}
            {sharing.error ? (
              <Button
                size="xs"
                variant="outline"
                disabled={pending}
                onClick={sharing.refresh}
              >{gt`Retry`}</Button>
            ) : null}
          </div>
        ) : (
          <p>{gt`Remove this copy and its progress from all your dashboards? Skill files and shared listings stay in place.`}</p>
        )}
        {preview}
        {error || sharing.error ? (
          <p role="alert" className="break-words text-destructive-foreground">
            {error || sharing.error}
          </p>
        ) : null}
      </Modal>
    );
  }
  return (
    <Modal
      title={item.name}
      icon={<EntryIcon item={item} large />}
      description={labels.kind(item) + " · " + labels.source(item)}
      close={close}
      footer={
        <>
          <Button variant="ghost" onClick={close}>{gt`Close`}</Button>
          {addon?.kind === "skill" && item.origin !== "file" && item.origin !== "community" ? (
            <Button
              variant="outline"
              disabled={!space.canChat}
              onClick={() => {
                if (item.addon && space.draft(skillPrompt(item))) close();
              }}
            >
              <PenLineIcon />
              {gt`Use in chat`}
            </Button>
          ) : null}
          {current ? (
            <Button
              variant="outline"
              onClick={() => {
                if (space.remove(item)) close();
              }}
            >
              <CheckIcon />
              {gt`Remove from dashboard`}
            </Button>
          ) : (
            <Button
              onClick={() => {
                if (space.add(item)) {
                  toastManager.add({
                    type: "success",
                    title: gt`Added to dashboard`,
                    description: space.title,
                  });
                  close();
                }
              }}
            >
              <PlusIcon />
              {gt`Add to dashboard`}
            </Button>
          )}
        </>
      }
    >
      {preview}
      {item.addon && item.source ? <SourceLink source={item.source} /> : null}
      {!trustedSource ? (
        <p className="rounded-lg border p-3 text-xs leading-relaxed text-muted-foreground">
          {gt`Review the text before using it. Adding saves a private copy. Nothing runs automatically.`}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="truncate font-medium text-foreground">{space.title}</span>
        {space.project ? <span className="truncate">{space.label(space.project)}</span> : null}
      </div>
      {addon ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => go("edit")}>
            <FilePenLineIcon />
            {local ? gt`Edit add-on` : gt`Customize a copy`}
          </Button>
          {addon.kind === "skill" && studio ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                close();
                studio(null, {
                  name: toSkillName(addon.name),
                  description: addon.description,
                  instructions: addon.content,
                });
              }}
            >
              <BookPlusIcon />
              {gt`Save to Skills`}
            </Button>
          ) : null}
          <Button size="sm" variant="outline" onClick={() => go("publish")}>
            <Share2Icon />
            {gt`Share`}
          </Button>
          {item.shared?.canUnlist && sharing.writable ? (
            <Button
              size="sm"
              variant="ghost-destructive"
              onClick={() => go("unlist")}
            >{gt`Unlist add-on`}</Button>
          ) : null}
          {local ? (
            <Button size="sm" variant="ghost-destructive" onClick={() => go("forget")}>
              <Trash2Icon />
              {gt`Remove from library`}
            </Button>
          ) : null}
        </div>
      ) : null}
      {addon?.kind === "skill" && !studio ? (
        <p className="text-xs text-muted-foreground">
          {space.connecting
            ? gt`Loading…`
            : gt`Skill Manager needs an accessible chat in the project’s main checkout.`}
        </p>
      ) : null}
    </Modal>
  );
}
