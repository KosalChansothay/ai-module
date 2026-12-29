"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, Pause, Play, RefreshCw } from "lucide-react";
import { ActiveFileBar } from "@/features/asr/components/ActiveFileBar";
import { AudioComparison } from "@/features/asr/components/AudioComparison";
import { CompareReference } from "@/features/asr/components/CompareReference";
import { SourceCards } from "@/features/asr/components/SourceCards";
import { StatsStrip } from "@/features/asr/components/StatsStrip";
import { TranscriptCard } from "@/features/asr/components/TranscriptCard";
import { WaveformPlayer } from "@/features/asr/components/WaveformPlayer";
import { useAsrBackend, useAsrSession } from "@/features/asr/hooks/useAsrStream";
import { useAudioPlayer } from "@/features/asr/hooks/useAudioPlayer";
import {
  downloadTextFile,
  fileStem,
  formatCode,
  segmentsToSrt,
} from "@/features/asr/lib/format";
import type { ToastMessage } from "@/features/asr/lib/types";

const MAX_FILE_BYTES = 100 * 1024 * 1024;

interface AsrPlaygroundProps {
  theme: "light" | "dark";
}

export function AsrPlayground({ theme }: AsrPlaygroundProps) {
  const { info, connected, checking, refresh } = useAsrBackend();
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [copied, setCopied] = useState(false);
  const toastSeq = useRef(0);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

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

  const { state, startFile, startMic, stopMic, cancel, reset } = useAsrSession(info, pushToast);
  const player = useAudioPlayer(state.fileUrl, state.duration);

  const handleFileInput = useCallback(
    (file: File | null | undefined) => {
      if (!file) return;
      if (!connected) {
        pushToast("ASR API is offline. Start it and try again.", "error");
        return;
      }
      if (file.size <= 0) {
        pushToast("That file is empty.", "error");
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        pushToast("Audio files must be 100 MB or smaller.", "error");
        return;
      }
      setCopied(false);
      void startFile(file);
    },
    [connected, pushToast, startFile],
  );

  const handleStartMic = useCallback(() => {
    if (!connected) {
      pushToast("ASR API is offline. Start it and try again.", "error");
      return;
    }
    setCopied(false);
    void startMic();
  }, [connected, pushToast, startMic]);

  const handleStopMic = useCallback(() => {
    void stopMic();
  }, [stopMic]);

  const handleCancel = useCallback(() => {
    cancel();
  }, [cancel]);

  const handleReset = useCallback(() => {
    reset();
    setCopied(false);
  }, [reset]);

  const handleReplace = useCallback(() => {
    replaceInputRef.current?.click();
  }, []);

  const handleCopy = useCallback(async () => {
    const text = state.text || state.partialText;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      pushToast("Transcript copied to clipboard.");
      if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      pushToast("Could not copy transcript.", "error");
    }
  }, [pushToast, state.partialText, state.text]);

  const handleDownloadTxt = useCallback(() => {
    const text = state.text || state.partialText;
    if (!text) return;
    downloadTextFile(`${fileStem(state.fileName)}.txt`, `${text}\n`);
    pushToast("Transcript downloaded.");
  }, [pushToast, state.fileName, state.partialText, state.text]);

  const handleDownloadSrt = useCallback(() => {
    if (state.segments.length === 0) {
      pushToast("No timed segments are available for SRT export.", "error");
      return;
    }
    downloadTextFile(`${fileStem(state.fileName)}.srt`, segmentsToSrt(state.segments));
    pushToast("Subtitles downloaded.");
  }, [pushToast, state.fileName, state.segments]);

  const handleSeekWord = useCallback(
    (time: number) => {
      player.seek(time);
    },
    [player],
  );

  const showSources = state.source === null || state.status === "recording";
  const showSession = !showSources;
  const showPlayer =
    showSession && (Boolean(state.fileUrl) || Boolean(state.peaks) || state.duration > 0);
  const showStats =
    showSession &&
    (state.status === "transcribing" ||
      state.status === "complete" ||
      state.status === "cancelled" ||
      state.status === "error");
  const showAudioComparison =
    showSession &&
    (state.status === "preparing" ||
      state.status === "transcribing" ||
      Boolean(state.peaks) ||
      Boolean(state.spectrogram));
  const showCompare =
    showSession &&
    (state.status === "complete" || state.status === "cancelled" || state.status === "error") &&
    (state.text.trim().length > 0 || state.partialText.trim().length > 0);

  const modelLabel = info?.model ? info.model.split(" · ")[0] : "kiri-asr";
  const languageCode = state.language || info?.language || null;
  const languageLabel = languageCode
    ? info?.languages.find(
        (language) => formatCode(language.code) === formatCode(languageCode),
      )?.name || formatCode(languageCode).toUpperCase()
    : "";

  let statusText = "Ready for a test";
  let statusDot = "dot-green";
  if (state.status === "preparing") {
    statusText = "Preparing audio…";
    statusDot = "dot-amber";
  } else if (state.status === "recording") {
    statusText = "Recording audio";
    statusDot = "dot-red";
  } else if (state.status === "transcribing") {
    statusText = `Transcribing with ${modelLabel}…`;
    statusDot = "dot-amber";
  } else if (state.status === "complete") {
    statusText = "Test completed";
    statusDot = "dot-green";
  } else if (state.status === "cancelled") {
    statusText = "Test cancelled";
    statusDot = "dot-neutral";
  } else if (state.status === "error") {
    statusText = "Something went wrong";
    statusDot = "dot-red";
  } else if (!connected) {
    statusText = checking ? "Connecting to API…" : "API offline";
    statusDot = "dot-amber";
  }

  const apiLabel = connected ? "API ready" : checking ? "Checking API" : "API offline";
  const apiClass = connected
    ? "api-pill api-pill-ready"
    : checking
      ? "api-pill api-pill-pending"
      : "api-pill api-pill-offline";

  const streamingWaveform = state.status === "preparing" || state.status === "transcribing";
  const canPlay =
    Boolean(state.fileUrl) && state.status !== "preparing" && state.status !== "transcribing";

  return (
    <>
      <section className="mb-6 mt-2 flex flex-wrap items-end justify-between gap-5 sm:mb-8">
        <div>
          <div className="eyebrow">SPEECH RECOGNITION · HOMELAB</div>
          <h1 className="mt-3 max-w-[820px] text-[38px] font-semibold leading-[1.02] tracking-[-0.045em] sm:text-[54px]">
            Kiri Speech to Text
          </h1>
          <p className="mt-4 max-w-[560px] text-[14.5px] leading-6 text-[var(--text-2)] sm:text-[15px]">
            Upload or record Khmer &amp; English audio, watch the transcript stream in live, and
            inspect model performance.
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

      <input
        ref={replaceInputRef}
        type="file"
        accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac,.webm,.aac"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          handleFileInput(file);
        }}
      />

      <audio
        ref={player.audioRef}
        src={state.fileUrl ?? undefined}
        preload="metadata"
        onTimeUpdate={player.onTimeUpdate}
        onEnded={player.onEnded}
        onLoadedMetadata={player.onLoadedMetadata}
        hidden
      />

      <div className="flex min-w-0 flex-col gap-4">
        {showSources ? (
          <SourceCards
            recording={state.status === "recording"}
            micActive={state.micActive}
            recordingMs={state.recordingMs}
            micLevels={state.micLevels}
            uploadDisabled={state.status === "recording"}
            onUploadFile={handleFileInput}
            onStartMic={handleStartMic}
            onStopMic={handleStopMic}
          />
        ) : null}

        {showSession ? (
          <ActiveFileBar
            state={state}
            modelLabel={modelLabel}
            onReplace={handleReplace}
            onCancel={handleCancel}
            onReset={handleReset}
          />
        ) : null}

        {showPlayer ? (
          <WaveformPlayer
            peaks={state.peaks}
            duration={state.duration}
            currentTime={player.currentTime}
            playing={player.playing}
            status={state.status}
            theme={theme}
            canPlay={canPlay}
            streaming={streamingWaveform}
            streamProgress={state.streamProgress}
            syncTick={state.partialTick}
            onTogglePlay={player.toggle}
            onSeek={player.seek}
          />
        ) : null}

        <TranscriptCard
          state={state}
          modelLabel={modelLabel}
          languageLabel={languageLabel}
          copied={copied}
          onCopy={() => void handleCopy()}
          onDownloadTxt={handleDownloadTxt}
          onDownloadSrt={handleDownloadSrt}
          onSeekWord={handleSeekWord}
        />

        {showStats ? <StatsStrip state={state} languageLabel={languageLabel} /> : null}

        {showAudioComparison ? (
          <AudioComparison
            state={state}
            theme={theme}
            playing={player.playing}
            currentTime={player.currentTime}
            onTogglePlay={player.toggle}
            onSeek={player.seek}
            canPlay={canPlay}
          />
        ) : null}

        {showCompare ? (
          <CompareReference hypothesis={state.text || state.partialText} />
        ) : null}
      </div>

      <div className="fixed right-3 top-1/2 z-40 hidden -translate-y-1/2 flex-col items-center gap-1 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow)] xl:flex">
        <button
          type="button"
          className="dock-btn"
          onClick={() => document.getElementById("transcript")?.scrollIntoView({ behavior: "smooth" })}
          aria-label="Jump to transcript"
          title="Jump to transcript"
        >
          <ChevronLeft size={16} />
        </button>
        <button
          type="button"
          className="dock-btn dock-btn-play"
          onClick={player.toggle}
          disabled={!canPlay}
          aria-label={player.playing ? "Pause audio" : "Play audio"}
          title={player.playing ? "Pause" : "Play"}
        >
          {player.playing ? (
            <Pause size={14} fill="currentColor" strokeWidth={0} />
          ) : (
            <Play size={14} fill="currentColor" strokeWidth={0} className="translate-x-[1px]" />
          )}
        </button>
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
