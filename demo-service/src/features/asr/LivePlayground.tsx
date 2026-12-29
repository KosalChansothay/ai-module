"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Check,
  Copy,
  Download,
  LoaderCircle,
  Mic,
  RefreshCw,
  RotateCcw,
  Square,
} from "lucide-react";
import { RecordingBars } from "@/features/asr/components/SourceCards";
import { useAsrLive } from "@/features/asr/hooks/useAsrLive";
import { useAsrBackend } from "@/features/asr/hooks/useAsrStream";
import {
  downloadTextFile,
  formatCode,
  formatPlayerTime,
  formatRecClock,
} from "@/features/asr/lib/format";
import type { ToastMessage } from "@/features/asr/lib/types";

export function LivePlayground() {
  const { info, connected, checking, refresh } = useAsrBackend();
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [copied, setCopied] = useState(false);
  const toastSeq = useRef(0);
  const copyTimerRef = useRef<number | null>(null);
  const transcriptRef = useRef<HTMLDivElement | null>(null);
  const segmentsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const pushToast = useCallback((text: string, tone: "default" | "error" = "default") => {
    const id = ++toastSeq.current;
    setToasts((previous) => [...previous.slice(-2), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((previous) => previous.filter((toast) => toast.id !== id));
    }, 3400);
  }, []);

  const { state, start, stop, reset } = useAsrLive(info, pushToast);

  const listening = state.status === "listening";
  const transitioning = state.status === "connecting" || state.status === "finishing";
  const hasContent = state.text.trim().length > 0;
  const hasSession = state.status !== "idle";

  useEffect(() => {
    if (state.status !== "listening" && state.status !== "finishing") return;
    const transcript = transcriptRef.current;
    if (transcript) transcript.scrollTop = transcript.scrollHeight;
    const segments = segmentsRef.current;
    if (segments) segments.scrollTop = segments.scrollHeight;
  }, [state.text, state.segments, state.status]);

  const handleToggle = useCallback(() => {
    if (state.status === "listening") {
      stop();
      return;
    }
    if (state.status === "connecting" || state.status === "finishing") return;
    if (!connected) {
      pushToast("ASR API is offline. Start it and try again.", "error");
      return;
    }
    setCopied(false);
    void start();
  }, [connected, pushToast, start, state.status, stop]);

  const handleReset = useCallback(() => {
    reset();
    setCopied(false);
  }, [reset]);

  const handleCopy = useCallback(async () => {
    if (!state.text.trim()) return;
    try {
      await navigator.clipboard.writeText(state.text);
      setCopied(true);
      pushToast("Transcript copied to clipboard.");
      if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      pushToast("Could not copy transcript.", "error");
    }
  }, [pushToast, state.text]);

  const handleDownload = useCallback(() => {
    if (!state.text.trim()) return;
    downloadTextFile("live-transcript.txt", `${state.text.trim()}\n`);
    pushToast("Transcript downloaded.");
  }, [pushToast, state.text]);

  const modelLabel = info?.model ? info.model.split(" · ")[0] : "kiri-asr";
  const languageCode = info?.language || null;
  const languageLabel = languageCode
    ? info?.languages.find(
        (language) => formatCode(language.code) === formatCode(languageCode),
      )?.name || formatCode(languageCode).toUpperCase()
    : "";
  const wordCount =
    state.words.length > 0
      ? state.words.length
      : hasContent
        ? state.text.trim().split(/\s+/).length
        : 0;
  const streamLabel = state.sampleRate
    ? `${(state.sampleRate / 1000).toFixed(1).replace(/\.0$/, "")} kHz stream`
    : "real-time factor";

  let statusText = "Ready to listen";
  let statusDot = "dot-green";
  if (state.status === "connecting") {
    statusText = "Connecting…";
    statusDot = "dot-amber";
  } else if (state.status === "listening") {
    statusText = "Listening live";
    statusDot = "dot-red";
  } else if (state.status === "finishing") {
    statusText = "Finishing transcript…";
    statusDot = "dot-amber";
  } else if (state.status === "complete") {
    statusText = "Session completed";
    statusDot = "dot-green";
  } else if (state.status === "error") {
    statusText = "Something went wrong";
    statusDot = "dot-red";
  } else if (!connected) {
    statusText = checking ? "Connecting to API…" : "API offline";
    statusDot = "dot-amber";
  }

  let hint = "Click the mic and start speaking.";
  if (state.status === "connecting") {
    hint = "Requesting microphone and opening the stream…";
  } else if (state.status === "listening") {
    hint = "Streaming microphone audio to Kiri in real time.";
  } else if (state.status === "finishing") {
    hint = "Finalizing the transcript with Kiri…";
  } else if (state.status === "complete") {
    hint = "Session finished. Start again to record a new take.";
  } else if (state.status === "error") {
    hint = state.error || "Live transcription failed.";
  }

  const recLabel = listening
    ? "Stop and finish transcription"
    : transitioning
      ? "Please wait"
      : state.status === "complete" || state.status === "error"
        ? "Start a new transcription"
        : "Start live transcription";

  const apiLabel = connected ? "API ready" : checking ? "Checking API" : "API offline";
  const apiClass = connected
    ? "api-pill api-pill-ready"
    : checking
      ? "api-pill api-pill-pending"
      : "api-pill api-pill-offline";

  return (
    <>
      <section className="mb-6 mt-2 flex flex-wrap items-end justify-between gap-5 sm:mb-8">
        <div>
          <div className="eyebrow">REAL-TIME SPEECH RECOGNITION · HOMELAB</div>
          <h1 className="mt-3 max-w-[820px] text-[38px] font-semibold leading-[1.02] tracking-[-0.045em] sm:text-[54px]">
            Real-time Transcription
          </h1>
          <p className="mt-4 max-w-[560px] text-[14.5px] leading-6 text-[var(--text-2)] sm:text-[15px]">
            Speak into your microphone and watch Kiri transcribe live, splitting the stream into
            timed segments as you pause.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={apiClass}
            onClick={() => void refresh()}
            title="Re-check the ASR backend"
            aria-label={`${apiLabel}. Click to re-check.`}
          >
            <span className={`status-dot ${connected ? "dot-green" : "dot-amber"}`} />
            <span>{apiLabel}</span>
            <RefreshCw
              size={11}
              className={checking ? "spin" : "opacity-50 transition-opacity"}
            />
          </button>
          <div className="status-pill">
            <span className={`status-dot ${statusDot}`} />
            {statusText}
          </div>
        </div>
      </section>

      <div className="flex min-w-0 flex-col gap-4">
        <section className="panel p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-4 sm:gap-x-5">
            <div className="relative flex h-[152px] w-[152px] shrink-0 items-center justify-center">
              {listening ? (
                <>
                  <span className="rec-ring rec-ring-outer" aria-hidden="true" />
                  <span className="rec-ring rec-ring-inner" aria-hidden="true" />
                </>
              ) : null}
              <button
                type="button"
                className={`rec-button ${listening ? "is-recording" : ""}`}
                onClick={handleToggle}
                disabled={transitioning}
                aria-label={recLabel}
                title={recLabel}
              >
                {listening ? (
                  <Square size={18} fill="currentColor" strokeWidth={0} />
                ) : transitioning ? (
                  <LoaderCircle size={21} className="spin" />
                ) : (
                  <Mic size={21} />
                )}
              </button>
            </div>

            <div className="min-w-[220px] flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-[15px] font-semibold tracking-[-0.01em]">Live microphone</h2>
                {listening ? (
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.08em] text-[var(--red)]">
                    <span className="rec-dot" />
                    REC
                  </span>
                ) : null}
                {state.status === "complete" ? <span className="badge-soft">FINAL</span> : null}
              </div>
              <p className="mt-1 text-[12.5px] leading-5 text-[var(--text-3)]">{hint}</p>
              <div className="mt-4 max-w-[420px]">
                <RecordingBars levels={state.micLevels} live={listening} />
              </div>
            </div>

            <div className="flex items-center gap-4 self-center">
              <div className="text-right">
                <div className="text-[26px] font-semibold leading-none tracking-[-0.03em] tabular-nums">
                  {formatRecClock(state.elapsedMs)}
                </div>
                <div className="eyebrow mt-2">elapsed</div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleReset}
                disabled={!hasSession || state.status === "connecting"}
                title="Clear this session"
              >
                <RotateCcw size={13} />
                Reset
              </button>
            </div>
          </div>
        </section>

        <section className="panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <AudioLines size={15} className="text-[var(--text-3)]" aria-hidden="true" />
              <span className="eyebrow">Live transcript</span>
              <span className="badge-neutral">{modelLabel}</span>
              {languageLabel ? <span className="badge-neutral">{languageLabel}</span> : null}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void handleCopy()}
                disabled={!hasContent}
                title="Copy transcript"
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleDownload}
                disabled={!hasContent}
                title="Download transcript as text"
              >
                <Download size={13} />
                Download
              </button>
            </div>
          </div>

          <div className="px-4 py-4 sm:px-5">
            {hasContent ? (
              <div
                ref={transcriptRef}
                className="live-transcript transcript-text thin-scroll"
                aria-live="polite"
              >
                {state.text}
                {listening ? <span className="live-caret" aria-hidden="true" /> : null}
              </div>
            ) : (
              <div className="live-empty">
                <AudioLines size={20} aria-hidden="true" />
                <span>
                  {listening
                    ? "Listening — start speaking…"
                    : state.status === "finishing"
                      ? "Finishing the transcript…"
                      : "Your live transcript will appear here as you speak."}
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-px border-t border-[var(--border)] bg-[var(--border)] sm:grid-cols-4">
            <div className="stat-cell">
              <span className="stat-label">AUDIO</span>
              <span className="stat-value tabular-nums">{formatPlayerTime(state.duration)}</span>
              <span className="stat-hint">duration captured</span>
            </div>
            <div className="stat-cell">
              <span className="stat-label">SEGMENTS</span>
              <span className="stat-value tabular-nums">{state.segments.length}</span>
              <span className="stat-hint">split at pauses</span>
            </div>
            <div className="stat-cell">
              <span className="stat-label">WORDS</span>
              <span className="stat-value tabular-nums">{wordCount}</span>
              <span className="stat-hint">decoded tokens</span>
            </div>
            <div className="stat-cell">
              <span className="stat-label">RTF</span>
              <span className="stat-value tabular-nums">
                {state.rtf != null ? `${state.rtf.toFixed(2)}×` : "—"}
              </span>
              <span className="stat-hint">{streamLabel}</span>
            </div>
          </div>
        </section>

        {state.segments.length > 0 ? (
          <section className="panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2">
                <span className="eyebrow">Segments</span>
                <span className="badge-neutral">{state.segments.length}</span>
              </div>
              {listening ? (
                <span className="text-[11.5px] text-[var(--text-3)]">Updates as you speak</span>
              ) : null}
            </div>
            <div
              ref={segmentsRef}
              className="live-segments thin-scroll border-t border-[var(--border)]"
            >
              {state.segments.map((segment, index) => (
                <div key={`${index}-${segment.start}`} className="live-segment">
                  <span className="live-segment-time">
                    {formatPlayerTime(segment.start)} – {formatPlayerTime(segment.end)}
                  </span>
                  <span className="min-w-0 flex-1 text-[var(--text)]">{segment.text}</span>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>

      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast ${toast.tone === "error" ? "toast-error" : "toast-default"}`}
            role="status"
          >
            {toast.text}
          </div>
        ))}
      </div>
    </>
  );
}
