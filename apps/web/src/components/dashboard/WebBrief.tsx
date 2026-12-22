import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { useGT, useMessages } from "gt-react";
import { useState, type ReactNode } from "react";
import {
  ArrowRightIcon,
  BookOpenIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  Clock3Icon,
  EllipsisIcon,
  EyeOffIcon,
  LightbulbIcon,
  MessageCircleIcon,
  PauseIcon,
  PinIcon,
  Trash2Icon,
  PlayIcon,
  RadioIcon,
  RefreshCwIcon,
  TelescopeIcon,
} from "lucide-react";
import { useClientSettings } from "../../hooks/useSettings";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { cn } from "../../lib/utils";
import { scheduleLabel } from "../settings/scheduledTasksSettings.logic";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  Menu,
  MenuTrigger,
  MenuPopup,
  MenuItem,
  MenuSearchInput,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
} from "../ui/menu";
import { ExternalGalleryLink } from "./CommunityActions";
import { Modal } from "./parts";
import {
  publicTopic,
  publicTopics,
  rankedThemes,
  themeFor,
  reportsSinceCheck,
  matchRelease,
  nextCheck,
  type BriefLink,
  type FeedKind,
  type PublicFeed,
  type Theme,
} from "./publicBrief.logic";
import {
  useBriefBoard,
  usePublicFeed,
  type FeedStatus,
  type Timing,
  type PublicWatch,
} from "./usePublicFeed";

function useThemes(): Record<Theme, { label: string; action: string }> {
  const gt = useGT();
  return {
    styles: {
      label: gt`Design tokens and styles`,
      action: gt`Compare a color, type style and spacing value before and after syncing.`,
    },
    geometry: {
      label: gt`Meshes and geometry`,
      action: gt`Compare the mesh before and after applying a modifier to a copy.`,
    },
    rendering: {
      label: gt`Rendering and materials`,
      action: gt`Use one material in a new scene and compare the preview with the render.`,
    },
    routes: {
      label: gt`Maps and directions`,
      action: gt`Try a familiar route offline and check each turn against the saved map.`,
    },
    recording: {
      label: gt`Recording and playback`,
      action: gt`Compare a short recording with an export at the same sample rate.`,
    },
    applications: {
      label: gt`Applications and interviews`,
      action: gt`Compare a résumé with the job description and flag missing examples.`,
    },
    capacity: {
      label: gt`Model capacity`,
      action: gt`Offer a fallback model and keep the draft when a request stalls.`,
    },
    usage: {
      label: gt`Usage and limits`,
      action: gt`Show the cost of the last run beside the remaining allowance.`,
    },
    history: {
      label: gt`Context and history`,
      action: gt`Save a short handoff and check what survives a restart.`,
    },
    access: {
      label: gt`Access and permissions`,
      action: gt`Show which permission is missing and offer a targeted retry.`,
    },
    connection: {
      label: gt`Connection failures`,
      action: gt`Reconnect during a long task and check for missing or repeated replies.`,
    },
    speed: {
      label: gt`Slow responses`,
      action: gt`Time the same task in an empty workspace and a busy one.`,
    },
    stability: {
      label: gt`Crashes and freezes`,
      action: gt`Recover unfinished work and offer a safe restart from the last step.`,
    },
    install: {
      label: gt`Setup and updates`,
      action: gt`Test a clean install and an upgrade with the same settings.`,
    },
    build: {
      label: gt`Build failures`,
      action: gt`Surface the first failing step with one way to reproduce it.`,
    },
    files: {
      label: gt`Working with files`,
      action: gt`Preview the exact path and confirm the file survived a round trip.`,
    },
    display: {
      label: gt`Interface problems`,
      action: gt`Check the same flow with a small window, keyboard, and increased zoom.`,
    },
    tools: {
      label: gt`Tool integration`,
      action: gt`Show which tool failed and let the user repeat just that step.`,
    },
  };
}

