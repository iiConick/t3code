import { useEffect, useRef, useState } from "react";
import { useGT } from "gt-react";
import * as Schema from "effect/Schema";
import {
  CommunityNumber,
  type CommunityListing,
  type CommunitySummary,
  type DashboardAddon,
} from "@t3tools/contracts";
import {
  ArrowRightIcon,
  CheckIcon,
  EyeOffIcon,
  GlobeIcon,
  LoaderCircleIcon,
  RefreshCwIcon,
  SearchIcon,
  SearchXIcon,
  UploadIcon,
} from "lucide-react";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { normalizeSearchText } from "../../lib/utils";
import { Button } from "../ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { BoardPicker } from "./DashboardPickers";
import { communityBadge } from "./catalog";
import { sameAddon } from "./dashboard.logic";
import { EntryIcon } from "./parts";
import { ExternalGalleryLink } from "./CommunityActions";
import { CommunityFailure, CommunityPreview } from "./CommunityPreview";
import { localCreatorId } from "./publicGallery";
import {
  GALLERY_WEB,
  PUBLIC_SITE,
  galleryLink,
  listingId,
  type Channel,
  type GalleryLink,
} from "./community.logic";
import {
  CommunityError,
  PAGE_SIZE,
  fetchCommunity,
  includesInstructions,
  mergePages,
  resolveListing,
  type PublicPage,
} from "./communityClient";
import type { Space } from "./useDashboard";

const hiddenCreators = Schema.Array(CommunityNumber);
type Category = "all" | "skill" | "checklist" | "installed" | "hidden" | "mine";
type Feed = PublicPage & { page: number; busy: boolean; failure: unknown };
function usePublicFeed(channel: Channel) {
  const [query, setQuery] = useState({ page: 1 });
  const [feed, setFeed] = useState<Feed>({
    entries: [],
    more: false,
    page: 0,
    busy: true,
    failure: null,
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Request one public page only while the community tab is visible and ignore superseded requests.
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void fetchCommunity(query.page, signal, channel).then(
      (result) => {
        if (!signal.aborted)
          setFeed((previous) => ({
            entries:
              query.page === 1 ? result.entries : mergePages(previous.entries, result.entries),
            more: result.more,
            page: query.page,
            busy: false,
            failure: null,
          }));
      },
      (failure) => {
        if (!signal.aborted) setFeed((previous) => ({ ...previous, busy: false, failure }));
      },
    );
    return () => controller.abort();
  }, [query, channel]);
  function request(page: number) {
    setFeed((previous) => ({ ...previous, busy: true, failure: null }));
    setQuery({ page });
  }
  return { ...feed, refresh: () => request(1), next: () => request(feed.page + 1) };
}

export function CommunityGallery({ space }: { space: Space }) {
  const [channel, setChannel] = useState<Channel>("gallery");
  return (
    <BrowseGallery
      key={channel}
      space={space}
      channel={channel}
      switchFeed={() => setChannel(channel === "gallery" ? "github" : "gallery")}
    />
  );
}
function sameSummary(a: CommunitySummary["addon"], b: DashboardAddon) {
  return a.name === b.name && a.description === b.description && a.kind === b.kind;
}
function installedCopy(entry: CommunitySummary, copy: DashboardAddon) {
  if (includesInstructions(entry)) return sameAddon(copy, entry.addon);
  const { source, addon } = entry;
  return (
    sameSummary(addon, copy) &&
    listingId(source.number, source.publisherId, copy, "gallery") === source.id
  );
}

