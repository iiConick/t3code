import { useGT } from "gt-react";
import {
  ArrowDownUpIcon,
  ArrowRightIcon,
  CalendarRangeIcon,
  LightbulbIcon,
  MinusIcon,
  PlusIcon,
  RadioIcon,
} from "lucide-react";
import { useState } from "react";
import { cn } from "../../lib/utils";
import { ExternalGalleryLink } from "./CommunityActions";
import { widgetSource, type WidgetContent } from "./widgetMaker.logic";

const icons = {
  pulse: { Icon: RadioIcon, tone: "bg-widget/12 text-widget" },
  change: {
    Icon: ArrowDownUpIcon,
    tone: "bg-success/12 text-success-foreground",
  },
  plan: { Icon: CalendarRangeIcon, tone: "bg-info/12 text-info-foreground" },
  brief: { Icon: LightbulbIcon, tone: "bg-warning/12 text-warning-foreground" },
};

export function WidgetBody({ content }: { content: WidgetContent }) {
  const gt = useGT();
  const [selected, setSelected] = useState(0);
  const { type, headline, context, detail } = content;
  const { Icon, tone } = icons[type];
  const rows = content.rows?.slice(0, 3) ?? [];
  const highest = Math.max(1, ...rows.map((r) => r.count ?? 0));
  const current = rows[selected] ?? rows[0];
  const links = [...new Set([current?.source, ...(content.sources ?? [])])]
    .flatMap((source) => (source ? [widgetSource(source)] : []))
    .filter((link) => link !== null)
    .slice(0, 3);
  return (
    <div className="flex min-w-0 flex-col gap-3 wrap-anywhere">
      <div className="flex items-start gap-2.5">
        <span
          className={cn(
            "mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg",
            tone,
          )}
        >
          <Icon className="size-[18px]" aria-hidden />
        </span>
        <div className="min-w-0 self-center">
          <h3
            className={cn(
              "line-clamp-2 font-semibold tracking-tight",
              type === "pulse" ? "text-lg @md:text-xl" : "text-base",
            )}
            dir="auto"
          >
            {headline}
          </h3>
          {context ? (
            <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground" dir="auto">
              {context}
            </p>
          ) : null}
        </div>
      </div>
      {type === "pulse" && current ? (
        <>
          <div className="space-y-1">
            {rows.map((row, i) => (
              <button
                key={row.label}
                type="button"
                aria-pressed={current === row}
                onClick={() => setSelected(i)}
                className={cn(
                  "grid w-full cursor-pointer grid-cols-[minmax(0,1.4fr)_minmax(30px,1fr)_auto] items-center gap-3 rounded-lg border px-2.5 py-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @md:grid-cols-[minmax(0,1fr)_minmax(40px,1.2fr)_auto]",
                  current === row
                    ? "border-widget/55 bg-widget/10"
                    : "border-transparent hover:bg-muted",
                )}
              >
                <span className="line-clamp-2 font-medium" dir="auto">
                  {row.label}
                </span>
                <span
                  className="h-2.5 overflow-hidden rounded-full bg-muted-foreground/15"
                  aria-hidden
                >
                  <span
                    className="block h-full rounded-full bg-linear-to-r from-widget to-widget/70"
                    style={{ width: `${(100 * (row.count ?? 0)) / highest}%` }}
                  />
                </span>
                <span className="min-w-5 text-right font-semibold tabular-nums">
                  {row.count?.toLocaleString()}
                </span>
              </button>
            ))}
          </div>
          <div aria-live="polite" className="space-y-1 border-l-2 border-widget pl-3 text-sm">
            <p className="line-clamp-3" dir="auto">
              {current.detail}
            </p>
            {current.next ? (
              <p className="line-clamp-3 text-muted-foreground" dir="auto">
                <ArrowRightIcon className="mr-1 inline size-3.5" />
                {current.next}
              </p>
            ) : null}
          </div>
        </>
      ) : null}
      {type === "change" ? (
        <div className="grid gap-1 text-sm font-medium">
          <div className="flex items-center gap-2 rounded-md bg-diff-deletion/10 px-2.5 py-1 text-diff-deletion-foreground">
            <MinusIcon className="size-3.5 shrink-0" aria-label={gt`Before`} />
            <span className="line-clamp-2" dir="auto">
              {content.before}
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-md bg-diff-addition/10 px-2.5 py-1 text-diff-addition-foreground">
            <PlusIcon className="size-3.5 shrink-0" aria-label={gt`After`} />
            <span className="line-clamp-2" dir="auto">
              {content.after}
            </span>
          </div>
        </div>
      ) : null}
      {type === "plan" ? (
        <dl className="space-y-1 text-sm">
          {rows.map((row) => (
            <div className="flex items-baseline justify-between gap-3" key={row.label}>
              <dt className="line-clamp-2">{row.label}</dt>
              <dd className="line-clamp-2 text-right font-semibold tabular-nums">{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {detail ? (
        <p className="line-clamp-4 text-sm leading-relaxed text-muted-foreground" dir="auto">
          {detail}
        </p>
      ) : null}
      {links.length ? (
        <div className="flex flex-wrap gap-1.5">
          {links.map((url) => (
            <ExternalGalleryLink key={url.href} url={url.href}>
              <span className="max-w-36 truncate">{url.hostname.replace(/^www\./, "")}</span>
            </ExternalGalleryLink>
          ))}
        </div>
      ) : null}
    </div>
  );
}
