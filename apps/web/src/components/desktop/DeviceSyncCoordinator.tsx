import { useEffect, useEffectEvent } from "react";
import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react";
import { WS_METHODS, type DeviceSyncInput } from "@t3tools/contracts";
import {
  createEnvironmentRpcCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { managedRelaySessionAtom } from "@t3tools/client-runtime/relay";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useEnvironmentSessionId } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { connectionAtomRuntime } from "../../connection/runtime";
import { profileKey } from "../dashboard/dashboard.logic";
import { attachDesktopSync } from "./deviceSyncClient";

const command = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "desktop-device-sync",
  tag: WS_METHODS.deviceSync,
});
export function DeviceSyncCoordinator() {
  const gt = useGT();
  const host = usePrimaryEnvironmentId();
  const session = useEnvironmentSessionId(host);
  const account = useAtomValue(managedRelaySessionAtom)?.accountId ?? null;
  const key = profileKey(host, account);
  const allowed = useAtomValue(command.permissionAtom(host, { action: "status" }));
  const send = useAtomCommand(command, { reportFailure: false, reportDefect: false });
  const start = useEffectEvent((profile: string) => {
    if (!host) return;
    const exchange = async (input: DeviceSyncInput) => {
      const result = await send({ environmentId: host, input });
      if (result._tag === "Failure") throw squashAtomCommandFailure(result);
      return result.value;
    };
    return attachDesktopSync(profile, exchange, {
      failed: gt`Couldn’t reach the sync service. The app will retry.`,
      changed: gt`The dashboard changed during sync. Keeping your edit and retrying.`,
      storage: gt`Couldn’t save the received dashboard. Check available storage.`,
    });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- One background sync loop belongs to the authenticated local profile, including when settings are closed.
  useEffect(() => {
    if (host && session && allowed && window.desktopBridge) return start(key);
  }, [allowed, host, key, session]);
  return null;
}
