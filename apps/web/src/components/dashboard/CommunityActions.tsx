import { useState, type ReactNode } from "react";
import { useGT } from "gt-react";
import {
  CheckIcon,
  ClipboardCopyIcon,
  ExternalLinkIcon,
  GlobeIcon,
  PlusIcon,
  SearchIcon,
  ShieldAlertIcon,
} from "lucide-react";
import type { CommunitySource, DashboardAddon } from "@t3tools/contracts";
import { Button } from "../ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { Checkbox } from "../ui/checkbox";
import { toastManager } from "../ui/toast";
import type { Space } from "./useDashboard";
import { type Portable } from "./catalog";
import { EntryIcon, Modal } from "./parts";
import {
  GALLERY_WEB,
  issueUrl,
  pinnedLink,
  publicDraft,
  publicRisk,
  normalizedAddon,
} from "./community.logic";
import { normalizeSearchText } from "../../lib/utils";

export function ExternalGalleryLink({
  url,
  children,
  primary = false,
  opened,
}: {
  url: string;
  children: ReactNode;
  primary?: boolean;
  opened?: () => void;
}) {
  const gt = useGT();
  const fail = () =>
    toastManager.add({ type: "error", title: gt`Couldn’t open this link. Try copying it.` });
  return (
    <Button
      size="sm"
      variant={primary ? "default" : "outline"}
      render={
        <a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" />
      }
      onClick={(event) => {
        if (window.desktopBridge) {
          event.preventDefault();
          void window.desktopBridge.openExternal(url).then((ok) => {
            if (ok) opened?.();
            else fail();
          }, fail);
        } else opened?.();
      }}
    >
      {children}
      <ExternalLinkIcon aria-hidden />
    </Button>
  );
}

export function SourceLink({ source }: { source: CommunitySource }) {
  const gt = useGT();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{gt`Community source`}</p>
        <p className="truncate text-sm font-medium" dir="ltr">
          {source.channel === "gallery" && source.publisherId === 1
            ? gt`Gallery team`
            : "@" + source.publisher}{" "}
          · #{source.number}
        </p>
      </div>
      {source.channel === "gallery" ? (
        <ExternalGalleryLink url={pinnedLink(source)}>{gt`Open listing`}</ExternalGalleryLink>
      ) : (
        <ExternalGalleryLink
          url={issueUrl(source.number)}
        >{gt`Open on GitHub`}</ExternalGalleryLink>
      )}
    </div>
  );
}

export function ChoosePublicAddon({ space }: { space: Space }) {
  const gt = useGT();
  const [term, setTerm] = useState("");
  const normalized = normalizeSearchText(term.trim());
  const items = space.catalog.local.filter((item) =>
    normalizeSearchText(item.name + " " + item.description).includes(normalized),
  );
  return (
    <Modal
      title={gt`Share with the community`}
      description={gt`Choose an add-on from your library or write a new one. You’ll review the text before sharing.`}
      icon={<GlobeIcon className="size-5 shrink-0 text-primary" />}
      close={() => space.show(null)}
      footer={
        <>
          <Button variant="outline" onClick={() => space.show(null)}>{gt`Cancel`}</Button>
          <Button onClick={() => space.show({ mode: "new-public" })}>
            <PlusIcon />
            {gt`New add-on`}
          </Button>
        </>
      }
    >
      {space.catalog.local.length > 0 ? (
        <>
          <div className="relative">
            <InputGroup>
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                placeholder={gt`Search my library`}
                aria-label={gt`Search my library`}
                value={term}
                onChange={(e) => setTerm(e.target.value)}
              />
            </InputGroup>
          </div>
          <div className="divide-y rounded-lg border">
            {items.map((item) => (
              <button
                type="button"
                key={item.id}
                aria-label={item.name}
                className="flex w-full cursor-pointer items-center gap-3 p-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                onClick={() => space.show({ mode: "public", entry: item })}
              >
                <EntryIcon item={item} />
                <span className="min-w-0">
                  <span className="block truncate font-medium" dir="auto">
                    {item.name}
                  </span>
                  <span
                    className="mt-1 line-clamp-2 text-xs break-words text-muted-foreground"
                    dir="auto"
                  >
                    {item.description}
                  </span>
                </span>
              </button>
            ))}
            {!items.length ? (
              <p className="p-4 text-muted-foreground">{gt`No matching add-ons`}</p>
            ) : null}
          </div>
        </>
      ) : (
        <p className="rounded-lg border bg-muted/30 p-4 leading-relaxed text-muted-foreground">{gt`Your library is empty. Create a skill or checklist, or add one from Skill Manager.`}</p>
      )}
    </Modal>
  );
}