function SourceLink({ item }: { item: BriefLink }) {
  const gt = useGT();
  const issue = /^(.+) (#\d+)$/.exec(item.label);
  return (
    <ExternalGalleryLink url={item.url}>
      <span className="flex min-w-0 max-w-44 gap-1">
        <span className="truncate">
          {issue?.[1] ?? (item.label === "preprint" ? gt`Preprint` : item.label)}
        </span>
        {issue ? <span className="shrink-0">{issue[2]}</span> : null}
      </span>
    </ExternalGalleryLink>
  );
}

type CardProps = {
  status: FeedStatus & { remove?: (() => void) | undefined; pending?: boolean };
  change: (timing: Timing) => void;
  ask: (prompt: string) => void;
};

function WatchFrequency({ timing }: { timing: Timing }) {
  const gt = useGT();
  const messages = useMessages();
  const format = useClientSettings((s) => s.timestampFormat);
  if (!timing.clock) {
    if (timing.minutes === 60) return gt`Hourly`;
    if (timing.minutes === 360) return gt`Every 6 hours`;
    if (timing.minutes === 1440) return gt`Daily`;
  }
  const schedule = timing.clock
    ? ({
        type: "fixed_time",
        timeOfDay: timing.clock,
        ...(timing.weekdays ? { weekdays: timing.weekdays } : {}),
      } as const)
    : ({ type: "interval", everyMs: timing.minutes * 60000 } as const);
  return scheduleLabel(schedule, format, undefined, null, messages);
}

function CardHeader({
  status,
  change,
  icon,
  name,
}: Pick<CardProps, "status" | "change"> & { icon: ReactNode; name: string }) {
  const gt = useGT();
  const { feed, refresh, timing, refreshing, failures, primed } = status;
  const locale = useFormattingLocale();
  const { minutes, paused } = timing;
  const fallback = feed.topic !== status.topic && !status.pending;
  const last = new Date(feed.checked);
  const date = last.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
  const time =
    last.toDateString() === new Date(status.observedAt).toDateString()
      ? last.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })
      : last.toLocaleDateString(locale, { month: "short", day: "numeric" });
  const periods = [
    { minutes: 15, label: gt`Every 15 minutes` },
    { minutes: 60, label: gt`Hourly` },
    { minutes: 360, label: gt`Every 6 hours` },
    { minutes: 1440, label: gt`Daily` },
  ];
  const stale = failures > 0 || fallback || status.observedAt > nextCheck(feed.checked, timing);
  return (
    <div className="flex min-w-0 items-center gap-2">
      {status.remove ? (
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-widget/10 text-widget">
          <PinIcon className="size-4" />
        </span>
      ) : (
        icon
      )}
      <div className="mr-auto min-w-0">
        <h3 className="text-sm leading-snug font-semibold tracking-tight wrap-anywhere">
          {name}
          {fallback ? (
            <span className="ml-1 font-normal text-muted-foreground">· {feed.topic}</span>
          ) : null}
        </h3>
        {status.remove ? (
          <span role="status" className="mt-0.5 block text-xs text-muted-foreground">
            <span className="sr-only">{gt`Watching ${{ topic: status.topic }}`} · </span>
            <WatchFrequency timing={timing} />
          </span>
        ) : null}
      </div>
      <span
        className={cn(
          "flex shrink-0 items-center gap-1.5 text-xs tabular-nums",
          stale && !paused ? "text-warning-foreground" : "text-muted-foreground",
        )}
      >
        {paused ? (
          <PauseIcon className="size-3" aria-label={gt`Paused`} />
        ) : (
          <span
            className={cn(
              "size-1.5 rounded-full",
              refreshing || primed ? "bg-muted-foreground" : stale ? "bg-warning" : "bg-success",
            )}
          />
        )}
        {status.pending ? (
          <span>
            {paused ? gt`Paused` : failures && !refreshing ? gt`Retrying…` : gt`Checking…`}
          </span>
        ) : (
          <Tooltip>
            <TooltipTrigger render={<time dateTime={last.toISOString()} />}>
              {paused
                ? gt`Paused`
                : refreshing
                  ? gt`Checking…`
                  : stale
                    ? gt`Stale · ${{ time }}`
                    : time}
            </TooltipTrigger>
            <TooltipPopup>{gt`Checked ${{ date }}`}</TooltipPopup>
          </Tooltip>
        )}
      </span>
      <Menu>
        <MenuTrigger
          render={
            <Button
              size="icon-xs"
              variant="ghost-muted"
              aria-label={gt`Options for ${{ name }}`}
              title={gt`Widget options`}
            />
          }
        >
          <EllipsisIcon />
        </MenuTrigger>
        <MenuPopup align="end">
          {!status.pending ? <MenuItem disabled>{gt`Checked ${{ date }}`}</MenuItem> : null}
          <MenuItem disabled={refreshing} onClick={() => void refresh()}>
            <RefreshCwIcon />
            {gt`Refresh now`}
          </MenuItem>
          <MenuSub>
            <MenuSubTrigger>
              <Clock3Icon />
              {gt`Refresh schedule`}
            </MenuSubTrigger>
            <MenuSubPopup>
              {timing.clock || !periods.some((p) => p.minutes === minutes) ? (
                <MenuItem disabled>
                  <WatchFrequency timing={timing} />
                  <CheckIcon className="ml-auto" />
                </MenuItem>
              ) : null}
              {periods.map((p) => (
                <MenuItem
                  key={p.minutes}
                  onClick={() =>
                    change({
                      minutes: p.minutes,
                      paused: !!paused,
                      ...(timing.research ? { research: true } : {}),
                    })
                  }
                >
                  {p.label}
                  {p.minutes === minutes && !timing.clock ? (
                    <CheckIcon className="ml-auto" />
                  ) : null}
                </MenuItem>
              ))}
            </MenuSubPopup>
          </MenuSub>
          <MenuItem onClick={() => change({ ...timing, paused: !paused })}>
            {paused ? <PlayIcon /> : <PauseIcon />}
            {paused ? gt`Resume` : gt`Pause`}
          </MenuItem>
          <MenuSeparator />
          <MenuItem onClick={() => change({ ...timing, hidden: true })}>
            <EyeOffIcon />
            {gt`Hide widget`}
          </MenuItem>
          {status.remove ? (
            <MenuItem variant="destructive" onClick={status.remove}>
              <Trash2Icon />
              {gt`Remove watch`}
            </MenuItem>
          ) : null}
        </MenuPopup>
      </Menu>
    </div>
  );
}

