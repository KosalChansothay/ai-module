"use client";

import { useCallback, useEffect, useRef } from "react";

const FALLBACK_HEIGHTS = Array.from({ length: 92 }, (_, i) => {
  const a = Math.abs(Math.sin(i * 1.71) * Math.cos(i * 0.43));
  const b = Math.abs(Math.sin(i * 0.29 + 1.2));
  const envelope = 0.35 + 0.65 * Math.abs(Math.sin(i * 0.11 + 0.6));
  return Math.max(0.14, Math.min(1, (0.26 + a * 0.62 + b * 0.18) * envelope));
});

interface WaveformCanvasProps {
  peaks: number[] | null;
  duration: number;
  currentTime: number;
  onSeek?: (time: number) => void;
  height?: number;
  theme: string;
  animated?: boolean;
  compact?: boolean;
  streaming?: boolean;
  streamProgress?: number | null;
  syncTick?: number;
}

export function WaveformCanvas({
  peaks,
  duration,
  currentTime,
  onSeek,
  height = 72,
  theme,
  animated = false,
  compact = false,
  streaming = false,
  streamProgress = null,
  syncTick = 0,
}: WaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const smoothRef = useRef(0);
  const prevStreamingRef = useRef(false);
  const pulseStartRef = useRef(-1000);
  const lastTickRef = useRef(syncTick);

  const drawFrame = useCallback(
    (now: number) => {
      const canvas = canvasRef.current;
      const wrap = wrapRef.current;
      if (!canvas || !wrap || !peaks || peaks.length === 0) return;
      const rect = wrap.getBoundingClientRect();
      const cssWidth = Math.max(1, rect.width);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = Math.max(1, Math.round(cssWidth * dpr));
      const H = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, W, H);

      const styles = getComputedStyle(document.documentElement);
      const muted = styles.getPropertyValue("--wave-muted").trim() || "#cbd5e1";
      const active = styles.getPropertyValue("--wave-active").trim() || "#0f172a";
      const glow = styles.getPropertyValue("--wave-glow").trim() || "rgba(37, 99, 235, 0.16)";

      if (streaming && !prevStreamingRef.current) {
        smoothRef.current = 0;
      }
      prevStreamingRef.current = streaming;

      if (syncTick !== lastTickRef.current) {
        lastTickRef.current = syncTick;
        pulseStartRef.current = now;
      }
      const sincePulse = now - pulseStartRef.current;
      const pulse = sincePulse >= 0 && sincePulse < 520 ? 1 - sincePulse / 520 : 0;

      let progress: number;
      if (streaming) {
        if (streamProgress != null && duration > 0) {
          const target = Math.max(0, Math.min(1, streamProgress));
          smoothRef.current += (target - smoothRef.current) * 0.16;
          if (Math.abs(target - smoothRef.current) < 0.001) smoothRef.current = target;
          progress = smoothRef.current;
        } else {
          const phase = (now % 2200) / 2200;
          const triangle = phase < 0.5 ? phase * 2 : 2 - phase * 2;
          progress = 0.06 + triangle * 0.88;
          smoothRef.current = progress;
        }
      } else {
        progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
        smoothRef.current = progress;
      }

      const center = H / 2;
      const amp = H * 0.42;
      const step = Math.max(2, Math.round(3 * dpr));
      const barW = Math.max(1, Math.round((compact ? 1.5 : 2) * dpr));
      const progressX = progress * W;
      const trailWidth = Math.max(18 * dpr, W * 0.16);

      if (streaming) {
        const haloWidth = Math.max(22 * dpr, W * 0.06);
        const halo = ctx.createLinearGradient(
          progressX - haloWidth,
          0,
          progressX + haloWidth,
          0,
        );
        halo.addColorStop(0, "rgba(0, 0, 0, 0)");
        halo.addColorStop(0.5, glow);
        halo.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = halo;
        ctx.fillRect(progressX - haloWidth, 0, haloWidth * 2, H);
      }

      for (let x = 0; x < W; x += step) {
        const idx = Math.min(peaks.length - 1, Math.floor((x / W) * peaks.length));
        let p = Math.max(0.025, Math.min(1, peaks[idx] || 0));
        const distance = progressX - x;
        if (streaming && distance >= 0) {
          const band = Math.max(0, 1 - distance / trailWidth);
          const wobble = Math.sin(now / 190 - x / (16 * dpr));
          const boost =
            1 +
            band * (0.11 + 0.09 * wobble) +
            (distance < W * 0.045 ? pulse * 0.16 : 0);
          p = Math.min(1, p * boost);
        }
        const half = Math.max(0.75 * dpr, p * amp);
        const isPlayed = x + barW / 2 <= progressX;
        ctx.fillStyle = isPlayed ? active : muted;
        ctx.fillRect(x, center - half, barW, half * 2);
      }

      if (streaming) {
        const lineW = Math.max(1, 1.6 * dpr);
        ctx.fillStyle = active;
        ctx.globalAlpha = 0.9;
        ctx.fillRect(progressX - lineW / 2, 0, lineW, H);
        ctx.globalAlpha = 1;

        const dotR = (3.1 + pulse * 1.3 + Math.sin(now / 170) * 0.35) * dpr;
        ctx.beginPath();
        ctx.arc(progressX, center, dotR + (5 + pulse * 4) * dpr, 0, Math.PI * 2);
        ctx.fillStyle = glow;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(progressX, center, dotR, 0, Math.PI * 2);
        ctx.fillStyle = active;
        ctx.fill();
      }
    },
    [
      compact,
      currentTime,
      duration,
      height,
      peaks,
      streaming,
      streamProgress,
      syncTick,
      theme,
    ],
  );

  useEffect(() => {
    if (!peaks || peaks.length === 0) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    let raf = 0;
    let resizeRaf = 0;
    const loop = (now: number) => {
      drawFrame(now);
      if (streaming) raf = requestAnimationFrame(loop);
    };
    drawFrame(performance.now());
    if (streaming) raf = requestAnimationFrame(loop);

    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => drawFrame(performance.now()));
    });
    observer.observe(wrap);
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(resizeRaf);
      observer.disconnect();
    };
  }, [drawFrame, peaks, streaming]);

  const seekFromClientX = useCallback(
    (clientX: number, target: HTMLElement) => {
      if (!onSeek || duration <= 0) return;
      const rect = target.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      onSeek(ratio * duration);
    },
    [duration, onSeek],
  );

  if (!peaks || peaks.length === 0) {
    return (
      <div
        ref={wrapRef}
        className={`wave-empty ${animated || streaming ? "is-animated" : ""}`}
        style={{ height }}
        aria-hidden="true"
      >
        {FALLBACK_HEIGHTS.map((h, i) => (
          <span
            key={i}
            className="wave-bar"
            style={{ height: `${Math.round(h * 82)}%`, animationDelay: `${(i % 18) * 70}ms` }}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      ref={wrapRef}
      className={`wave-canvas-wrap ${onSeek ? "is-seekable" : ""}`}
      style={{ height }}
      role="slider"
      aria-label="Audio waveform position"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(currentTime)}
      tabIndex={onSeek ? 0 : -1}
      onPointerDown={(event) => {
        if (!onSeek || duration <= 0) return;
        draggingRef.current = true;
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          /* noop */
        }
        seekFromClientX(event.clientX, event.currentTarget);
      }}
      onPointerMove={(event) => {
        if (!draggingRef.current) return;
        seekFromClientX(event.clientX, event.currentTarget);
      }}
      onPointerUp={(event) => {
        draggingRef.current = false;
        try {
          event.currentTarget.releasePointerCapture(event.pointerId);
        } catch {
          /* noop */
        }
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
      }}
      onKeyDown={(event) => {
        if (!onSeek || duration <= 0) return;
        if (event.key === "ArrowRight") {
          event.preventDefault();
          onSeek(Math.min(duration, currentTime + Math.max(0.5, duration * 0.02)));
        } else if (event.key === "ArrowLeft") {
          event.preventDefault();
          onSeek(Math.max(0, currentTime - Math.max(0.5, duration * 0.02)));
        }
      }}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
