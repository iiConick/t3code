import * as HostProcess from "@t3tools/shared/HostProcess";
import { windowsPowerShellPath } from "@t3tools/shared/windowsSystem";
import * as Effect from "effect/Effect";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

// ChatGPT and Skydive share an executable. The Windows app ID selects the Skydive entry.
const findSkydive = `
$ErrorActionPreference = 'Stop'
$apps = (New-Object -ComObject Shell.Application).NameSpace('shell:AppsFolder')
$item = $apps.ParseName('OpenAI.Codex_2p2nqsd0c76g0!Skydive')
if ($null -eq $item) { exit 1 }
`;

export const run = Effect.fn("Skydive.run")(function* (action: "check" | "open") {
  if (!(yield* HostProcess.isWindows)) return false;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const script = action === "open" ? findSkydive + "$item.InvokeVerb()" : findSkydive;
  const command = ChildProcess.make(
    windowsPowerShellPath(yield* HostProcess.Environment),
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script],
    { windowsHide: true, stdin: "ignore" },
  );
  return yield* spawner.exitCode(command).pipe(
    Effect.timeout("5 seconds"),
    Effect.map((code) => code === 0),
    Effect.orElseSucceed(() => false),
  );
});
