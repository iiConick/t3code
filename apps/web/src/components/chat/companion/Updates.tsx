import type { DesktopUpdateState, ForkUpdate } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { ArrowDownCircleIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useStableCallback } from "../../../hooks/useStableCallback";
import { Button } from "../../ui/button";
import { installDesktopUpdate } from "../../desktopUpdate.logic";

let latest: ForkUpdate | null = null;
let checked = 0;
let inFlight = false;

export function Updates({ busy }: { busy: boolean }) {
  const gt = useGT();
  const bridge = window.desktopBridge;
  const [source, setSource] = useState(latest);
  const [release, setRelease] = useState<DesktopUpdateState | null>(null);
  const [show, setShow] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const running = useRef(false);

  const check = useStableCallback(async (interactive: boolean, target?: string) => {
    if (!bridge?.companion || running.current || inFlight) return;
    if (!interactive && Date.now() - checked < 600_000) {
      setSource(latest);
      return;
    }
    checked = Date.now();
    inFlight = running.current = true;
    setFailed(false);
    setPending(interactive);
    const update = await bridge.companion.forkUpdate(target).catch(() => undefined);
    if (update === undefined) setFailed(true);
    else if (update === null && interactive) {
      const state = await bridge.checkForUpdate().catch(() => null);
      if (state) setRelease(state.state);
      else setFailed(true);
    } else if (update) {
      latest = update;
      setSource(update);
    }
    inFlight = running.current = false;
    setPending(false);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- The unpackaged desktop follows the checked-out branch. Release builds already poll in main.
  useEffect(() => {
    if (!bridge?.companion) return;
    void check(false);
    const timer = setInterval(() => void check(false), 600_000);
    const off = bridge.onUpdateState(setRelease);
    return () => {
      clearInterval(timer);
      off();
    };
  }, [check, bridge]);

  if (!bridge?.companion) return null;
  const available = source?.state === "available";
  const ready = release?.status === "downloaded" && release.downloadedVersion;
  const download = release?.status === "available" && release.enabled;
  const label = available || ready || download ? gt`Update` : gt`Updates`;
  const message = source ? {
    current: gt`Up to date`,
    available: gt`A new commit is available. Stop sharing and finish active work before updating.`,
    updated: gt`Updated. Restart the dev app. Run vp i first if dependencies changed.`,
    dirty: gt`Local changes detected. Commit or stash them before updating.`,
    diverged: gt`Local commits need review. No merge was made.`,
    unavailable: gt`Check Git, your connection, and the matching branch on iiConick/t3code.`,
  }[source.state] : release?.message ?? release?.status;
  return (
    <>
      <div className="col-start-4 row-start-1 justify-self-end">
        <Button size="xs" variant={available || ready || download ? "secondary" : "ghost-muted"}
          title={label} aria-label={label} aria-expanded={show}
          onClick={() => {
            setShow(!show);
            if (!show && !available && !ready && !download) void check(true);
          }}>
          <ArrowDownCircleIcon /><span className="hidden sm:inline">{label}</span>
        </Button>
      </div>
      {show && (
        <div className="col-span-full row-start-3 flex flex-wrap items-center gap-2 rounded-lg border p-2 text-xs">
          <div className="min-w-0 flex-1 break-words">
            {source && <p className="truncate font-mono">iiConick/t3code · {source.branch} · {source.current.slice(0, 8)}
              {source.target && source.current !== source.target ? ` → ${source.target.slice(0, 8)}` : ""}</p>}
            <p role="status">{failed ? gt`Update check failed.` : pending ? gt`Checking…` : message}</p>
          </div>
          {available && <Button size="xs" disabled={busy || pending}
            onClick={() => void check(true, source.target)}>{gt`Update checkout`}</Button>}
          {!source && download && <Button size="xs" disabled={busy || pending}
            onClick={() => void bridge.downloadUpdate().catch(() => setFailed(true))}>{gt`Download`}</Button>}
          {!source && ready && <Button size="xs" disabled={busy || pending}
            onClick={() => void installDesktopUpdate(bridge, ready).catch(() => setFailed(true))}>
            {gt`Restart and install`}
          </Button>}
          <Button size="xs" variant="outline" disabled={pending} onClick={() => void check(true)}>{gt`Check`}</Button>
          <Button size="icon-xs" variant="ghost" aria-label={gt`Close`} onClick={() => setShow(false)}><XIcon /></Button>
        </div>
      )}
    </>
  );
}
