import { useState } from "react";
import { useGT } from "gt-react";
import {
  CloudSyncIcon,
  KeyRoundIcon,
  FolderOpenIcon,
  RefreshCwIcon,
  PauseIcon,
  PlayIcon,
  CheckIcon,
  CopyIcon,
} from "lucide-react";
import { useSyncStatus, syncCommand } from "../desktop/deviceSyncClient";
import { SettingsSection } from "./settingsLayout";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
const help = "text-xs leading-relaxed text-muted-foreground";
export function DeviceSyncSettings() {
  const gt = useGT();
  const { info, error, busy } = useSyncStatus();
  const [mode, setMode] = useState<"create" | "join" | null>(null);
  const [folder, setFolder] = useState("");
  const [code, setCode] = useState("");
  const [skills, includeSkills] = useState(true);
  const [dashboards, includeDashboards] = useState(true);
  const [consent, setConsent] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const [localError, showError] = useState("");
  const active = info?.status === "active";
  function reset() {
    setFolder("");
    setMode(null);
    setCode("");
    setConsent(false);
    setConfirm(false);
    setCopied(false);
    showError("");
  }
  async function choose() {
    try {
      const selection = await window.desktopBridge?.pickFolder();
      if (selection) {
        setFolder(selection);
        showError("");
        setConsent(false);
      }
    } catch {
      showError(gt`Couldn’t open the folder picker. Enter the folder path below.`);
    }
  }
  async function setup() {
    if (!mode || !consent || busy) return;
    const key = await syncCommand({
      action: "configure",
      mode,
      folder: folder.trim(),
      code: mode === "join" ? code.trim() : "",
      skills,
      dashboards,
    });
    if (key) {
      reset();
      setCode(key);
    } else if (mode === "join") setCode("");
  }
  return (
    <SettingsSection
      id="automatic-sync"
      title={gt`Automatic sync`}
      icon={<CloudSyncIcon className="size-4" />}
      description={gt`Keep your projects and chat history on two desktops, even if one is offline.`}
    >
      <div className="space-y-3 p-4 text-sm">
        {error || localError ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 p-3 text-sm wrap-anywhere text-destructive-foreground"
          >
            {localError || error}
          </p>
        ) : null}
        {!info ? (
          <div role="status" className={help}>{gt`Waiting for the local desktop service…`}</div>
        ) : info.status === "other" ? (
          <p>{gt`Switch back to the profile that enabled automatic sync to manage it.`}</p>
        ) : info.status === "off" ? (
          <>
            <p>{gt`Choose the same private OneDrive or Google Drive folder on both desktops. The first computer creates an encrypted workspace. The second joins with your sync key.`}</p>
            <div className="flex flex-wrap gap-2">
              {(["create", "join"] as const).map((option) => (
                <Button
                  key={option}
                  size="sm"
                  variant={
                    option === mode || (!mode && option === "create") ? "default" : "outline"
                  }
                  disabled={busy}
                  aria-pressed={mode === option}
                  onClick={() => {
                    reset();
                    setMode(option);
                  }}
                >
                  {option === "create" ? gt`Set up this computer` : gt`Join with a sync key`}
                </Button>
              ))}
            </div>
            {mode ? (
              <div className="space-y-3 rounded-xl border bg-muted/15 p-3">
                <div className="grid gap-2 font-medium">
                  <label htmlFor="device-sync-private-folder">{gt`Private folder`}</label>
                  <span className="flex items-center gap-2">
                    <Input
                      id="device-sync-private-folder"
                      className="min-w-0 flex-1"
                      value={folder}
                      disabled={busy}
                      placeholder={gt`Choose a folder synced by your cloud app`}
                      maxLength={4096}
                      onChange={(e) => {
                        setFolder(e.target.value);
                        setConsent(false);
                      }}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => void choose()}
                    >
                      <FolderOpenIcon />
                      {gt`Browse`}
                    </Button>
                  </span>
                </div>
                {mode === "join" ? (
                  <label className="grid gap-1.5">
                    {gt`Sync key`}
                    <Input
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      disabled={busy}
                      maxLength={64}
                      placeholder={gt`Paste the key from your other desktop`}
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                    />
                  </label>
                ) : null}
                <div className="grid gap-2.5">
                  <span className="flex items-center gap-2 font-medium">
                    <CheckIcon className="size-4 text-primary" />
                    {gt`Projects and chat history`}
                  </span>
                  <label className="flex items-center gap-2">
                    <Checkbox
                      checked={skills}
                      disabled={busy}
                      onCheckedChange={(value) => {
                        includeSkills(value);
                        setConsent(false);
                      }}
                    />
                    {gt`Personal and project skills`}
                  </label>
                  <label className="flex items-center gap-2">
                    <Checkbox
                      checked={dashboards}
                      disabled={busy}
                      onCheckedChange={(value) => {
                        includeDashboards(value);
                        setConsent(false);
                      }}
                    />
                    {gt`Dashboards and add-ons`}
                  </label>
                </div>
                <p
                  className={help}
                >{gt`Projects and conversation text sync while the desktop app is running. Source files, attachments, active sessions and logins stay on their original computer. New projects use a local folder. Replies use a local agent.`}</p>
                {skills ? (
                  <p
                    className={help}
                  >{gt`Trusted devices can update Markdown skills on this computer. Bundled scripts and custom skill packages stay local.`}</p>
                ) : null}
                <label className="flex items-start gap-2 rounded-lg border bg-background p-3">
                  <Checkbox
                    className="mt-0.5"
                    checked={consent}
                    disabled={busy}
                    onCheckedChange={setConsent}
                  />
                  <span>{gt`I trust the devices with this key and want to sync existing and future items automatically.`}</span>
                </label>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    variant="ghost-muted"
                    size="sm"
                    disabled={busy}
                    onClick={reset}
                  >{gt`Cancel`}</Button>
                  <Button
                    size="sm"
                    disabled={
                      busy || !folder.trim() || !consent || (mode === "join" && !code.trim())
                    }
                    onClick={() => void setup()}
                  >
                    {mode === "join" ? gt`Join workspace` : gt`Enable automatic sync`}
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-medium">
                <span
                  className={
                    active && !error
                      ? "size-2 rounded-full bg-success"
                      : "size-2 rounded-full bg-warning"
                  }
                />
                {busy
                  ? gt`Syncing…`
                  : !active
                    ? gt`Paused`
                    : error
                      ? gt`Retrying`
                      : gt`Automatic sync is on`}
              </div>
              <span className={help}>
                {gt`Devices seen`} · {info.devices}
              </span>
            </div>
            <div className="space-y-1 rounded-lg border bg-muted/20 p-3">
              <div className="font-mono text-xs wrap-anywhere select-text">{info.folder}</div>
              <div className={help}>
                {[
                  gt`Projects and chats`,
                  info.skills ? gt`Skills` : "",
                  info.dashboards ? gt`Dashboards` : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
              <p className={help}>
                {info.last
                  ? gt`Last local check` + " · " + new Date(info.last).toLocaleString()
                  : gt`Waiting for the first sync`}
              </p>
            </div>
            {info.warnings.map((message) => (
              <p className="text-xs wrap-anywhere" key={message}>
                {message}
              </p>
            ))}
            {info.devices < 2 ? (
              <p
                className={help}
              >{gt`After your folder finishes syncing, open Automatic sync on the second computer and choose Join with a sync key.`}</p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              {active ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void syncCommand({ action: "run", dashboard: "" })}
                >
                  <RefreshCwIcon />
                  {gt`Sync now`}
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void syncCommand({ action: active ? "pause" : "resume" })}
              >
                {active ? <PauseIcon /> : <PlayIcon />}
                {active ? gt`Pause` : gt`Resume`}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  setCopied(false);
                  setCode(code ? "" : ((await syncCommand({ action: "key" })) ?? ""));
                }}
              >
                <KeyRoundIcon />
                {code ? gt`Hide key` : gt`Show sync key`}
              </Button>
              <Button
                size="sm"
                variant="ghost-muted"
                disabled={busy}
                onClick={() => {
                  setConfirm(true);
                  setCode("");
                }}
              >{gt`Disconnect`}</Button>
            </div>
            {code ? (
              <div className="space-y-2 rounded-lg border p-3">
                <p
                  className={help}
                >{gt`Keep this key private. Anyone with this key and the folder can read and change your synced data. Keep a safe copy outside the folder.`}</p>
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 text-xs wrap-anywhere select-all">{code}</code>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(code);
                        setCopied(true);
                      } catch {
                        showError(gt`Select the sync key and copy it manually.`);
                      }
                    }}
                  >
                    {copied ? <CheckIcon /> : <CopyIcon />}
                    {copied ? gt`Copied` : gt`Copy key`}
                  </Button>
                </div>
              </div>
            ) : null}
            {confirm ? (
              <div className="space-y-2 rounded-lg border p-3">
                <p>{gt`Disconnect this desktop? This removes its local key. Imported items and encrypted files remain. Other devices can still use the workspace.`}</p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirm(false)}
                  >{gt`Cancel`}</Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busy}
                    onClick={async () => {
                      await syncCommand({ action: "disconnect" });
                      reset();
                    }}
                  >{gt`Disconnect this desktop`}</Button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
    </SettingsSection>
  );
}
