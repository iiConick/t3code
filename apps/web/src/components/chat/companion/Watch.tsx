import { useGT } from "gt-react";
import { MonitorPlayIcon, PauseIcon, PlayIcon, SquareIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useStableCallback } from "../../../hooks/useStableCallback";
import { useClientSettings } from "../../../hooks/useSettings";
import { useOwnerWindow } from "../../../lib/ownerWindow";
import { readAloudController } from "../../../speech/readAloud";
import type { useEnvironmentSpeechInput } from "../../../speech/useEnvironmentSpeechInput";
import { Button } from "../../ui/button";
import { LiveSession, type LiveStatus, type Share } from "./live";

type Speech = ReturnType<typeof useEnvironmentSpeechInput>;
type Props = {
  draft: string;
  speech: Speech;
  empty: boolean;
  busy: boolean;
  reply: { id: string; text: string } | null;
  submit: () => void;
};

export function Watch({ draft, speech, empty, busy, reply, submit }: Props) {
  const gt = useGT();
  const view = useOwnerWindow();
  const bridge = window.desktopBridge?.companion;
  const settings = useClientSettings((value) => value.readAloud);
  const [open, setOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [status, setStatus] = useState<LiveStatus | null>(null);
  const [note, setNote] = useState("");
  const [share, setShare] = useState<Share>("frames");
  const [voice, setVoice] = useState(false);
  const [speak, setSpeak] = useState(false);
  const capture = useRef<LiveSession | null>(null);
  const generation = useRef(0);
  const recording = useRef<ReturnType<Speech["bindRecording"]> | null>(null);
  const spoken = useRef<string | null>(null);
  const last = useRef<string | null>(null);

  const hush = () => {
    if (spoken.current && readAloudController.getSnapshot().id === spoken.current)
      readAloudController.stop();
    spoken.current = null;
  };
  const cancelVoice = () => {
    recording.current?.cancel();
    recording.current = null;
    hush();
  };
  const release = () => {
    generation.current++;
    cancelVoice();
    const session = capture.current;
    capture.current = null;
    if (!session) return;
    session.close();
    void bridge?.watch(false, false).catch(() => undefined);
  };
  const stop = () => {
    release();
    setVoice(false);
    setSpeak(false);
    setStatus(null);
    setStarting(false);
    setOpen(false);
    setNote("");
    setShare("frames");
  };
  const stopStable = useStableCallback(stop);
  const releaseStable = useStableCallback(release);
  const setKeys = (session: LiveSession, enabled: boolean) => {
    if (!bridge) return;
    void bridge
      .watch(true, enabled)
      .catch(() => false)
      .then((ok) => {
        if (capture.current === session)
          setNote(ok ? "" : gt`Shortcut unavailable. Use the mic and Stop here.`);
      });
  };

  const start = async () => {
    if (starting || capture.current) return;
    const token = ++generation.current;
    setNote("");
    setStarting(true);
    const stream = await view.navigator.mediaDevices
      .getDisplayMedia({
        video: { frameRate: { ideal: 3, max: 6 }, width: { ideal: 1280 } },
        audio: false,
      })
      .catch(() => null);
    if (generation.current !== token) {
      stream?.getTracks().forEach((track) => track.stop());
      return;
    }
    if (!stream) {
      setNote(gt`Sharing cancelled or unavailable. Check screen recording permission.`);
      setStarting(false);
      return;
    }
    const session = new LiveSession(
      draft,
      view.document.createElement("video"),
      stream,
      setStatus,
      stopStable,
    );
    capture.current = session;
    const ready = await session.begin().then(
      () => true,
      () => false,
    );
    if (generation.current !== token) return;
    setStarting(false);
    if (!ready) {
      release();
      setNote(gt`Could not start the video. Try a different window.`);
      return;
    }
    setKeys(session, false);
  };

  const shortcut = useStableCallback((action: "talk" | "stop") => {
    const session = capture.current;
    if (!session) return;
    if (action === "stop") return stop();
    if (!voice || session.paused || busy) return;
    if (recording.current && speech.state.phase === "recording") {
      const owner = recording.current;
      speech.submitAfterDictation((text) => {
        if (capture.current !== session || session.paused || recording.current !== owner) return;
        recording.current = null;
        if (text.trim() && !text.trimStart().startsWith("/")) submit();
      });
    } else if (speech.state.phase === "idle" && speech.available && empty) {
      hush();
      recording.current = speech.bindRecording();
      void speech.start();
    } else if (!empty) setNote(gt`Clear the draft before using the game shortcut.`);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- A capture and its global shortcuts belong to the visible composer only.
  useEffect(() => {
    const off = bridge?.onShortcut(shortcut);
    view.addEventListener("pagehide", releaseStable);
    return () => {
      off?.();
      view.removeEventListener("pagehide", releaseStable);
      releaseStable();
    };
  }, [bridge, view, shortcut, releaseStable]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- A completed reply starts the configured T3 audio player once.
  useEffect(() => {
    if (!speak || !reply || last.current === reply.id || busy || status?.paused) return;
    last.current = reply.id;
    if (speech.blocksSubmission || settings.provider === "off") return;
    const id = `${draft}:${reply.id}`;
    spoken.current = id;
    void readAloudController.toggle(id, reply.text, settings);
  }, [speak, reply, busy, status?.paused, speech.blocksSubmission, settings, draft]);

  const supported =
    typeof view.navigator.mediaDevices?.getDisplayMedia === "function" && view === window;
  const setSharing = (mode: Share) => {
    if (capture.current) capture.current.share = mode;
    setShare(mode);
  };
  const pause = () => {
    const session = capture.current;
    if (!session) return;
    cancelVoice();
    session.pause(!session.paused);
    setKeys(session, voice && !session.paused);
    last.current = reply?.id ?? null;
  };
  return (
    <>
      <div className="col-start-2 row-start-1 flex items-center">
        {status ? (
          <Button size="xs" variant="ghost-destructive" onClick={stop}>
            <SquareIcon />
            {gt`Stop`}
          </Button>
        ) : (
          <Button
            size="xs"
            variant={open ? "secondary" : "ghost-muted"}
            aria-expanded={open}
            onClick={() => (open ? stop() : setOpen(true))}
          >
            <MonitorPlayIcon />
            {gt`Watch`}
          </Button>
        )}
      </div>
      {open && (
        <div className="col-span-full row-start-2 my-1 space-y-2 rounded-lg border bg-muted/25 p-2 text-xs">
          {!status ? (
            <>
              <p className="text-muted-foreground">
                {supported
                  ? gt`Pick a window or display. A 30-second buffer stays in memory. Sending a message shares up to four frames with your agent and saves them in chat. No game audio.`
                  : gt`Open the main desktop window or a browser with screen sharing enabled.`}
              </p>
              <Button size="xs" disabled={starting || !supported} onClick={() => void start()}>
                {starting ? gt`Choosing…` : gt`Choose a window`}
              </Button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-3">
                {status.preview && (
                  <img
                    alt={gt`Latest screen sample`}
                    src={status.preview}
                    className="aspect-video w-24 shrink-0 rounded object-contain"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium tabular-nums">
                      {status.paused
                        ? gt`Paused · Buffer cleared`
                        : gt`Live · ${{ seconds: status.seconds }}s`}
                    </span>
                    <Button size="xs" variant="outline" onClick={pause}>
                      {status.paused ? <PlayIcon /> : <PauseIcon />}
                      {status.paused ? gt`Resume` : gt`Pause`}
                    </Button>
                  </div>
                  <p className="mt-1 max-h-16 overflow-y-auto text-muted-foreground" role="status">
                    {status.vision === "unavailable"
                      ? gt`Vision offline. Check Ollama and qwen3-vl:2b.`
                      : status.note ||
                        (status.vision === "watching"
                          ? gt`Watching for changes…`
                          : gt`Use the mic or type a question about what happened.`)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <span>{gt`On send`}</span>
                <Button
                  size="xs"
                  variant={share === "frames" ? "secondary" : "ghost"}
                  aria-pressed={share === "frames"}
                  onClick={() => setSharing("frames")}
                >{gt`Frames + notes`}</Button>
                {status.vision !== "off" && (
                  <Button
                    size="xs"
                    variant={share === "notes" ? "secondary" : "ghost"}
                    aria-pressed={share === "notes"}
                    onClick={() => setSharing("notes")}
                  >{gt`Notes only`}</Button>
                )}
                <Button
                  size="xs"
                  variant={share === "off" ? "secondary" : "ghost"}
                  aria-pressed={share === "off"}
                  onClick={() => setSharing("off")}
                >{gt`Private`}</Button>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <Button
                  size="xs"
                  variant="outline"
                  aria-pressed={status.vision === "watching"}
                  onClick={() => {
                    const next = status.vision !== "watching";
                    capture.current?.setVision(next);
                    if (!next && share === "notes") setSharing("off");
                  }}
                >
                  {status.vision === "watching"
                    ? gt`Stop Ollama`
                    : gt`Analyze every 8s with Ollama`}
                </Button>
                {bridge && (
                  <Button
                    size="xs"
                    variant="outline"
                    aria-pressed={voice}
                    disabled={!voice && (!speech.available || speech.rawAudio || status.paused)}
                    onClick={() => {
                      if (voice) cancelVoice();
                      if (capture.current) setKeys(capture.current, !voice);
                      setVoice(!voice);
                    }}
                  >
                    {voice ? gt`Disable talk key` : gt`Enable talk key`}
                  </Button>
                )}
                <Button
                  size="xs"
                  variant="outline"
                  disabled={settings.provider === "off"}
                  aria-pressed={speak}
                  onClick={() => {
                    last.current = reply?.id ?? null;
                    if (speak) hush();
                    setSpeak(!speak);
                  }}
                >
                  {speak ? gt`Mute replies` : gt`Read replies`}
                </Button>
              </div>
              <p className="text-muted-foreground">
                {gt`Ollama uses 127.0.0.1:11434. Private keeps frames and notes out of chat.`}{" "}
                {bridge &&
                  (voice
                    ? gt`Ctrl+Shift+F9 starts dictation. Press again to send. Ctrl+Shift+F10 stops sharing.`
                    : gt`Ctrl+Shift+F10 stops sharing.`)}
                {settings.provider === "off" && (
                  <> {gt`Enable Read Aloud in settings for spoken replies.`}</>
                )}
              </p>
            </>
          )}
          {note && <p role="status">{note}</p>}
        </div>
      )}
    </>
  );
}