export function AddonText({ addon }: { addon: DashboardAddon }) {
  return (
    <div className="space-y-2.5">
      <p className="whitespace-pre-wrap break-words" dir="auto">
        {addon.description}
      </p>
      {addon.kind === "checklist" ? (
        <ol className="list-decimal space-y-2 rounded-lg border bg-muted/35 py-3 pr-3 pl-8">
          {addon.content.split(/\r?\n/).map((step, i) =>
            step.trim() ? (
              <li key={JSON.stringify([step, i])} className="break-words" dir="auto">
                {step}
              </li>
            ) : null,
          )}
        </ol>
      ) : (
        <pre
          dir="auto"
          className="rounded-lg border bg-muted/35 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words"
        >
          {addon.content}
        </pre>
      )}
    </div>
  );
}

export function CommunityPublish({
  space,
  item,
  back,
}: {
  space: Space;
  item: Portable;
  back: () => void;
}) {
  const gt = useGT();
  const [consent, setConsent] = useState(false);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const [opened, setOpened] = useState(false);
  const addon = normalizedAddon(item.addon);
  const issue = publicRisk(addon);
  const draft = publicDraft(addon);
  const close = () => space.show(null);
  const ready = consent && !issue;
  const copy = async () => {
    if (!ready) return;
    try {
      await navigator.clipboard.writeText(draft.body);
      setCopied(true);
    } catch {
      setManual(true);
    }
  };
  return (
    <Modal
      title={gt`Review public listing`}
      description={addon.name}
      close={close}
      icon={<EntryIcon item={item} large />}
      footer={
        <>
          <Button variant="ghost" onClick={opened ? close : back}>
            {opened ? gt`Done` : gt`Back`}
          </Button>
          {ready ? (
            <Button variant="outline" size="sm" onClick={copy}>
              {copied ? <CheckIcon /> : <ClipboardCopyIcon />}
              {copied ? gt`Copied` : gt`Copy listing`}
            </Button>
          ) : null}
          {opened ? (
            <Button
              onClick={() => {
                close();
                space.visit("community");
              }}
            >{gt`View community`}</Button>
          ) : ready && (!draft.paste || copied || manual) ? (
            <ExternalGalleryLink
              primary
              url={draft.href}
              opened={() => setOpened(true)}
            >{gt`Open GitHub draft`}</ExternalGalleryLink>
          ) : (
            <Button disabled>{gt`Open GitHub draft`}</Button>
          )}
        </>
      }
    >
      <div className="space-y-1 rounded-lg border border-primary/20 bg-primary/5 p-3 leading-relaxed">
        <div className="flex items-center gap-2 font-medium">
          <GlobeIcon className="size-4 shrink-0 text-primary" />
          {gt`Public on GitHub`}
        </div>
        <p className="break-all text-xs text-muted-foreground">{GALLERY_WEB}</p>
        <p className="text-xs leading-relaxed">{gt`Anyone can read, copy and adapt the following text. GitHub shows your username and may retain edits. Closing a listing won’t erase saved copies.`}</p>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">
          {addon.kind === "skill" ? gt`Skill` : gt`Checklist`}
        </p>
        <h3 className="break-words text-base font-medium" dir="auto">
          {addon.name}
        </h3>
        <AddonText addon={addon} />
      </div>
      {issue ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border p-3 text-destructive-foreground"
        >
          <ShieldAlertIcon className="mt-0.5 size-4 shrink-0" />
          {issue === "secret"
            ? gt`This may include a credential. Remove it before sharing.`
            : issue === "path"
              ? gt`Replace private home-directory paths with placeholders before sharing.`
              : gt`Shorten this add-on to fit a GitHub listing.`}
        </div>
      ) : (
        <>
          <label className="flex cursor-pointer items-start gap-2 leading-relaxed">
            <Checkbox
              className="mt-0.5"
              checked={consent}
              aria-label={gt`Confirm public sharing`}
              onCheckedChange={(checked) => {
                setConsent(checked === true);
                setManual(false);
                setCopied(false);
              }}
            />
            {gt`I have permission to share this text publicly and have removed sensitive information.`}
          </label>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {draft.paste
              ? gt`This listing is long. Copy the listing, open the draft and paste the entire body on GitHub. Submit it there to publish.`
              : gt`Opening the draft sends this text to GitHub in the URL. It may appear in browser history. Submit the issue on GitHub to publish.`}
          </p>
          {manual && ready ? (
            <textarea
              aria-label={gt`Copy listing`}
              className="h-28 w-full rounded-lg border p-2 font-mono text-xs"
              value={draft.body}
              readOnly
              onFocus={(e) => e.target.select()}
            />
          ) : null}
          {opened ? (
            <p
              role="status"
              className="rounded-lg bg-muted p-3 text-sm"
            >{gt`Finish on GitHub, then refresh Community or paste the issue link to check your listing.`}</p>
          ) : null}
        </>
      )}
    </Modal>
  );
}
