"use client";

import { useCallback, useEffect, useRef } from "react";
import type { SpectrogramData } from "@/features/asr/lib/types";

interface SpectrogramCanvasProps {
  data: SpectrogramData | null;
  height?: number;
  theme: string;
}

export function SpectrogramCanvas({ data, height = 120, theme }: SpectrogramCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap || !data || data.cols <= 0 || data.rows <= 0) return;
    const rect = wrap.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.max(1, Math.round(Math.max(1, rect.width) * dpr));
    const H = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);

    const fg = theme === "dark" ? "148, 163, 184" : "15, 23, 42";
    const cellW = W / data.cols;
    const cellH = H / data.rows;
    for (let r = 0; r < data.rows; r++) {
      const y = H - (r + 1) * cellH;
      for (let c = 0; c < data.cols; c++) {
        const v = data.data[r * data.cols + c] || 0;
        if (v <= 0.015) continue;
        const alpha = Math.pow(v, 1.25) * 0.9;
        ctx.fillStyle = `rgba(${fg}, ${alpha.toFixed(3)})`;
        ctx.fillRect(Math.floor(c * cellW), Math.floor(y), Math.ceil(cellW), Math.ceil(cellH));
      }
    }
  }, [data, height, theme]);

  useEffect(() => {
    draw();
    const wrap = wrapRef.current;
    if (!wrap) return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    });
    observer.observe(wrap);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [draw]);

  if (!data) {
    return (
      <div className="wave-empty is-animated" style={{ height }} aria-hidden="true">
        {Array.from({ length: 92 }, (_, i) => (
          <span
            key={i}
            className="wave-bar"
            style={{
              height: `${Math.round(18 + Math.abs(Math.sin(i * 1.1)) * 55)}%`,
              animationDelay: `${(i % 16) * 80}ms`,
            }}
          />
        ))}
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="wave-canvas-wrap" style={{ height }}>
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