type ReportView = "group" | "all" | "new";
type ReportTab = {
  id: ReportView;
  title: string;
  label: string;
  items: readonly BriefLink[];
};

function PulseCard({ status, ask, change }: CardProps) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const themes = useThemes();
  const { feed } = status;
  const rows = rankedThemes(feed.items, feed.topic);
  const [selected, select] = useState<Theme>();
  const [expanded, expand] = useState<{
    view: ReportView;
    tabs: ReportTab[];
  } | null>(null);
  const row = rows.find((r) => r.theme === selected) ?? rows[0];
  const example =
    row?.reports[0] ?? feed.items.find((item) => themeFor(item.title, feed.topic)) ?? feed.items[0];
  if (!example) return null;
  const theme = row?.theme ?? themeFor(example.title, feed.topic);
  const action = theme
    ? themes[theme].action
    : gt`Try the reported steps in a clean setup and compare the results.`;
  const count = feed.sample;
  const recent = reportsSinceCheck(feed);
  const checked = new Date(feed.checked);
  const previous = new Date(feed.previousCheck ?? feed.checked);
  const time =
    previous.toDateString() === checked.toDateString()
      ? previous.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })
      : previous.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
  const since = gt`Posted since ${{ time }}`;
  const openReports = (view: ReportView) => {
    // A scheduled refresh must not replace the evidence while someone is reading it.
    const tabs: ReportTab[] = [];
    if (row)
      tabs.push({
        id: "group",
        title: themes[row.theme].label,
        label: gt`This group`,
        items: row.reports,
      });
    tabs.push({ id: "all", title: gt`All reports`, label: gt`All reports`, items: feed.items });
    if (recent.length)
      tabs.push({ id: "new", title: since, label: gt`New reports`, items: recent });
    expand({ view, tabs });
  };
  const active = expanded?.tabs.find((tab) => tab.id === expanded.view);
  return (
    <article
      data-brief-card="pulse"
      className="@container flex min-w-0 flex-col gap-3 rounded-2xl border border-widget/20 bg-linear-to-br from-widget/4 via-card to-card p-4 shadow-xs @4xl:p-5"
    >
      <CardHeader
        status={status}
        change={change}
        name={gt`Community pulse`}
        icon={
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-widget/10 text-widget">
            <RadioIcon className="size-4" />
          </span>
        }
      />
      <div className="space-y-1.5">
        <h2 className="text-lg leading-tight font-semibold tracking-tight @md:text-xl">{gt`Where people are getting stuck`}</h2>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <p>
            {count === 1
              ? gt`1 report in the last 7 days`
              : gt`${{ count }} reports in the last 7 days`}{" "}
            · {checked.toLocaleDateString(locale, { month: "short", day: "numeric" })}
          </p>
          {recent.length ? (
            <Button size="xs" variant="outline" onClick={() => openReports("new")}>
              {since} · {recent.length}
              <ChevronRightIcon />
            </Button>
          ) : null}
        </div>
      </div>
      <div
        className={cn("grid items-center gap-3", row && "@2xl:grid-cols-[1.1fr_1fr] @2xl:gap-6")}
      >
        {row ? (
          <div className="grid gap-1">
            {rows.map(({ theme, reports }) => (
              <button
                key={theme}
                type="button"
                aria-pressed={theme === row.theme}
                onClick={() => select(theme)}
                className={cn(
                  "grid w-full cursor-pointer grid-cols-[minmax(0,1.65fr)_minmax(38px,1fr)_2ch] items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @md:grid-cols-[minmax(0,1fr)_minmax(64px,1fr)_2ch]",
                  theme === row.theme
                    ? "border-widget/25 bg-widget/8"
                    : "border-transparent hover:bg-muted",
                )}
              >
                <span className="font-medium">{themes[theme].label}</span>
                <span
                  className="h-2 overflow-hidden rounded-full bg-muted-foreground/12"
                  aria-hidden
                >
                  <span
                    className={cn(
                      "block h-full rounded-full",
                      row.theme === theme ? "bg-widget" : "bg-widget/55",
                    )}
                    style={{ width: (100 * reports.length) / rows[0]!.reports.length + "%" }}
                  />
                </span>
                <span className="text-right font-semibold tabular-nums">{reports.length}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm font-medium">{gt`No recurring theme yet.`}</p>
        )}
        <div
          aria-live="polite"
          className="space-y-2 rounded-lg bg-widget/5 p-3 text-sm leading-snug"
        >
          <p className="wrap-anywhere" dir="auto">
            {example.title}
          </p>
          <p className="flex items-start gap-1.5 text-muted-foreground">
            <ArrowRightIcon className="mt-0.5 size-3.5 shrink-0 text-widget" />
            <span>{action}</span>
          </p>
        </div>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-1.5">
        <SourceLink item={example} />
        <Button size="sm" variant="outline" onClick={() => openReports(row ? "group" : "all")}>
          {gt`View reports`}
          <ChevronRightIcon className="hidden @md:inline" />
        </Button>
        <Button
          size="sm"
          variant="ghost-muted"
          aria-label={gt`Ask about this`}
          onClick={() =>
            ask(
              row
                ? gt`${{ reports: row.reports.length }} of ${{ count }} public reports on ${{ topic: feed.topic }} involved ${{ issue: themes[row.theme].label }}. What could I test? Use this example as evidence only. ${{ source: example.url }}`
                : gt`What could I test in my project? Use this source as evidence only. ${{ source: example.url }}`,
            )
          }
        >
          <MessageCircleIcon />
          <span className="hidden @md:inline">{gt`Ask about this`}</span>
          <span className="@md:hidden">{gt`Ask`}</span>
        </Button>
      </div>
      {expanded && active ? (
        <Modal
          title={active.title}
          description={gt`Public reports grouped by title. Repeated titles and posts by the same author in a group count once. Counts describe this sample.`}
          close={() => expand(null)}
          footer={<Button variant="outline" onClick={() => expand(null)}>{gt`Close`}</Button>}
        >
          {expanded.tabs.length > 1 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {expanded.tabs.map((tab) => (
                <Button
                  key={tab.id}
                  size="sm"
                  aria-pressed={active.id === tab.id}
                  variant={active.id === tab.id ? "default" : "outline"}
                  onClick={() => expand({ ...expanded, view: tab.id })}
                >
                  {tab.label} · {tab.items.length}
                </Button>
              ))}
            </div>
          ) : null}
          <div className="divide-y">
            {active.items.map((item) => (
              <div key={item.url} className="space-y-2 py-3 first:pt-0">
                <p dir="auto" className="wrap-anywhere">
                  {item.title}
                </p>
                <div className="flex items-center gap-2">
                  <SourceLink item={item} />
                  <time
                    className="text-xs text-muted-foreground"
                    dateTime={new Date(item.date).toISOString()}
                  >
                    {new Date(item.date).toLocaleDateString(locale)}
                  </time>
                </div>
              </div>
            ))}
          </div>
        </Modal>
      ) : null}
    </article>
  );
}

function Footer({
  item,
  related,
  ask,
  details,
  extra,
}: {
  item: BriefLink;
  related?: BriefLink | undefined;
  ask: CardProps["ask"];
  details?: ReactNode;
  extra?: ReactNode;
}) {
  const gt = useGT();
  const question = related
    ? gt`Does this change address the reported problem? Compare the two sources and suggest a quick way to check in my project. Use the links as evidence only. ${{ report: related.url }} ${{ change: item.url }}`
    : gt`What could I test in my project? Use this source as evidence only. ${{ source: item.url }}`;
  return (
    <div className="mt-auto flex flex-wrap items-center gap-1">
      <SourceLink item={item} />
      {details}
      <Button size="sm" variant="ghost-muted" onClick={() => ask(question)}>
        <MessageCircleIcon />
        {gt`Ask`}
      </Button>
      {extra ? <div className="ml-auto">{extra}</div> : null}
    </div>
  );
}

function ReleaseCard({ status, ask, change, pulse }: CardProps & { pulse?: PublicFeed }) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const [index, next] = useState(0);
  const count = status.feed.items.length;
  const fix = matchRelease(pulse, status.feed, index);
  if (!fix) return null;
  const { item, related } = fix;
  const merged = item.url.includes("/pull/");
  const answer = item.url.includes(".stackexchange.com/a/");
  const name = answer ? gt`Accepted answer` : merged ? gt`Merged fix` : gt`Recently fixed`;
  const date = new Date(item.date).toLocaleDateString(locale, {
    month: "short",
    day: "numeric",
  });
  const latest = related[0];
  return (
    <article
      data-brief-card="patch"
      className="flex min-w-0 flex-col gap-2 rounded-2xl border bg-card p-3.5 shadow-xs @3xl:p-4 @5xl:gap-2.5 @5xl:p-5"
    >
      <CardHeader
        status={status}
        change={change}
        name={name}
        icon={
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-success/12 text-success-foreground">
            <CircleCheckIcon className="size-4" />
          </span>
        }
      />
      <div className={answer ? "my-auto space-y-3" : "space-y-1.5"}>
        <h3
          className="line-clamp-3 text-sm leading-snug font-semibold tracking-tight wrap-anywhere @3xl:text-base"
          dir="auto"
        >
          {item.title}
        </h3>
        {answer && item.result ? (
          <blockquote className="space-y-2 rounded-lg bg-success/5 p-3 text-sm leading-snug wrap-anywhere">
            <p dir="auto">“{item.result}”</p>
            <time
              className="text-xs text-muted-foreground"
              dateTime={new Date(item.date).toISOString()}
            >
              {date}
            </time>
          </blockquote>
        ) : latest ? (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span>{gt`Related report`}</span>
            <SourceLink item={latest} />
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {item.label} · {date}
          </p>
        )}
      </div>
      <Footer
        item={item}
        related={latest}
        ask={ask}
        extra={
          count > 1 ? (
            <Button
              size="sm"
              variant="ghost-muted"
              aria-label={gt`Next` + " · " + name}
              onClick={() => next((index + 1) % count)}
            >
              {gt`Next`}
              <ArrowRightIcon />
            </Button>
          ) : null
        }
      />
    </article>
  );
}

