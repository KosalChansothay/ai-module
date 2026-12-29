"use client";

import { useRef, useState } from "react";
import { Mic, Music, Square, Upload } from "lucide-react";
import { formatRecClock } from "@/features/asr/lib/format";

interface SourceCardsProps {
  recording: boolean;
  micActive: boolean;
  recordingMs: number;
  micLevels: number[];
  uploadDisabled?: boolean;
  onUploadFile: (file: File) => void;
  onStartMic: () => void;
  onStopMic: () => void;
}

const IDLE_BARS = Array.from({ length: 46 }, (_, i) => {
  const v = 0.18 + 0.72 * Math.abs(Math.sin(i * 1.37) * Math.cos(i * 0.41));
  return Math.max(0.12, Math.min(1, v));
});

export function RecordingBars({ levels, live }: { levels: number[]; live: boolean }) {
  const bars =
    levels.length > 0
      ? [...IDLE_BARS.slice(0, Math.max(0, 46 - levels.length)), ...levels.slice(-46)]
      : IDLE_BARS;
  return (
    <div className={`rec-bars ${live ? "is-live" : ""}`} aria-hidden="true">
      {bars.map((level, i) => {
        const shaped = 0.16 + Math.min(1, level * 1.7) * 0.84;
        return (
          <span
            key={i}
            className="rec-bar"
            style={{ height: `${Math.round(shaped * 100)}%` }}
          />
        );
      })}
    </div>
  );
}

export function SourceCards({
  recording,
  micActive,
  recordingMs,
  micLevels,
  uploadDisabled = false,
  onUploadFile,
  onStartMic,
  onStopMic,
}: SourceCardsProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const pickup = (file: File | null | undefined) => {
    if (!file) return;
    onUploadFile(file);
  };

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <section className="panel-soft flex flex-col p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <div className="feature-icon" aria-hidden="true">
            <Upload size={17} />
          </div>
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">Upload audio</h2>
        </div>

        <div
          className={`dropzone mt-4 ${dragActive ? "is-drag" : ""} ${
            uploadDisabled ? "is-disabled" : ""
          }`}
          role="button"
          tabIndex={uploadDisabled ? -1 : 0}
          aria-disabled={uploadDisabled}
          onClick={() => {
            if (!uploadDisabled) inputRef.current?.click();
          }}
          onKeyDown={(event) => {
            if (uploadDisabled) return;
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(event) => {
            event.preventDefault();
            if (!uploadDisabled) setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragActive(false);
            if (uploadDisabled) return;
            pickup(event.dataTransfer.files?.[0]);
          }}
        >
          <div className="dropzone-icon" aria-hidden="true">
            <Music size={20} />
          </div>
          <div className="mt-4 text-[15px] font-semibold tracking-[-0.01em]">
            Drop an audio file
          </div>
          <div className="mt-1.5 text-center text-[12px] leading-5 text-[var(--text-3)]">
            WAV, MP3, M4A, OGG or FLAC Â· any sample rate Â· up to 100 MB
          </div>
          <button
            type="button"
            className="btn btn-dark mt-4"
            disabled={uploadDisabled}
            onClick={(event) => {
              event.stopPropagation();
              inputRef.current?.click();
            }}
          >
            Choose File
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac,.webm,.aac"
            className="sr-only"
            disabled={uploadDisabled}
            onChange={(event) => {
              pickup(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </div>
      </section>

      <section className="panel-soft flex flex-col p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <div className="feature-icon" aria-hidden="true">
            <Mic size={17} />
          </div>
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">Record from mic</h2>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center py-8">
          <div className="w-full max-w-[420px]">
            <RecordingBars levels={micLevels} live={recording} />
          </div>

          <div className="mt-7 flex min-h-[22px] items-center gap-3 text-[12px]">
            {recording ? (
              <>
                <span className="flex items-center gap-1.5 font-semibold tracking-[0.08em] text-[var(--red)]">
                  <span className={micActive ? "rec-dot" : "rec-dot opacity-60"} />
                  REC
                </span>
                <span className="tabular-nums text-[15px] font-medium text-[var(--text)]">
                  {formatRecClock(recordingMs)}
                </span>
              </>
            ) : (
              <span className="text-[var(--text-3)]">
                {micActive ? "Starting microphoneâ€¦" : "Ready to capture"}
              </span>
            )}
          </div>

          <div className="relative mt-5 flex items-center justify-center">
            {recording ? (
              <>
                <span className="rec-ring rec-ring-outer" aria-hidden="true" />
                <span className="rec-ring rec-ring-inner" aria-hidden="true" />
              </>
            ) : null}
            <button
              type="button"
              className={`rec-button ${recording ? "is-recording" : ""}`}
              onClick={() => {
                if (recording) onStopMic();
                else onStartMic();
              }}
              aria-label={recording ? "Stop recording" : "Start recording"}
            >
              {recording ? (
                <Square size={18} fill="currentColor" strokeWidth={0} />
              ) : (
                <Mic size={21} />
              )}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
