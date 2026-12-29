"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Pause, Play } from "lucide-react";
import { WaveformCanvas } from "./WaveformCanvas";
import { SpectrogramCanvas } from "./SpectrogramCanvas";
import { formatClock } from "@/features/asr/lib/format";
import type { SessionState } from "@/features/asr/lib/types";

interface AudioComparisonProps {
  state: SessionState;
  theme: string;
  playing: boolean;
  currentTime: number;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  canPlay: boolean;
}

type ViewTab = "waveform" | "spectrogram";

export function AudioComparison({
  state,
  theme,
  playing,
  currentTime,
  onTogglePlay,
  onSeek,
  canPlay,
}: AudioComparisonProps) {
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState<ViewTab>("waveform");
  const pending = state.status === "preparing" || state.status === "transcribing";
  const streaming = pending;
  const fileName = state.fileName || "audio";

  return (
    <section className="panel p-4 sm:p-5">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 text-left"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <span className="eyebrow flex items-center gap-2">
          <span className="status-dot dot-blue" />
          AUDIO COMPARISON
        </span>
        <span className="flex items-center gap-2 text-[11.5px] text-[var(--text-3)]">
          <span className="tabular-nums">{formatClock(state.duration)}</span>
          {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </span>
      </button>

      {open ? (
        <div className="mt-4">
          <div className="segmented w-fit">
            <button
              type="button"
              className={`segmented-item ${tab === "waveform" ? "is-active" : ""}`}
              onClick={() => setTab("waveform")}
            >
              Waveform
            </button>
            <button
              type="button"
              className={`segmented-item ${tab === "spectrogram" ? "is-active" : ""}`}
              onClick={() => setTab("spectrogram")}
            >
              Spectrogram
            </button>
          </div>

          <div className="mt-3 rounded-[14px] border border-[var(--border)] bg-[var(--surface-muted)] p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-2)]">
                  01 Â· ORIGINAL
                </span>
                <span className="truncate text-[12px] text-[var(--text-3)]">{fileName}</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onTogglePlay}
                disabled={!canPlay}
              >
                {playing ? <Pause size={12} fill="currentColor" /> : <Play size={12} fill="currentColor" />}
                {playing ? "Pause" : "Play"}
              </button>
            </div>

            {tab === "waveform" ? (
              <WaveformCanvas
                peaks={state.peaks}
                duration={state.duration}
                currentTime={currentTime}
                onSeek={canPlay && !streaming ? onSeek : undefined}
                height={116}
                theme={theme}
                animated={pending}
                compact
                streaming={streaming}
                streamProgress={state.streamProgress}
                syncTick={state.partialTick}
              />
            ) : (
              <SpectrogramCanvas data={state.spectrogram} height={116} theme={theme} />
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