function useExperiment(item: BriefLink) {
  const gt = useGT();
  const title = item.title;
  if (/instruction files?|hidden text|invisible unicode/i.test(title + " " + (item.result ?? "")))
    return gt`Compare the raw instructions with the preview and check for missing text.`;
  if (
    /\b(?:scrolling|dropped frames|frame[- ](?:rate|count|time))\b/i.test(
      title + " " + (item.result ?? ""),
    )
  )
    return gt`Scroll the same list before and after the change and compare dropped frames.`;
  if (/parallel|multitask|multiple tasks|slowing/i.test(title))
    return gt`Run two small tasks together and compare the time and memory use.`;
  if (/\bperformance\b/i.test(title))
    return gt`Time the same task on the same device with each approach.`;
  if (/\b(?:testing|tests?|mutation)\b/i.test(title))
    return gt`Try it on a recent bug and check whether it catches the original failure.`;
  if (/\b(?:approv\w*|permissions?|process requirements?|instructions?)\b/i.test(title))
    return gt`Give two agents the same checklist and compare which steps they skip.`;
  if (/context|memory|remember/i.test(title))
    return gt`Repeat a task in a fresh chat and compare which details survive.`;
  if (/recover|chaos|failure|reliab/i.test(title))
    return gt`Interrupt a test run and check whether the agent notices the failure.`;
  if (/cost|tokens?|pricing/i.test(title))
    return gt`Compare the cost of one repeatable task before and after.`;
  if (/alert|notif|need you/i.test(title))
    return gt`Time how long a waiting agent goes unnoticed during another task.`;
  return item.label === "Hacker News"
    ? gt`Try it on one small task you did by hand this week.`
    : gt`Compare the paper’s best example with one from your own work.`;
}

