"use client";

import { Pause, Play } from "lucide-react";
import { WaveformCanvas } from "./WaveformCanvas";
import { formatPlayerTime } from "@/features/asr/lib/format";
import type { SessionStatus } from "@/features/asr/lib/types";

interface WaveformPlayerProps {
  peaks: number[] | null;
  duration: number;
  currentTime: number;
  playing: boolean;
  status: SessionStatus;
  theme: string;
  canPlay: boolean;
  streaming: boolean;
  streamProgress: number | null;
  syncTick: number;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
}

export function WaveformPlayer({
  peaks,
  duration,
  currentTime,
  playing,
  status,
  theme,
  canPlay,
  streaming,
  streamProgress,
  syncTick,
  onTogglePlay,
  onSeek,
}: WaveformPlayerProps) {
  const pending = status === "preparing" || status === "transcribing" || streaming;
  const percent =
    streaming && streamProgress != null ? Math.round(streamProgress * 100) : null;
  return (
    <section className="panel p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="play-btn play-btn-sm"
            onClick={onTogglePlay}
            disabled={!canPlay}
            aria-label={playing ? "Pause audio" : "Play audio"}
          >
            {playing ? (
              <Pause size={12} fill="currentColor" strokeWidth={0} />
            ) : (
              <Play size={12} fill="currentColor" strokeWidth={0} className="translate-x-[1px]" />
            )}
          </button>
          <span className="tabular-nums text-[12.5px] text-[var(--text-2)]">
            {formatPlayerTime(currentTime)}
            <span className="mx-1.5 text-[var(--text-4)]">/</span>
            <span className="text-[var(--text-3)]">{formatPlayerTime(duration)}</span>
          </span>
        </div>
        {streaming ? (
          <span className="flex items-center gap-2 text-[11.5px] font-medium text-[var(--text-3)]">
            <span className="status-dot dot-amber animate-pulse" />
            Streaming audio{percent != null && percent > 0 ? ` Â· ${percent}%` : "â€¦"}
          </span>
        ) : (
          <span className="hidden text-[11.5px] text-[var(--text-3)] sm:block">
            Click the waveform or a word to seek
          </span>
        )}
      </div>
      <WaveformCanvas
        peaks={peaks}
        duration={duration}
        currentTime={currentTime}
        onSeek={canPlay && !streaming ? onSeek : undefined}
        height={70}
        theme={theme}
        animated={pending}
        streaming={streaming}
        streamProgress={streamProgress}
        syncTick={syncTick}
      />
    </section>
  );
}
