"use client";

import {
  AudioLines,
  Check,
  Copy,
  Download,
  FileText,
  LoaderCircle,
  TriangleAlert,
} from "lucide-react";
import type { SessionState } from "@/features/asr/lib/types";

interface TranscriptCardProps {
  state: SessionState;
  modelLabel: string;
  languageLabel: string;
  copied: boolean;
  onCopy: () => void;
  onDownloadTxt: () => void;
  onDownloadSrt: () => void;
  onSeekWord: (time: number) => void;
}

function subtitleFor(state: SessionState): string {
  switch (state.status) {
    case "idle":
      return "Your transcription will appear here.";
    case "preparing":
      return "Preparing audio before streaming the transcript.";
    case "recording":
      return "Listening via microphone.";
    case "transcribing":
      return state.source === "mic"
        ? "Finishing microphone capture and streaming the transcript."
        : "Uploading audio and streaming the transcript.";
    case "complete":
      return `Completed ${state.fileName || "audio"} â€” Original audio`;
    case "cancelled":
      return "Transcription cancelled â€” partial output below.";
    case "error":
      return "Transcription failed.";
    default:
      return "";
  }
}

function renderWords(state: SessionState, onSeekWord: (time: number) => void) {
  const sep = state.separator ?? " ";
  const joined = state.words
    .map((word) => word.text)
    .join(sep === "" ? "" : sep)
    .replace(/\s+/g, " ")
    .trim();
  const plain = state.text.replace(/\s+/g, " ").trim();
  if (state.words.length === 0 || joined !== plain) {
    return state.text;
  }
  return state.words.map((word, index) => (
    <span key={`${index}-${word.start}`}>
      <button
        type="button"
        className="word-token"
        onClick={() => onSeekWord(word.start)}
        title={`Seek to ${word.start.toFixed(2)}s`}
      >
        {word.text}
      </button>
      {index < state.words.length - 1 ? (sep === "" ? "" : ` `) : null}
    </span>
  ));
}

