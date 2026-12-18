# Run AIMAX on two PCs

Use Git clones on both machines for branch updates. A downloaded source ZIP is useful for inspection but lacks the Git history the updater needs. The existing T3 desktop download runs the upstream product. These steps run this fork in its separate development profile.

## Start the desktop client

On Windows, use a regular PowerShell window on the PC where you want to run AIMAX. Install Git if needed. If `vp help` is unrecognized, install [Vite+ for Windows](https://setup.viteplus.dev/), then close the terminal application and reopen PowerShell. Vite+ can manage Node.js and package manager versions. See [Vite+ setup](https://viteplus.dev/guide/global-cli) for options and [Development](00_development.md) for other platforms.

Paste the entire block together. It checks for both commands, creates the checkout under `%LOCALAPPDATA%\AIMAX` and stops if a step fails. It also works after an interrupted dependency installation when the clone is intact.

```powershell
& {
    $ErrorActionPreference = 'Stop'
    Get-Command -Name git, vp -CommandType Application | Select-Object Name, Source
    $dir = Join-Path $env:LOCALAPPDATA 'AIMAX'
    $repo = 'https://github.com/iiConick/t3code.git'

    if (-not (Test-Path -LiteralPath $dir)) {
        git clone -c core.longpaths=true --branch aimax $repo "$dir"
        if ($LASTEXITCODE -ne 0) { throw "Clone failed at $dir. See the Git error above." }
    }
    if (-not (Test-Path -LiteralPath (Join-Path $dir '.git')) -or
        (git -C "$dir" remote get-url origin) -ne $repo -or
        (git -C "$dir" branch --show-current) -cne 'aimax') {
        throw "Expected an AIMAX checkout on branch aimax at $dir. Check the existing folder."
    }

    Set-Location -LiteralPath $dir
    vp i
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed. Check the output above.' }
    & "$dir\scripts\Create-AIMAX-Shortcut.cmd"
}
```

If Git reports `Permission denied` while creating the work tree, check the destination first. That error can occur before Git contacts GitHub. Use a folder your account can write to. The block leaves unrelated folders alone. If `vp` is still missing after setup, check the [Windows installation paths](https://viteplus.dev/guide/global-cli#vp-home). In a default installation, you can add the CLI to the current PowerShell session with `$env:Path = "$env:LOCALAPPDATA\vite-plus\bin;$env:Path"` and retry `vp help`.

### Launch from the desktop

Double-click **AIMAX**. The first launch after setup or a Git update builds the app with Vite+ and shows a preparation window. This can take a few minutes. Later launches reuse the local build. The shortcut uses the same `%LOCALAPPDATA%\AIMAX-Data` folder and browser profile as the PowerShell launch below. Closing the app stops its local backend. Developer tools stay closed until you open them from the menu.

If you still see a PowerShell window at launch, follow [Upgrading an older launcher](#upgrading-an-older-launcher) after updating.

The shortcut runs the checkout containing the setup script. The Windows launcher keeps its Chromium profile under `%LOCALAPPDATA%\AIMAX-Data\Roaming` so T3 Code Dev can run at the same time. If an older setup shared T3's Chromium profile, its browser preferences remain there. To test another profile, set `AIMAX_DATA_DIR` for that process to an absolute path outside the checkout. Use a separate data folder for each running instance and never point it at T3's data.

The launcher installs dependency changes and rebuilds automatically. If setup fails, choose **Retry** or **Show log** to locate `%LOCALAPPDATA%\AIMAX-Data\desktop-build.log`.

### Develop with live reload

If startup failed with `DevRunnerLockError` and `EPERM` while creating `.t3` under your Windows profile, run just the launch block below. The runner failed to create its data directory before taking a lock. Leave any existing locks and permissions alone.

For live changes while editing source files, close the desktop app and use this block from PowerShell. The separate folder `%LOCALAPPDATA%\AIMAX-Data` keeps state outside the Git checkout. Look for `AIMAX-Data` at the end of `baseDir` in the startup log. Use the same folder on subsequent launches to reopen the same local profile. Existing data in other profiles stays in place.

```powershell
& {
    Set-Location -LiteralPath (Join-Path $env:LOCALAPPDATA 'AIMAX') -ErrorAction Stop
    vp run dev:desktop --home-dir "$env:LOCALAPPDATA\AIMAX-Data"
}
```

Stop the development server with **Ctrl+C** before returning to the shortcut. Switching between the two can require a fresh build.

Choose a project and configure a provider you have access to. To use the Windows browser client with that profile, stop the desktop runner first. Run `vp run dev --home-dir "$env:LOCALAPPDATA\AIMAX-Data"` from the checkout and open the pairing URL printed by the runner. Keep pairing URLs private. Browser capture needs a secure context such as localhost. Desktop has the global talk and stop keys and the Git update button.

Before adding local inference, try **Skills**, import one text file in **References** and check the [sample statistic](../user/aimax.md#build-a-dashboard). Those features work without an Ollama service. For image questions choose a vision-capable provider. For voice questions finish T3 microphone setup once and test its regular mic control. The T3 agent, transcription and speech services each use their own configuration.

## Run local models on the RTX 4060 laptop

Install [Ollama](https://ollama.com/download) on the laptop. Leave the service bound to loopback. Pull the embedding model first. The vision model enables game analysis, figure descriptions and AI-assisted skill drafts.

```powershell
ollama pull all-minilm
ollama pull qwen3-vl:2b
ollama list
```

If browser requests fail with an origin error, allow the exact trusted client origins via `OLLAMA_ORIGINS` on the machine running Ollama. A development desktop can use `t3code-dev://app` and a packaged client can use `t3code://app`. For a Vite page add its actual local origin including the port. Do not add a pairing path, token or wildcard. For a foreground test in PowerShell, quit any existing Ollama tray service first, then run the following in its own terminal. Adjust the list to the origins you use.

```powershell
$env:OLLAMA_ORIGINS = "t3code-dev://app,t3code://app"
ollama serve
```

From a second terminal on the laptop check the embedding size.

```powershell
$body = @{ model = "all-minilm"; input = @("AIMAX test") } | ConvertTo-Json
$result = Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:11434/api/embed" -ContentType "application/json" -Body $body
$result.embeddings[0].Count
```

Expect **384** values. In the app choose **References → Index with Ollama**. Try **Refine with Ollama** on a harmless example. While a request runs, check `ollama ps` on the laptop to see the actual processor allocation. Hardware, model load time and free memory determine latency. If game analysis struggles while indexing, finish the import first or use frames without analysis.

## Use the laptop from the GTX 1070 PC

AIMAX connects to `127.0.0.1:11434` on the machine running the client. To use the laptop from the other PC, use an existing trusted SSH connection to the laptop. The SSH server must be in an environment that can reach the laptop's Ollama process at its loopback address. Keep the desktop's port 11434 free. Substitute your laptop login and host for `user@laptop`, verify the SSH host key, and leave the terminal open.

```powershell
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:11434:127.0.0.1:11434 user@laptop
```

Run the same embedding check on the desktop. Use **Index with Ollama** there on the documents you choose. The laptop handles model calls. Each client stores its own index. Closing the tunnel stops remote inference. Keyword search remains available. If you run Ollama directly on the desktop, omit the tunnel.

Keep the port off the public network. A tunnel carries the text, thumbnails and screen samples you send to local inference to the other computer. Only forward to a machine you trust. Ask a separate provider a question and that provider also gets the context selected for that turn.

## Pick up a change from either machine

1. On the PC where you worked, review your changes, commit them to `aimax` and run `git push origin aimax`. Only pushed commits are visible on the other PC.
2. On the other PC, finish active tasks and voice input and stop Watch. Select **Update** in the AIMAX composer. The button checks the current branch periodically. If it still says **Updates**, open it to check now and select **Update and restart** when a new version appears.
3. AIMAX checks the origin, branch, HEAD, working tree and ancestry before applying the offered commit. If the offer changes, it pauses for another click. A successful update closes the local backend and restarts the desktop app. The Windows shortcut prepares the new build, including changed dependencies, and reopens your existing profile. Leave the preparation window open until the app returns.

### Upgrading an older launcher

If the button still says **Update checkout**, use it and confirm the dialog. Close AIMAX and double-click the desktop shortcut once to load the new updater. If the shortcut still starts a PowerShell window, close that window and double-click `%LOCALAPPDATA%\AIMAX\scripts\Create-AIMAX-Shortcut.cmd` in File Explorer to replace it.

**Local changes** means you should inspect `git status` and preserve your work. **Diverged** means the histories need review. Run `git fetch origin` followed by `git log --oneline --left-right HEAD...origin/aimax`. Reconcile the commits before trying again. The updater does not push, stash, reset, force-merge or synchronize application data. An SSH clone is recognized, but the check and fetch use the canonical GitHub HTTPS URL. If access is restricted, Git needs working HTTPS credentials.

Packaged builds use T3's existing release updater. To build a Windows installer for a separately maintained fork release, set `T3CODE_DESKTOP_UPDATE_REPOSITORY` to `iiConick/t3code` before `vp run dist:desktop:win:x64`. The release feed needs compatible versioned artifacts and updater metadata. A Git push alone does not publish an installer. See the [branding policy](../../TRADEMARK.md) before distributing a build.

## Validate a checkout

Run these from the repository root after installation.

```powershell
vp test run apps/web/src/components/chat/companion/companion.logic.test.ts apps/desktop/src/window/ForkUpdate.test.ts apps/desktop/src/app/DesktopApp.test.ts apps/desktop/src/window/RemoteRequestHeaders.test.ts apps/desktop/src/window/DesktopWindow.test.ts
vp run check:changed
```

For a live check, select a non-sensitive changing window. Ask what changed, verify that the image is labelled by time, then pause and send a second message without screen context. Resume and try a spoken turn, then stop and verify the capture indicator clears. Check that a saved skill stays in its project, that declining a suggestion leaves the message unchanged and that a copied dashboard reading includes its source and time. Repeat on the other PC after a clean fast-forward.