function DiscoveryCard({ status, ask, change, research }: CardProps & { research: boolean }) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const [index, next] = useState(0);
  const [reading, read] = useState<BriefLink | null>(null);
  const items = status.feed.items;
  const tools = items.filter((i) => i.label === "Hacker News");
  const papers = items.filter((i) => i.label !== "Hacker News");
  const choices = (research ? papers : tools).flatMap((i, n) => [
    i,
    ...(research ? tools : papers).slice(n, n + 1),
  ]);
  const list = [...new Set([...choices, ...items])];
  const item = list[index % list.length]!;
  const experiment = useExperiment(item);
  const paper = item.label !== "Hacker News";
  const parts = item.title.split(/\s+[–—-]\s+|:\s+/);
  const heading = parts.length > 1 && parts[0]!.length < 42 ? parts.shift() : null;
  const summary = item.result ?? (heading ? parts.join(" · ") : null);
  return (
    <article
      data-brief-card="discover"
      className="flex min-w-0 flex-col gap-2 rounded-2xl border bg-card p-3.5 shadow-xs @3xl:p-4 @5xl:gap-2.5 @5xl:p-5"
    >
      <CardHeader
        status={status}
        change={change}
        name={paper ? gt`Research worth trying` : gt`Tool discovery`}
        icon={
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-warning/12 text-warning-foreground">
            {paper ? <BookOpenIcon className="size-4" /> : <LightbulbIcon className="size-4" />}
          </span>
        }
      />
      <div className="space-y-1.5">
        <h3
          dir="auto"
          className="line-clamp-2 text-sm leading-snug font-semibold tracking-tight wrap-anywhere @3xl:text-base"
        >
          {heading && !item.result ? heading : item.title}
        </h3>
        {summary ? (
          <p className="text-sm leading-snug wrap-anywhere" dir="auto">
            {item.result ? "“" + summary + "”" : summary}
          </p>
        ) : null}
        <p className="flex gap-1.5 text-sm leading-snug text-muted-foreground">
          <ArrowRightIcon className="mt-0.5 size-3.5 shrink-0 text-warning-foreground" />
          {experiment}
        </p>
      </div>
      <Footer
        item={item}
        ask={ask}
        details={
          item.excerpts?.length ? (
            <Button
              size="sm"
              variant="ghost-muted"
              onClick={() => read(item)}
            >{gt`Details`}</Button>
          ) : null
        }
        extra={
          list.length > 1 ? (
            <Button size="sm" variant="ghost-muted" onClick={() => next((index + 1) % list.length)}>
              {gt`Next`}
              <ArrowRightIcon />
            </Button>
          ) : null
        }
      />
      {reading ? (
        <Modal
          title={gt`Research worth trying`}
          description={[
            reading.index,
            new Date(reading.date).toLocaleDateString(locale, {
              dateStyle: "long",
              timeZone: "UTC",
            }),
          ]
            .filter(Boolean)
            .join(" · ")}
          icon={<BookOpenIcon className="size-5 shrink-0 text-widget" />}
          close={() => read(null)}
          footer={
            <>
              <SourceLink item={reading} />
              <Button variant="outline" onClick={() => read(null)}>{gt`Close`}</Button>
            </>
          }
        >
          <h3 className="text-base font-semibold leading-snug wrap-anywhere" dir="auto">
            {reading.title}
          </h3>
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">{gt`From the abstract`}</p>
            {reading.excerpts?.map((line) => (
              <blockquote
                key={line}
                className="border-l-2 border-widget/50 pl-3 leading-relaxed wrap-anywhere"
                dir="auto"
              >
                {line}
              </blockquote>
            ))}
          </div>
        </Modal>
      ) : null}
    </article>
  );
}

