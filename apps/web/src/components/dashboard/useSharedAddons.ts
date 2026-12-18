import { useEffect, useEffectEvent, useState } from "react";
import { useGT } from "gt-react";
import {
  type AddonGalleryInput,
  type SharedAddon,
  type EnvironmentId,
  AuthFilesystemReadScope,
  AuthFilesystemWriteScope,
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
  WS_METHODS,
} from "@t3tools/contracts";
import {
  createEnvironmentRpcCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { connectionAtomRuntime } from "~/connection/runtime";
import { useEnvironmentScope } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";

const command = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:addon-gallery",
  tag: WS_METHODS.addonGallery,
});

export function useSharedAddons(env: EnvironmentId | null, visible: boolean) {
  const gt = useGT();
  const read = useEnvironmentScope(env, AuthFilesystemReadScope);
  const browse = useEnvironmentScope(env, AuthOrchestrationReadScope);
  const write = useEnvironmentScope(env, AuthFilesystemWriteScope);
  const operate = useEnvironmentScope(env, AuthOrchestrationOperateScope);
  const allowed = read && browse && env !== null;
  const writable = allowed && operate && write;
  const active = allowed && visible ? env : null;
  const run = useAtomCommand(command, { reportFailure: false });
  const [reload, setReload] = useState(0);
  const [response, setResponse] = useState<{
    env: EnvironmentId;
    reload: number;
    entries: readonly SharedAddon[];
    error: string;
  } | null>(null);
  if (!active && response) setResponse(null);
  const snapshot =
    active && response?.env === active && response.reload === reload ? response : null;
  const request = useEffectEvent((environmentId: EnvironmentId, signal: AbortSignal) =>
    run({ environmentId, input: { action: "list" } }, { signal }),
  );
  const fallback = gt`Couldn’t load shared add-ons.`;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Fetch only for an open gallery or publication preview and discard superseded server responses.
  useEffect(() => {
    if (!active) return;
    const ctrl = new AbortController();
    void request(active, ctrl.signal).then(
      (result) => {
        if (ctrl.signal.aborted) return;
        if (result._tag === "Failure")
          setResponse({ env: active, reload, error: fallback, entries: [] });
        else setResponse({ env: active, reload, error: "", entries: result.value.entries });
      },
      () => {
        if (!ctrl.signal.aborted)
          setResponse({ env: active, reload, error: fallback, entries: [] });
      },
    );
    return () => ctrl.abort();
  }, [active, reload, fallback]);
  async function change(input: Exclude<AddonGalleryInput, { action: "list" }>) {
    if (!writable || !active) throw new Error(gt`You can’t publish to this server.`);
    const result = await run({ environmentId: active, input });
    if (result._tag === "Failure") throw squashAtomCommandFailure(result);
    setResponse({ env: active, reload, error: "", entries: result.value.entries });
  }
  return {
    allowed,
    writable,
    entries: snapshot?.entries ?? [],
    error: snapshot?.error ?? "",
    loading: !!active && !snapshot,
    change,
    refresh: () => setReload((n) => n + 1),
  };
}
export type Sharing = ReturnType<typeof useSharedAddons>;
