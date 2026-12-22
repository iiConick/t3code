import { readUsagePagePreferences, saveUsagePagePreferences } from "../usage/usagePagePreferences";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import type {
  EnvironmentId,
  ModelSelection,
  UsageLimitSourceSnapshots,
  ServerProvider,
} from "@t3tools/contracts";
import { remainingPercent } from "@t3tools/shared/usageLimits";
import { limitsNotice } from "@t3tools/shared/usageLimitsCopy";
import { useGT } from "gt-react";
import { useNavigate } from "@tanstack/react-router";
import { useEnvironmentProviders } from "../../state/environments";
import { useNowMinute } from "../../hooks/useNowMinute";
import { useSidebarMobile } from "../ui/sidebar";
import {
  nextPoolReset,
  resolveThreadDetailsLimits,
  resolveThreadHttpQuotas,
} from "../chat/ThreadDetailsUsage.logic";

export type SidebarUsageProps = {
  environmentId: EnvironmentId | null;
  selection: ModelSelection | null;
  sources: UsageLimitSourceSnapshots | undefined;
};

function allowance(
  provider: ServerProvider,
  providers: readonly ServerProvider[],
  sources: UsageLimitSourceSnapshots,
  now: number,
  model: string | null,
) {
  const limits = resolveThreadDetailsLimits(provider.instanceId, model, providers, sources, now);
  const windows =
    limits?.kind === "pool"
      ? limits.windows
      : limits && !limitsNotice(limits.limits)
        ? limits.limits.windows
        : [];
  const quota = resolveThreadHttpQuotas(provider.instanceId, sources).map((item) => item.window);
  for (const window of [...windows, ...quota]) {
    const pool = "members" in window;
    const reset = pool
      ? nextPoolReset(window, now)?.at
      : window.resetsAt
        ? Date.parse(window.resetsAt)
        : undefined;
    if (reset !== undefined && reset <= now) continue;
    const left = pool ? Math.round(window.remainingPercent) : remainingPercent(window);
    if (!Number.isFinite(left)) continue;
    return {
      left: Math.min(100, Math.max(0, left)),
      label: window.label,
      reset,
      name: provider.displayName || provider.driver,
    };
  }
  return null;
}
export function SidebarUsage({ environmentId, selection, sources = [] }: SidebarUsageProps) {
  const gt = useGT();
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const byEnvironment = useEnvironmentProviders();
  const now = Date.parse(useNowMinute() + ":00Z");
  const providers = environmentId ? (byEnvironment.get(environmentId) ?? []) : [];
  const active = providers.find((p) => p.instanceId === selection?.instanceId);
  const accounts = selection
    ? active
      ? [active]
      : []
    : providers
        .filter((p) => p.enabled)
        .toSorted((a, b) => Number(b.driver === "codex") - Number(a.driver === "codex"));
  let reading = null;
  for (const provider of accounts) {
    reading = allowance(provider, providers, sources, now, selection?.model ?? null);
    if (reading) break;
  }
  const usage = gt`Usage`;
  const label = reading ? gt`${{ left: reading.left }}% left` : gt`View usage`;
  const detail = reading
    ? [
        reading.name,
        reading.label,
        label,
        reading.reset ? gt`Resets ${{ time: new Date(reading.reset).toLocaleString() }}` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : gt`No limit reported. Open usage for details.`;
  return (
    <SharedTooltipTrigger
      label={detail}
      render={
        <button
          type="button"
          className="group/meter flex w-full flex-col gap-1.5 rounded-md px-2 py-1.5 text-xs text-sidebar-muted-foreground hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-hidden"
          aria-label={detail}
          onClick={() => {
            if (isMobile) setOpenMobile(false);
            saveUsagePagePreferences({ ...readUsagePagePreferences(), metric: "limits" });
            void navigate({ to: "/usage" });
          }}
        />
      }
    >
      <span className="flex w-full items-baseline justify-between gap-2">
        <span className="truncate">{reading ? usage + " · " + reading.label : usage}</span>
        <span className="shrink-0 font-medium text-sidebar-foreground tabular-nums">{label}</span>
      </span>
      <span aria-hidden className="block h-1.5 w-full overflow-hidden rounded-full bg-info/15">
        <span
          className="block h-full rounded-full bg-info motion-safe:transition-[width] motion-safe:duration-700"
          style={{ width: (reading?.left ?? 0) + "%" }}
        />
      </span>
    </SharedTooltipTrigger>
  );
}
