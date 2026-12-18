import { useEffect, useRef, useState } from "react";
import type { CommunityListing } from "@t3tools/contracts";
import { useGT } from "gt-react";
import {
  CopyIcon,
  CheckIcon,
  LoaderCircleIcon,
  PlusIcon,
  ShieldAlertIcon,
  EyeOffIcon,
  EyeIcon,
} from "lucide-react";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { EntryIcon, Modal } from "./parts";
import { portable } from "./catalog";
import { sameAddon } from "./dashboard.logic";
import { isPublisher, requireCreator } from "./publicGallery";
import {
  CommunityError,
  isCommunityError,
  resolveListing,
  manageCommunity,
} from "./communityClient";
import { pinnedLink } from "./community.logic";
import { AddonText, SourceLink } from "./CommunityActions";
import type { Space } from "./useDashboard";

export function CommunityFailure({
  failure,
  github = false,
}: {
  failure: unknown;
  github?: boolean;
}) {
  const gt = useGT();
  const code = isCommunityError(failure) ? failure.code : "unavailable";
  const message = {
    changed: gt`This listing changed. Review its latest version before adding it.`,
    missing: gt`This listing is closed, missing or invalid. Installed copies stay on your device.`,
    rate: github
      ? gt`GitHub’s public request limit was reached. Try again later.`
      : gt`The gallery’s contribution limit was reached. Try again later.`,
    invalid: gt`The gallery returned data that T3 couldn’t verify.`,
    storage: gt`Allow local storage to save your publishing key.`,
    duplicate: gt`This add-on is already public. Search for its name to share the existing link.`,
    denied: gt`The gallery declined this request. Check the listing and creator profile.`,
    full: gt`The gallery is full. Try again later.`,
    private: gt`Check the text and length of this add-on.`,
    unavailable: github
      ? gt`Couldn’t reach GitHub. Check your connection and try again.`
      : gt`Couldn’t reach the gallery. Check your connection and try again.`,
  };
  return (
    <p role="alert" className="text-sm leading-relaxed break-words text-destructive-foreground">
      {message[code]}
    </p>
  );
}

