"use client";

import { FileAudio, X } from "lucide-react";
import { formatBytes } from "@/features/asr/lib/format";
import type { SessionState } from "@/features/asr/lib/types";

interface ActiveFileBarProps {
  state: SessionState;
  onReplace: () => void;
  onCancel: () => void;
  onReset: () => void;
  modelLabel: string;
}

function statusPillClass(status: SessionState["status"]): string {
  switch (status) {
    case "complete":
      return "pill pill-green";
    case "transcribing":
    case "preparing":
      return "pill pill-amber";
    case "error":
      return "pill pill-red";
    case "cancelled":
      return "pill pill-neutral";
    default:
      return "pill pill-neutral";
  }
}

export function ActiveFileBar({
  state,
  onReplace,
  onCancel,
  onReset,
  modelLabel,
}: ActiveFileBarProps) {
  const statusLabel =
    state.status === "preparing"
      ? "PREPARING"
      : state.status === "transcribing"
        ? "TRANSCRIBING"
        : state.status === "complete"
          ? "COMPLETE"
          : state.status === "cancelled"
            ? "CANCELLED"
            : state.status === "error"
              ? "ERROR"
              : "READY";

  const subtitle =
    state.status === "preparing"
      ? "preparing compatible previewâ€¦"
      : state.status === "transcribing"
        ? state.source === "mic"
          ? `streaming from ${modelLabel}...`
          : "uploading and streaming the transcript..."
        : state.status === "complete"
          ? `${formatBytes(state.fileSize)}${state.duration > 0 ? ` Â· ${state.segments.length || "no"} segments` : ""}`
          : state.status === "cancelled"
            ? "transcription stopped"
            : state.status === "error"
              ? state.error || "transcription failed"
              : "ready";

  const isTranscribing = state.status === "transcribing" || state.status === "preparing";
  const showCancel = isTranscribing && state.status === "transcribing";

  return (
    <section className="panel flex flex-wrap items-center gap-3 px-4 py-3.5 sm:flex-nowrap">
      <div className="file-chip" aria-hidden="true">
        <FileAudio size={17} />
      </div>

      <div className="min-w-0 flex-1">
        <div className="truncate text-[14px] font-semibold tracking-[-0.01em]">
          {state.fileName || "Audio file"}
        </div>
        <div className="mt-0.5 truncate text-[12px] text-[var(--text-3)]">{subtitle}</div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className={statusPillClass(state.status)}>
          {state.status === "transcribing" || state.status === "preparing" ? (
            <span className="status-dot dot-amber" />
          ) : state.status === "complete" ? (
            <span className="status-dot dot-green" />
          ) : state.status === "error" ? (
            <span className="status-dot dot-red" />
          ) : null}
          {statusLabel}
        </span>
        {showCancel ? (
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        ) : null}
        <button type="button" className="btn btn-ghost" onClick={onReplace}>
          Replace file
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onReset}
          aria-label="Remove and start over"
          title="Remove and start over"
        >
          <X size={16} />
        </button>
      </div>
    </section>
  );
}