export function TranscriptCard({
  state,
  modelLabel,
  languageLabel,
  copied,
  onCopy,
  onDownloadTxt,
  onDownloadSrt,
  onSeekWord,
}: TranscriptCardProps) {
  const hasSource = state.source !== null && state.status !== "idle";
  const hasText = state.text.trim().length > 0;
  const canDownload = hasText && state.status !== "preparing";
  const isStreamingState =
    state.status === "preparing" || state.status === "recording" || state.status === "transcribing";
  const liveLabel =
    state.status === "preparing"
      ? "PREPARING AUDIO"
      : state.status === "recording"
        ? "LIVE MICROPHONE"
        : "STREAMING TRANSCRIPT";
  const elapsedSeconds =
    state.status === "recording" ? state.recordingMs / 1000 : state.elapsedMs / 1000;
  const showLiveTimer =
    state.status === "transcribing" || state.status === "recording";
  const streamingText = state.partialText;
  const hasStreamingText = streamingText.trim().length > 0;

  return (
    <section id="transcript" className="panel scroll-mt-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[18px] font-semibold tracking-[-0.015em]">Transcript</h2>
          <p className="mt-1 text-[13px] leading-5 text-[var(--text-3)]">
            {subtitleFor(state)}
          </p>
        </div>

        {canDownload ? (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-ghost" onClick={onDownloadTxt}>
              <Download size={14} />
              Download
            </button>
            {state.segments.length > 0 ? (
              <button type="button" className="btn btn-ghost" onClick={onDownloadSrt}>
                <FileText size={14} />
                SRT
              </button>
            ) : null}
            <button type="button" className="btn btn-ghost" onClick={onCopy}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "Copied" : "Copy transcript"}
            </button>
          </div>
        ) : null}
      </div>

      {hasSource ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="badge-neutral">{modelLabel}</span>
          <span className="badge-neutral">Original audio</span>
          {languageLabel ? <span className="badge-neutral">{languageLabel}</span> : null}
        </div>
      ) : null}

      <div className="mt-5">
        {state.status === "idle" ? (
          <div className="flex flex-col items-center justify-center py-12 text-center sm:py-16">
            <AudioLines size={28} strokeWidth={1.7} className="text-[var(--text-4)]" />
            <div className="mt-4 text-[13.5px] font-medium text-[var(--text-2)]">
              Ready when you are
            </div>
            <div className="mt-1.5 text-[12.5px] text-[var(--text-3)]">
              Upload a clip and run a test to see the result.
            </div>
          </div>
        ) : null}

        {state.status === "recording" && !hasStreamingText ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <div className="relative flex items-center justify-center">
              <span className="pulse-ring" aria-hidden="true" />
              <AudioLines size={26} strokeWidth={1.7} className="text-[var(--text-3)]" />
            </div>
            <div className="mt-4 text-[13.5px] font-medium text-[var(--text-2)]">
              Listeningâ€¦
            </div>
            <div className="mt-1.5 text-[12.5px] text-[var(--text-3)]">
              Speak into your microphone. The transcript will stream in as you talk.
            </div>
          </div>
        ) : null}

        {isStreamingState && (state.status !== "recording" || hasStreamingText) ? (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="eyebrow flex items-center gap-2">
                <LoaderCircle size={13} className="spin" />
                {liveLabel}
              </div>
              <div className="flex items-center gap-2">
                {showLiveTimer ? (
                  <span className="pill pill-live">LIVE</span>
                ) : null}
                {showLiveTimer ? (
                  <span className="tabular-nums text-[11.5px] text-[var(--text-3)]">
                    {elapsedSeconds.toFixed(1)}s
                  </span>
                ) : null}
              </div>
            </div>

            <div className="mt-3 flex items-center gap-2 text-[12.5px] text-[var(--text-3)]">
              <span>
                {state.status === "preparing"
                  ? "Preparing audio previewâ€¦"
                  : state.status === "recording"
                    ? "Streaming live audioâ€¦"
                    : `Streaming from ${modelLabel}...`}
              </span>
            </div>

            <div className="mt-4">
              {hasStreamingText ? (
                <p className="transcript-text whitespace-pre-wrap break-words text-[15.5px] leading-8 text-[var(--text)]">
                  {streamingText}
                </p>
              ) : (
                <div className="space-y-3" aria-hidden="true">
                  <div className="skeleton-line w-full" />
                  <div className="skeleton-line w-[94%]" />
                  <div className="skeleton-line w-[68%]" />
                </div>
              )}
            </div>
          </div>
        ) : null}

        {state.status === "error" ? (
          <div className="error-box">
            <TriangleAlert size={17} className="mt-0.5 shrink-0" />
            <div>
              <div className="text-[13px] font-semibold">Transcription failed</div>
              <div className="mt-1 text-[12.5px] leading-5">
                {state.error || "Something went wrong while talking to the ASR service."}
              </div>
              <div className="mt-1 text-[12px] opacity-80">
                Check that the backend is running with `make dev`, then try again.
              </div>
            </div>
          </div>
        ) : null}

        {(state.status === "complete" || state.status === "cancelled") && hasText ? (
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="eyebrow">MODEL OUTPUT</span>
              <span className="badge-neutral">{modelLabel}</span>
            </div>
            <p className="transcript-text whitespace-pre-wrap break-words text-[15.5px] leading-8 text-[var(--text)]">
              {renderWords(state, onSeekWord)}
            </p>
          </div>
        ) : null}

        {(state.status === "complete" || state.status === "cancelled") && !hasText ? (
          <div className="flex flex-col items-center justify-center py-9 text-center">
            <AudioLines size={24} strokeWidth={1.7} className="text-[var(--text-4)]" />
            <div className="mt-3 text-[13px] font-medium text-[var(--text-2)]">
              No speech detected
            </div>
            <div className="mt-1 text-[12.5px] text-[var(--text-3)]">
              The audio decoded, but the model returned an empty transcript.
            </div>
          </div>
        ) : null}

        {state.status === "cancelled" && !hasText ? (
          <p className="mt-2 text-[13px] text-[var(--text-3)]">
            The transcription was cancelled before any output was produced.
          </p>
        ) : null}
      </div>
    </section>
  );
}