export function CommunityPreview({
  space,
  listing,
  close,
  hidden,
  toggleHidden,
  refresh,
}: {
  space: Space;
  listing: CommunityListing;
  close: () => void;
  hidden: boolean;
  toggleHidden: () => void;
  refresh: () => void;
}) {
  const gt = useGT();
  const { source, addon } = listing;
  const item = portable(source.id, "file", addon);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const request = useRef<AbortController | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Cancel the outstanding gallery request when this preview closes.
  useEffect(() => () => request.current?.abort(), []);
  const existing = space.state.library.find((i) => sameAddon(i.addon, addon));
  const position = space.board.cards.findIndex((card) => card.id === existing?.id);
  const changed =
    !existing &&
    space.state.library.some(
      (i) => i.source?.number === source.number && i.source.channel === source.channel,
    );
  const mine = isPublisher(space.key, source);
  const [confirming, setConfirming] = useState(false);
  const [managing, setManaging] = useState(false);
  const [reported, setReported] = useState(false);
  const manage = async () => {
    if (!confirming || managing || pending) return;
    setManaging(true);
    setFailure(null);
    try {
      await manageCommunity(source, mine ? "unlist" : "report", requireCreator(space.key));
      if (mine) {
        toastManager.add({ type: "success", title: gt`Add-on unlisted` });
        close();
        refresh();
      } else {
        setReported(true);
        setConfirming(false);
      }
    } catch (e) {
      setFailure(e);
    } finally {
      setManaging(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pinnedLink(source));
      setCopied(true);
    } catch {
      setManual(true);
    }
  };
  const cancel = () => {
    if (managing) return;
    request.current?.abort();
    close();
  };
  const install = async () => {
    if (request.current || hidden || confirming) return;
    if (position >= 0) {
      close();
      space.visit("dashboard", position);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setFailure(null);
    try {
      const current = await resolveListing(source, controller.signal);
      if (controller.signal.aborted) return;
      if (!sameAddon(current.addon, addon)) throw new CommunityError({ code: "changed" });
      if (space.saveCopy(addon, "import", current.source)) {
        toastManager.add({
          type: "success",
          title: gt`Added to dashboard`,
          description: space.title,
        });
        close();
        space.visit("dashboard", space.board.cards.length);
      }
    } catch (e) {
      if (!controller.signal.aborted) setFailure(e);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  };
  return (
    <Modal
      title={addon.name}
      description={(addon.kind === "skill" ? gt`Skill` : gt`Checklist`) + " · " + space.title}
      icon={<EntryIcon item={item} large />}
      close={cancel}
      footer={
        <>
          <Button variant="ghost" onClick={cancel}>
            {pending ? gt`Cancel` : gt`Close`}
          </Button>
          <Button variant="outline" onClick={copy}>
            {copied ? <CheckIcon /> : <CopyIcon />}
            {copied ? gt`Copied` : gt`Copy link`}
          </Button>
          {isCommunityError(failure) &&
          (failure.code === "changed" || failure.code === "missing") ? (
            <Button
              onClick={() => {
                close();
                refresh();
              }}
            >{gt`Refresh`}</Button>
          ) : !hidden ? (
            <Button onClick={install} disabled={pending || confirming}>
              {pending ? (
                <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" />
              ) : position >= 0 ? (
                <CheckIcon />
              ) : (
                <PlusIcon />
              )}
              {pending
                ? gt`Checking listing…`
                : position >= 0
                  ? gt`View on dashboard`
                  : changed
                    ? gt`Add as a new copy`
                    : gt`Add to dashboard`}
            </Button>
          ) : null}
        </>
      }
    >
      <SourceLink source={source} />
      {manual ? (
        <input
          readOnly
          aria-label={gt`Copy link`}
          value={pinnedLink(source)}
          className="w-full rounded-lg border px-2 py-1 text-xs"
          onFocus={(e) => e.target.select()}
        />
      ) : null}
      <div className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <ShieldAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" />
        {gt`Review community instructions before use. Installing saves text only. Nothing runs automatically.`}
      </div>
      <AddonText addon={addon} />
      {changed ? (
        <p className="rounded-lg border bg-muted/35 p-3 text-sm">{gt`You have a different copy of this listing. Your edits and checklist progress will be kept.`}</p>
      ) : null}
      {failure !== null ? (
        <CommunityFailure failure={failure} github={source.channel !== "gallery"} />
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        {source.channel === "gallery" ? (
          reported ? (
            <p
              role="status"
              className="text-xs text-muted-foreground"
            >{gt`Report sent for review.`}</p>
          ) : confirming ? (
            <div className="w-full space-y-3">
              <p className="text-sm">
                {mine
                  ? gt`Remove this listing for everyone? Installed copies will keep working.`
                  : gt`Send this listing to the gallery maintainer for review?`}
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  size="sm"
                  disabled={managing}
                  variant="outline"
                  onClick={() => setConfirming(false)}
                >{gt`Cancel`}</Button>
                <Button
                  size="sm"
                  disabled={managing}
                  variant={mine ? "destructive" : "default"}
                  onClick={manage}
                >
                  {mine ? gt`Confirm unlisting` : gt`Send report`}
                </Button>
              </div>
            </div>
          ) : (
            <Button
              size="xs"
              disabled={pending || confirming}
              variant={mine ? "ghost-destructive" : "ghost-muted"}
              onClick={() => {
                setFailure(null);
                setConfirming(true);
              }}
            >
              {mine ? gt`Unlist my add-on` : gt`Report this listing`}
            </Button>
          )
        ) : (
          <p className="max-w-80 text-xs leading-relaxed text-muted-foreground">{gt`Open the issue on GitHub to report it, edit your listing or close it to unlist.`}</p>
        )}
        <Button
          variant="ghost-muted"
          size="xs"
          disabled={pending || confirming}
          onClick={() => {
            toggleHidden();
            close();
          }}
        >
          {hidden ? <EyeIcon /> : <EyeOffIcon />}
          {hidden ? gt`Show creator` : gt`Hide creator`}
        </Button>
      </div>
    </Modal>
  );
}