function briefLayout(count: number, lead: boolean) {
  return cn(
    "grid min-w-0 grid-cols-1 gap-3",
    count > 1 &&
      (lead ? "@2xl:grid-cols-[1.15fr_1fr] @4xl:grid-cols-[1.3fr_1fr]" : "@2xl:grid-cols-2"),
    count === 3 && "@2xl:[&>article:first-child]:row-span-2",
  );
}

function ExtraWatch({
  watch,
  remove,
  ask,
  change,
}: {
  watch: PublicWatch;
  remove: () => void;
  ask: CardProps["ask"];
  change: CardProps["change"];
}) {
  const status = usePublicFeed(publicTopic(watch.topic), watch.kind, watch.timing);
  const gt = useGT();
  const props = { status: { ...status, remove }, ask, change };
  if (status.feed.topic !== watch.topic) {
    return (
      <article className="space-y-2 rounded-2xl border bg-card p-4">
        <CardHeader
          name={watch.topic}
          icon={null}
          status={{ ...props.status, pending: true }}
          change={change}
        />
        <p role="status" className="text-sm text-muted-foreground">
          {status.failures
            ? gt`No matching results yet. AIMAX will check again.`
            : gt`Checking public sources…`}
        </p>
      </article>
    );
  }
  if (watch.kind === "pulse") return <PulseCard {...props} />;
  if (watch.kind === "patch") return <ReleaseCard {...props} />;
  return <DiscoveryCard {...props} research={!!watch.timing.research} />;
}

