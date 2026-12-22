import { useAtomValue } from "@effect/atom-react";
import type { DesktopUpdateState, ForkUpdate } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { ArrowDownCircleIcon, XIcon } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { runningThreadKeepAliveAtom } from "~/state/threads";
import { useStableCallback } from "../../../hooks/useStableCallback";
import { Popover, PopoverTrigger, PopoverPopup, PopoverTitle } from "../../ui/popover";
import { Button } from "../../ui/button";
import { installDesktopUpdate } from "../../desktopUpdate.logic";

type UpdateStatus = {
  source: ForkUpdate | null;
  phase: "idle" | "checking" | "updating" | "failed" | "paused";
};

const busyChats = new Set<symbol>();
const isBusy = () => busyChats.size > 0;

export function useUpdateGuard(busy: boolean) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Share recording and submission activity with the desktop update control, including pop-outs.
  useEffect(() => {
    if (!busy) return;
    const key = Symbol();
    busyChats.add(key);
    for (const listener of listeners) listener();
    return () => {
      busyChats.delete(key);
      for (const listener of listeners) listener();
    };
  }, [busy]);
}

let status: UpdateStatus = { source: null, phase: "idle" };
let checked = 0;
const listeners = new Set<() => void>();
const snapshot = () => status;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
function publish(phase: UpdateStatus["phase"], source = status.source) {
  status = { phase, source };
  for (const listener of listeners) listener();
}

export function Updates({ onOpenAbout }: { onOpenAbout: () => void }) {
  const gt = useGT();
  return window.desktopBridge?.companion ? (
    <DesktopUpdates />
  ) : (
    <li className="flex">
      <Button variant="ghost-muted" type="button" size="xs" onClick={onOpenAbout}>
        <ArrowDownCircleIcon />
        {gt`Updates`}
      </Button>
    </li>
  );
}

function DesktopUpdates() {
  const busy = useSyncExternalStore(subscribe, isBusy);
  const gt = useGT();
  const bridge = window.desktopBridge;
  const { source, phase } = useSyncExternalStore(subscribe, snapshot);
  const [release, setRelease] = useState<DesktopUpdateState | null>(null);
  const [show, setShow] = useState(false);
  const threads = useAtomValue(runningThreadKeepAliveAtom);
  const blocked = busy || [...threads.values()].some((ids) => ids.size > 0);
  const restarting = source?.state === "updated";
  const updating = phase === "updating" || restarting;
  const pending = phase === "checking" || updating;

  const check = useStableCallback(async (interactive: boolean, target?: string) => {
    if (!bridge?.companion || status.phase === "checking" || status.phase === "updating") return;
    if (status.source?.state === "updated") return;
    if (!interactive && Date.now() - checked < 600_000) return;
    if (target && (blocked || status.source?.target !== target)) return;
    checked = Date.now();
    publish(target ? "updating" : "checking");
    try {
      const update = await bridge.companion.forkUpdate(target);
      if (update === null && interactive && !target) {
        const result = await bridge.checkForUpdate();
        setRelease(result.state);
      }
      if (target && !update) return publish("failed");
      publish(target && update?.state === "available" ? "paused" : "idle", update);
    } catch {
      publish("failed");
    }
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Only check in the background. Applying a source update requires the user's click.
  useEffect(() => {
    if (!bridge?.companion) return;
    void check(false);
    const timer = setInterval(() => void check(false), 600_000);
    const off = bridge.onUpdateState(setRelease);
    return () => {
      clearInterval(timer);
      off();
    };
  }, [bridge, check]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Cancel the desktop Git operation if a thread becomes active during the fetch.
  useEffect(() => {
    if (blocked && phase === "updating") bridge?.companion?.cancelForkUpdate?.();
  }, [blocked, bridge, phase]);

  if (!bridge?.companion) return null;
  const available = source?.state === "available";
  const ready = !source && release?.status === "downloaded" && release.downloadedVersion;
  const download = !source && release?.status === "available" && release.enabled;
  const label = restarting
    ? gt`Restarting…`
    : updating
      ? gt`Updating…`
      : available || ready || download
        ? gt`Update`
        : gt`Updates`;
  const finishWork = gt`Finish active tasks and voice input before updating.`;
  const updateLabel = gt`Update and restart AIMAX`;
  const message = source
    ? {
        current: gt`Up to date`,
        available: blocked
          ? finishWork
          : phase === "paused"
            ? gt`Update paused. Check the version and stop any screen sharing before trying again.`
            : gt`AIMAX will update this checkout and restart automatically.`,
        updated: gt`Restarting AIMAX…`,
        dirty: gt`Local changes detected. Commit or stash them before updating.`,
        diverged: gt`Local commits need review. No merge was made.`,
        unavailable: gt`Check Git, your connection, and the matching branch on iiConick/t3code.`,
      }[source.state]
    : (release?.message ?? release?.status);
  const apply = () => {
    setShow(true);
    if (available && !blocked && !pending) void check(true, source.target);
  };

  return (
    <li className="flex min-w-0">
      <Popover
        open={show}
        onOpenChange={(open) => {
          setShow(open);
          if (open && !available && !ready && !download) void check(true);
        }}
      >
        <PopoverTrigger
          render={
            <Button
              type="button"
              size="xs"
              variant={available || ready || download ? "secondary" : "ghost-muted"}
              title={available ? (blocked ? finishWork : updateLabel) : label}
            />
          }
        >
          <ArrowDownCircleIcon />
          <span className="truncate">{label}</span>
        </PopoverTrigger>
        <PopoverPopup side="top" align="start">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <PopoverTitle className="w-full">{gt`Updates`}</PopoverTitle>
            <div className="w-full break-words">
              {source && (
                <p className="truncate font-mono">
                  {gt`iiConick/t3code · ${source.branch} · ${source.current.slice(0, 8)}`}
                  {source.target && source.current !== source.target
                    ? ` → ${source.target.slice(0, 8)}`
                    : ""}
                </p>
              )}
              <p role="status">
                {phase === "failed"
                  ? gt`Update failed. Check again to retry.`
                  : phase === "checking"
                    ? gt`Checking…`
                    : phase === "updating"
                      ? gt`Downloading and verifying the update…`
                      : message}
              </p>
            </div>
            {available && !pending && (
              <Button size="xs" disabled={blocked} onClick={apply}>
                {gt`Update and restart`}
              </Button>
            )}
            {download && (
              <Button
                size="xs"
                disabled={blocked || pending}
                onClick={() => void bridge.downloadUpdate().catch(() => publish("failed"))}
              >
                {gt`Download`}
              </Button>
            )}
            {ready && (
              <Button
                size="xs"
                disabled={blocked || pending}
                onClick={() =>
                  void installDesktopUpdate(bridge, ready).catch(() => publish("failed"))
                }
              >
                {gt`Restart and install`}
              </Button>
            )}
            {!updating && (
              <Button
                size="xs"
                variant="outline"
                disabled={pending}
                onClick={() => void check(true)}
              >
                {gt`Check`}
              </Button>
            )}
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={gt`Close`}
              onClick={() => setShow(false)}
            >
              <XIcon />
            </Button>
          </div>
        </PopoverPopup>
      </Popover>
    </li>
  );
}