function BrowseGallery({
  space,
  channel,
  switchFeed,
}: {
  space: Space;
  channel: Channel;
  switchFeed: () => void;
}) {
  const gt = useGT();
  const hosted = channel === "gallery";
  const feed = usePublicFeed(channel);
  const myId = localCreatorId(space.key);
  const [hiddenGh, setHiddenGh] = useLocalStorage(
    space.key + ":hidden-creators",
    [],
    hiddenCreators,
  );
  const [hiddenSite, setHiddenSite] = useLocalStorage(
    space.key + ":gallery-hidden-creators",
    [],
    hiddenCreators,
  );
  const hidden = hosted ? hiddenSite : hiddenGh;
  const setHidden = hosted ? setHiddenSite : setHiddenGh;
  const [category, setCategory] = useState<Category>("all");
  const [term, setTerm] = useState("");
  const [preview, setPreview] = useState<CommunityListing | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [failure, setFailure] = useState<unknown>(null);
  const direct = useRef<AbortController | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Cancel the outstanding listing request when this gallery closes.
  useEffect(() => () => direct.current?.abort(), []);
  const filters = [
    { key: "all", name: gt`All` },
    { key: "skill", name: gt`Skills` },
    { key: "checklist", name: gt`Checklists` },
    { key: "installed", name: gt`Installed` },
    { key: "mine", name: gt`Mine` },
    { key: "hidden", name: gt`Hidden` },
  ] as const;
  const link = galleryLink(term, channel);
  const isLink = !!link || /^(?:https?:|#\d)/i.test(term.trim());
  const needle = normalizeSearchText(term.trim());
  const isHidden = (entry: CommunitySummary) =>
    (entry.source.channel === "gallery" ? hiddenSite : hiddenGh).includes(entry.source.publisherId);
  const catalog = feed.entries.map((entry) => ({
    entry,
    installed: space.state.library.some((item) => installedCopy(entry, item.addon)),
    search: normalizeSearchText(
      [entry.addon.name, entry.addon.description, "@" + entry.source.publisher].join(" "),
    ),
  }));
  const items = catalog
    .filter(({ entry }) => isHidden(entry) === (category === "hidden"))
    .filter(
      ({ entry: { source, addon }, installed, search }) =>
        (category === "all" ||
          category === "hidden" ||
          category === addon.kind ||
          (category === "mine" && source.channel === "gallery" && source.publisherId === myId) ||
          (category === "installed" && installed)) &&
        (!needle || isLink || search.includes(needle)),
    );
  const reset = (text: string) => {
    direct.current?.abort();
    direct.current = null;
    setOpening(null);
    setShown(PAGE_SIZE);
    setFailure(null);
    setTerm(text);
  };
  const openLink = async (target: GalleryLink | null, card?: CommunitySummary) => {
    if (!target || direct.current) return;
    const controller = new AbortController();
    direct.current = controller;
    setOpening(card?.source.id ?? "link");
    setFailure(null);
    try {
      const record = await resolveListing(target, controller.signal);
      if (card && !sameSummary(card.addon, record.addon))
        throw new CommunityError({ code: "changed" });
      if (!controller.signal.aborted) setPreview(record);
    } catch (e) {
      if (!controller.signal.aborted) setFailure(e);
    } finally {
      if (!controller.signal.aborted) {
        direct.current = null;
        setOpening(null);
      }
    }
  };
  const refresh = () => {
    reset(isLink ? "" : term);
    feed.refresh();
  };
  const clear = () => {
    reset("");
    setCategory("all");
  };
  const toggleHidden = (entry: CommunityListing) => {
    const creator = entry.source.publisherId;
    const list = entry.source.channel === "gallery" ? hiddenSite : hiddenGh;
    const next = list.includes(creator) ? list.filter((id) => id !== creator) : [...list, creator];
    if (entry.source.channel === "gallery") setHiddenSite(next);
    else setHiddenGh(next);
    if (!next.length) setCategory("all");
  };
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">
            {hosted ? gt`Community` : gt`Listings on GitHub`}
          </h1>
          <p className="text-sm text-muted-foreground">{gt`Free skills and checklists from people using this fork.`}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={feed.busy} onClick={refresh}>
            <RefreshCwIcon className={feed.busy ? "animate-spin motion-reduce:animate-none" : ""} />
            {gt`Refresh`}
          </Button>
          <Button
            size="sm"
            disabled={opening !== null}
            onClick={() => space.show({ mode: "choose-public" })}
          >
            <UploadIcon />
            {gt`Share add-on`}
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <form
          className="flex min-w-0 flex-1 basis-60 flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void openLink(link);
          }}
        >
          <div className="relative min-w-44 flex-1">
            <InputGroup>
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                aria-label={gt`Search community`}
                placeholder={gt`Search by name, creator or paste a link`}
                autoComplete="off"
                value={term}
                onChange={(e) => reset(e.target.value)}
              />
            </InputGroup>
          </div>
          {isLink ? (
            <Button type="submit" size="sm" disabled={!link || opening !== null}>
              {opening === "link" ? (
                <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" />
              ) : (
                <ArrowRightIcon />
              )}
              {gt`Open listing`}
            </Button>
          ) : null}
        </form>
        <div className="min-w-0 max-w-full @2xl:max-w-52">
          <BoardPicker space={space} />
        </div>
      </div>
      {isLink && !link ? (
        <p
          role="alert"
          className="text-sm text-muted-foreground"
        >{gt`Use a gallery link or a listing number like #1.`}</p>
      ) : null}
      {failure !== null ? (
        <CommunityFailure failure={failure} github={link ? link.channel !== "gallery" : !hosted} />
      ) : null}
      <div
        className="flex flex-wrap items-center gap-x-1 gap-y-2 border-b pb-4 pointer-coarse:gap-y-4"
        role="group"
        aria-label={gt`Filter add-ons`}
      >
        {filters.map(({ key, name }) =>
          (key === "mine" && !hosted) || (key === "hidden" && !hidden.length) ? null : (
            <Button
              size="compact"
              key={key}
              aria-pressed={key === category}
              variant={key === category ? "secondary" : "ghost-muted"}
              onClick={() => {
                reset(term);
                setCategory(key);
              }}
            >
              {key === "hidden" ? <EyeOffIcon /> : null}
              {name}
            </Button>
          ),
        )}
        {category === "hidden" ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setHidden([]);
              clear();
            }}
          >{gt`Show all creators`}</Button>
        ) : null}
      </div>
      {feed.failure !== null ? <CommunityFailure failure={feed.failure} github={!hosted} /> : null}
      {items.length ? (
        <section
          aria-label={gt`Community`}
          className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @4xl:grid-cols-3"
          aria-busy={feed.busy}
        >
          {(hosted ? items.slice(0, shown) : items).map(({ entry, installed }) => (
            <ListingCard
              key={entry.source.id}
              listing={entry}
              installed={installed}
              pending={opening !== null}
              loading={opening === entry.source.id}
              open={() => {
                if (includesInstructions(entry)) setPreview(entry);
                else void openLink(entry.source, entry);
              }}
            />
          ))}
        </section>
      ) : feed.busy || feed.failure !== null ? null : (
        <div className="flex flex-col items-center gap-3 py-10 text-center text-sm text-muted-foreground">
          <SearchXIcon className="size-6" />
          {needle || category !== "all"
            ? gt`No matching add-ons`
            : gt`No public add-ons to show yet.`}
          {needle || category !== "all" ? (
            <Button size="sm" variant="outline" onClick={clear}>{gt`Browse all`}</Button>
          ) : null}
        </div>
      )}
      {feed.busy ? (
        <div
          role="status"
          className="flex items-center justify-center gap-2 text-sm text-muted-foreground"
        >
          <LoaderCircleIcon className="size-4 animate-spin motion-reduce:animate-none" />
          {gt`Loading…`}
        </div>
      ) : hosted && items.length > shown ? (
        <div className="flex justify-center">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShown((n) => n + PAGE_SIZE)}
          >{gt`Load more`}</Button>
        </div>
      ) : feed.more ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="text-xs text-muted-foreground">{gt`Filters apply to loaded listings.`}</span>
          <Button size="sm" variant="outline" onClick={feed.next}>{gt`Load more`}</Button>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <div className="flex min-w-0 flex-1 basis-60 items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <GlobeIcon className="mt-0.5 size-4 shrink-0" />
          <span>
            {hosted
              ? gt`Community add-ons are public. No sign-in is needed. Review each add-on before use.`
              : gt`Public listings come from GitHub. No sign-in is needed to install. Review each add-on before use.`}
          </span>
        </div>
        <Button variant="ghost-muted" size="sm" onClick={switchFeed}>
          {hosted ? gt`Show GitHub listings` : gt`Back to gallery`}
        </Button>
        {hosted ? (
          <ExternalGalleryLink url={PUBLIC_SITE}>{gt`Open public gallery`}</ExternalGalleryLink>
        ) : (
          <ExternalGalleryLink
            url={GALLERY_WEB + "/issues"}
          >{gt`Listings on GitHub`}</ExternalGalleryLink>
        )}
      </div>
      {preview ? (
        <CommunityPreview
          key={preview.source.id}
          space={space}
          listing={preview}
          hidden={isHidden(preview)}
          toggleHidden={() => toggleHidden(preview)}
          close={() => setPreview(null)}
          refresh={refresh}
        />
      ) : null}
    </>
  );
}