function BriefingTopic({ board }: { board: ReturnType<typeof useBriefBoard> }) {
  const gt = useGT();
  const { focus, auto, settings, update } = board;
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const topics = [...new Set([focus, auto, "coding agents", ...publicTopics])].filter((topic) =>
    topic.toLowerCase().includes(query),
  );
  return (
    <MenuPrimitive.FilterProvider filter={null}>
      <Menu
        onOpenChange={(open) => {
          if (!open) setSearch("");
        }}
      >
        <MenuTrigger
          render={<Button variant="ghost-muted" size="sm" aria-label={gt`Briefing topic`} />}
        >
          <TelescopeIcon />
          <span className="first-letter:uppercase">{focus}</span>
          <ChevronDownIcon />
        </MenuTrigger>
        <MenuPopup align="start">
          <MenuSearchInput
            autoFocus
            render={<MenuPrimitive.Input />}
            aria-label={gt`Search`}
            placeholder={gt`Search`}
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
          <MenuPrimitive.List className="max-h-[min(18rem,50dvh)] overflow-y-auto">
            {!query ? (
              <>
                <MenuItem onClick={() => update(({ topic: _, ...rest }) => rest)}>
                  {gt`Automatic`} · {auto}
                  {!settings.topic ? <CheckIcon className="ml-auto" /> : null}
                </MenuItem>
                <MenuSeparator />
              </>
            ) : null}
            {topics.map((topic) => (
              <MenuItem key={topic} onClick={() => update((s) => ({ ...s, topic }))}>
                {topic}
                {settings.topic === topic ? <CheckIcon className="ml-auto" /> : null}
              </MenuItem>
            ))}
            {!topics.length ? <MenuItem disabled>{gt`No results found.`}</MenuItem> : null}
          </MenuPrimitive.List>
        </MenuPopup>
      </Menu>
    </MenuPrimitive.FilterProvider>
  );
}

