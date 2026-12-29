"use client";

import {
  formatClockPadded,
  formatCode,
  formatSeconds,
} from "@/features/asr/lib/format";
import type { SessionState } from "@/features/asr/lib/types";

interface StatsStripProps {
  state: SessionState;
  languageLabel: string;
}

interface Cell {
  label: string;
  value: string;
  hint: string;
  emphasis?: boolean;
}

export function StatsStrip({ state, languageLabel }: StatsStripProps) {
  const languageCode = formatCode(state.language);
  const cells: Cell[] = [
    {
      label: "REQUEST TIME",
      value: formatSeconds(state.requestMs),
      hint: "streaming endpoint",
    },
    {
      label: "AUDIO LENGTH",
      value: state.duration > 0 ? formatClockPadded(state.duration) : "â€”",
      hint: "decoded sample",
    },
    {
      label: "REAL-TIME FACTOR",
      value: state.rtf != null ? `${state.rtf.toFixed(2)}Ã—` : "â€”",
      hint: "request time / audio",
      emphasis: true,
    },
    {
      label: "ROUND TRIP",
      value: formatSeconds(state.roundTripMs),
      hint: "upload + response",
    },
    {
      label: "LANGUAGE",
      value: languageLabel || "â€”",
      hint: languageCode || "auto",
    },
    {
      label: "SEGMENTS",
      value: state.segments.length > 0 ? String(state.segments.length) : "â€”",
      hint: state.segments.length > 0 ? "timed segments" : "not reported",
    },
  ];

  return (
    <section className="panel grid grid-cols-2 gap-px overflow-hidden bg-[var(--border)] sm:grid-cols-3 lg:grid-cols-6">
      {cells.map((cell) => (
        <div
          key={cell.label}
          className={`stat-cell ${cell.emphasis ? "stat-cell-emphasis" : ""}`}
        >
          <div className="stat-label">{cell.label}</div>
          <div className="stat-value tabular-nums">{cell.value}</div>
          <div className="stat-hint">{cell.hint}</div>
        </div>
      ))}
    </section>
  );
}