function ListingCard({
  listing,
  installed,
  pending,
  loading,
  open,
}: {
  listing: CommunitySummary;
  loading: boolean;
  installed: boolean;
  pending: boolean;
  open: () => void;
}) {
  const gt = useGT();
  const { source, addon } = listing;
  return (
    <article
      aria-label={addon.name}
      className="group flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 shadow-xs/5 transition-colors hover:border-foreground/25"
    >
      <button
        type="button"
        aria-label={addon.name}
        disabled={pending}
        className="-m-1 flex min-w-0 flex-1 cursor-pointer flex-col gap-3 rounded-lg p-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        onClick={open}
      >
        <div className="flex w-full min-w-0 items-center gap-3">
          <EntryIcon item={communityBadge(listing)} large />
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold" dir="auto">
              {addon.name}
            </h2>
            <span className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
              {addon.kind === "skill" ? gt`Skill` : gt`Checklist`}
              {installed ? (
                <span className="inline-flex items-center gap-1 text-success">
                  <CheckIcon className="size-3" />
                  {gt`Installed`}
                </span>
              ) : null}
            </span>
          </div>
        </div>
        <p
          dir="auto"
          className="line-clamp-3 text-sm leading-relaxed break-words text-muted-foreground"
        >
          {addon.description}
        </p>
      </button>
      <div className="mt-auto flex items-center justify-between gap-2">
        <span className="truncate text-xs text-muted-foreground" dir="ltr">
          {source.channel === "gallery" && source.publisherId === 1
            ? gt`Gallery team`
            : "@" + source.publisher}{" "}
          · #{source.number}
        </span>
        <Button size="xs" variant="outline" disabled={pending} onClick={open}>
          {installed ? gt`Details` : gt`Review`}
          {loading ? (
            <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" />
          ) : (
            <ArrowRightIcon />
          )}
        </Button>
      </div>
    </article>
  );
}