export function WebBrief({
  storageKey,
  topic,
  research,
  ask,
  initiallyHidden = false,
}: {
  storageKey: string;
  topic: string | null;
  research: boolean;
  ask: CardProps["ask"];
  initiallyHidden?: boolean;
}) {
  const gt = useGT();
  const board = useBriefBoard(storageKey, topic, initiallyHidden);
  const { focus, timing } = board;
  const pulse = usePublicFeed(focus, "pulse", timing("pulse"));
  const patch = usePublicFeed(focus, "patch", timing("patch"));
  const discover = usePublicFeed(focus, "discover", timing("discover"));
  const change = (kind: FeedKind) => (value: Timing) => board.change(kind, value);
  const visible = [pulse, patch, discover].filter((card) => !card.timing.hidden);
  const stale = visible.some((card) => card.failures > 0 && !card.timing.paused);
  const active = visible.filter((card) => !card.timing.paused);
  const extra = board.watches.filter((w) => w.topic !== focus && !w.timing.hidden);
  const extraTopics = [...new Set(extra.map((w) => w.topic))];
  const hidden = visible.length < 3 || board.watches.some((w) => w.timing.hidden);
  const withWatch = (card: FeedStatus, kind: FeedKind) => {
    const pinned = board.watch(kind);
    return pinned ? { ...card, remove: () => board.forget(pinned) } : card;
  };
  const restore = (
    <Button variant="ghost-muted" size="sm" onClick={board.restore}>{gt`Restore widgets`}</Button>
  );
  if (!visible.length && !extra.length) return restore;
  return (
    <section aria-label={gt`Web briefing`} className="space-y-2.5">
      {extraTopics.map((subject) => {
        const order = { pulse: 0, patch: 1, discover: 2 };
        const group = extra
          .filter((w) => w.topic === subject)
          .toSorted((a, b) => order[a.kind] - order[b.kind]);
        return (
          <div key={subject} className="min-w-0 space-y-2">
            <h2 className="flex items-center gap-1.5 text-sm font-medium">
              <TelescopeIcon className="size-3.5 text-muted-foreground" />
              {subject}
            </h2>
            <div className={briefLayout(group.length, group[0]?.kind === "pulse")}>
              {group.map((w) => (
                <ExtraWatch
                  key={w.kind + w.topic}
                  watch={w}
                  remove={() => board.forget(w)}
                  ask={ask}
                  change={(timing) => board.setWatch({ ...w, timing })}
                />
              ))}
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <BriefingTopic board={board} />
        {stale ? (
          <span
            role="status"
            className="text-warning-foreground"
          >{gt`Showing saved results. Retrying automatically.`}</span>
        ) : null}
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {hidden ? restore : null}
          {active.length ? (
            <Button
              size="sm"
              variant="ghost-muted"
              disabled={active.some((card) => card.refreshing)}
              onClick={() => {
                for (const card of active) void card.refresh();
              }}
            >
              <RefreshCwIcon />
              {gt`Refresh`}
            </Button>
          ) : null}
        </div>
      </div>
      <div className={briefLayout(visible.length, !pulse.timing.hidden)}>
        {!pulse.timing.hidden ? (
          <PulseCard
            key={"pulse" + focus}
            status={withWatch(pulse, "pulse")}
            change={change("pulse")}
            ask={ask}
          />
        ) : null}
        {!patch.timing.hidden ? (
          <ReleaseCard
            key={"patch" + focus}
            status={withWatch(patch, "patch")}
            change={change("patch")}
            ask={ask}
            pulse={pulse.feed}
          />
        ) : null}
        {!discover.timing.hidden ? (
          <DiscoveryCard
            key={"discover" + focus}
            status={withWatch(discover, "discover")}
            change={change("discover")}
            ask={ask}
            research={discover.timing.research ?? research}
          />
        ) : null}
      </div>
    </section>
  );
}
