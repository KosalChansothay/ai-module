"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getWsUrl } from "@/features/asr/lib/config";
import { TARGET_SAMPLE_RATE } from "@/features/asr/lib/audio";
import { WORKLET_CODE } from "@/features/asr/hooks/useAsrStream";
import type { SegmentItem, ServerInfo, WordItem } from "@/features/asr/lib/types";

export type LiveStatus = "idle" | "connecting" | "listening" | "finishing" | "complete" | "error";

export interface LiveState {
  status: LiveStatus;
  text: string;
  segments: SegmentItem[];
  words: WordItem[];
  duration: number;
  rtf: number | null;
  error: string | null;
  micLevels: number[];
  elapsedMs: number;
  sampleRate: number;
}

interface LiveCapture {
  ctx: AudioContext;
  media: MediaStream;
  node: AudioWorkletNode;
  src: MediaStreamAudioSourceNode;
  sink: GainNode;
  sampleRate: number;
}

interface WsMessage {
  type: "partial" | "final" | "hotwords" | "error";
  text?: string;
  separator?: string;
  duration?: number;
  rtf?: number;
  segments?: SegmentItem[];
  words?: WordItem[];
  message?: string;
}

type NotifyTone = "default" | "error";
type NotifyFn = (text: string, tone?: NotifyTone) => void;

const FINISH_TIMEOUT_MS = 30000;

function createIdleState(): LiveState {
  return {
    status: "idle",
    text: "",
    segments: [],
    words: [],
    duration: 0,
    rtf: null,
    error: null,
    micLevels: [],
    elapsedMs: 0,
    sampleRate: 0,
  };
}

function stopCaptureImmediate(capture: LiveCapture): void {
  try {
    capture.node.port.onmessage = null;
    capture.node.disconnect();
  } catch {
    /* already disconnected */
  }
  try {
    capture.src.disconnect();
  } catch {
    /* already disconnected */
  }
  try {
    capture.sink.disconnect();
  } catch {
    /* already disconnected */
  }
  try {
    capture.media.getTracks().forEach((track) => track.stop());
  } catch {
    /* already stopped */
  }
  try {
    void capture.ctx.close();
  } catch {
    /* already closed */
  }
}

export function useAsrLive(info: ServerInfo | null, onToast: NotifyFn) {
  const [state, setState] = useState<LiveState>(createIdleState);

  const infoRef = useRef<ServerInfo | null>(info);
  infoRef.current = info;
  const notifyRef = useRef<NotifyFn>(onToast);
  notifyRef.current = onToast;

  const runIdRef = useRef(0);
  const wsRef = useRef<WebSocket | null>(null);
  const captureRef = useRef<LiveCapture | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const finishTimerRef = useRef<number | null>(null);

  const notify = useCallback((text: string, tone: NotifyTone = "default") => {
    notifyRef.current(text, tone);
  }, []);

  const clearFinishTimer = useCallback(() => {
    if (finishTimerRef.current != null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
  }, []);

  const releaseCapture = useCallback(() => {
    const capture = captureRef.current;
    if (!capture) return;
    captureRef.current = null;
    stopCaptureImmediate(capture);
  }, []);

  const closeSocket = useCallback(() => {
    const ws = wsRef.current;
    if (!ws) return;
    wsRef.current = null;
    ws.onopen = null;
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;
    try {
      ws.close();
    } catch {
      /* already closed */
    }
  }, []);

  const dispose = useCallback(() => {
    clearFinishTimer();
    releaseCapture();
    closeSocket();
    startedAtRef.current = null;
  }, [clearFinishTimer, releaseCapture, closeSocket]);

  const fail = useCallback(
    (message: string) => {
      dispose();
      setState((prev) => ({
        ...prev,
        status: "error",
        error: message,
        micLevels: [],
      }));
      notify(message, "error");
    },
    [dispose, notify],
  );

  const start = useCallback(async () => {
    if (wsRef.current || captureRef.current) return;
    const runId = ++runIdRef.current;
    dispose();
    setState({ ...createIdleState(), status: "connecting" });

    let media: MediaStream;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Microphone capture needs localhost or HTTPS.");
      }
      media = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: true,
        },
      });
    } catch (err) {
      if (runIdRef.current !== runId) return;
      let message = err instanceof Error ? err.message : "Could not access the microphone.";
      if (err instanceof DOMException) {
        if (err.name === "NotFoundError") message = "No microphone was found on this device.";
        else if (err.name === "NotAllowedError" || err.name === "SecurityError") {
          message = "Microphone permission denied.";
        }
      }
      notify(message, "error");
      setState({ ...createIdleState(), status: "error", error: message });
      return;
    }

    if (runIdRef.current !== runId) {
      media.getTracks().forEach((track) => track.stop());
      return;
    }

    let ctx: AudioContext | null = null;
    let node: AudioWorkletNode | null = null;
    let src: MediaStreamAudioSourceNode | null = null;
    let sink: GainNode | null = null;
    const releaseLocal = () => {
      try {
        if (node) {
          node.port.onmessage = null;
          node.disconnect();
        }
      } catch {
        /* noop */
      }
      try {
        src?.disconnect();
      } catch {
        /* noop */
      }
      try {
        sink?.disconnect();
      } catch {
        /* noop */
      }
      try {
        media.getTracks().forEach((track) => track.stop());
      } catch {
        /* noop */
      }
      try {
        if (ctx) void ctx.close();
      } catch {
        /* noop */
      }
    };

    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) throw new Error("Web Audio is not available in this browser.");
      try {
        ctx = new AC({ sampleRate: TARGET_SAMPLE_RATE });
      } catch {
        ctx = new AC();
      }
      const workletUrl = URL.createObjectURL(
        new Blob([WORKLET_CODE], { type: "application/javascript" }),
      );
      try {
        await ctx.audioWorklet.addModule(workletUrl);
      } finally {
        URL.revokeObjectURL(workletUrl);
      }
      if (runIdRef.current !== runId) {
        releaseLocal();
        return;
      }
      node = new AudioWorkletNode(ctx, "tap");
      src = ctx.createMediaStreamSource(media);
      sink = ctx.createGain();
      sink.gain.value = 0;
      src.connect(node);
      node.connect(sink);
      sink.connect(ctx.destination);
      if (ctx.state !== "running") await ctx.resume();
    } catch (err) {
      releaseLocal();
      if (runIdRef.current !== runId) return;
      const message = err instanceof Error ? err.message : "Could not start the microphone.";
      notify(message, "error");
      setState({ ...createIdleState(), status: "error", error: message });
      return;
    }

    if (runIdRef.current !== runId) {
      releaseLocal();
      return;
    }
    if (!ctx || !node || !src || !sink) {
      releaseLocal();
      return;
    }

    let ws: WebSocket;
    try {
      ws = new WebSocket(getWsUrl());
    } catch {
      releaseLocal();
      const message = "ASR API is offline. Start the backend and try again.";
      notify(message, "error");
      setState({ ...createIdleState(), status: "error", error: message });
      return;
    }
    ws.binaryType = "arraybuffer";

    const capture: LiveCapture = { ctx, media, node, src, sink, sampleRate: ctx.sampleRate };
    wsRef.current = ws;
    captureRef.current = capture;

    try {
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        let timeoutId = 0;
        const settle = (fn: () => void) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeoutId);
          fn();
        };
        timeoutId = window.setTimeout(
          () => settle(() => reject(new Error("Connection to the ASR service timed out."))),
          8000,
        );
        ws.onopen = () => settle(resolve);
        ws.onerror = () =>
          settle(() => reject(new Error("ASR API is offline. Start the backend and try again.")));
        ws.onclose = () =>
          settle(() => reject(new Error("Connection closed before live transcription started.")));
      });
    } catch (err) {
      if (runIdRef.current !== runId) {
        if (wsRef.current === ws) wsRef.current = null;
        if (captureRef.current === capture) captureRef.current = null;
        releaseLocal();
        return;
      }
      fail(err instanceof Error ? err.message : "Could not connect to the ASR service.");
      return;
    }

    if (runIdRef.current !== runId) {
      if (wsRef.current === ws) wsRef.current = null;
      if (captureRef.current === capture) captureRef.current = null;
      releaseLocal();
      return;
    }

    const infoNow = infoRef.current;
    const payload: Record<string, unknown> = { type: "start", sample_rate: capture.sampleRate };
    if (infoNow?.decoding_method) payload.decoding_method = infoNow.decoding_method;
    if (infoNow?.language) payload.language = infoNow.language;
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      fail("Could not start the live transcription stream.");
      return;
    }

    ws.onmessage = (event) => {
      if (runIdRef.current !== runId || wsRef.current !== ws) return;
      let msg: WsMessage;
      try {
        msg = JSON.parse(String(event.data)) as WsMessage;
      } catch {
        return;
      }
      if (msg.type === "error") {
        fail(msg.message || "Streaming error.");
        return;
      }
      if (msg.type === "hotwords") return;
      if (msg.type === "partial") {
        setState((prev) =>
          prev.status === "listening" || prev.status === "finishing"
            ? {
                ...prev,
                text: msg.text ?? prev.text,
                segments: msg.segments ?? prev.segments,
                words: msg.words ?? prev.words,
                duration: msg.duration ?? prev.duration,
              }
            : prev,
        );
        return;
      }
      if (msg.type === "final") {
        clearFinishTimer();
        releaseCapture();
        if (wsRef.current === ws) wsRef.current = null;
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          ws.close();
        } catch {
          /* already closed */
        }
        setState((prev) => ({
          ...prev,
          status: "complete",
          text: msg.text ?? prev.text,
          segments: msg.segments ?? prev.segments,
          words: msg.words ?? prev.words,
          duration: msg.duration ?? prev.duration,
          rtf: msg.rtf ?? null,
          micLevels: [],
          error: null,
        }));
        notify("Transcription complete.");
      }
    };

    ws.onerror = () => {
      if (runIdRef.current === runId && wsRef.current === ws) {
        fail("Connection to the ASR service was lost.");
      }
    };
    ws.onclose = () => {
      if (runIdRef.current === runId && wsRef.current === ws) {
        fail("Connection closed before live transcription completed.");
      }
    };

    node.port.onmessage = (event: MessageEvent<Float32Array>) => {
      if (runIdRef.current !== runId) return;
      const samples = event.data;
      if (samples.length === 0) return;
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(samples);
        } catch {
          /* socket closed between checks */
        }
      }
      let sum = 0;
      for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
      const level = Math.min(1, Math.sqrt(sum / Math.max(1, samples.length)) * 4.5);
      setState((prev) =>
        prev.status === "listening"
          ? { ...prev, micLevels: [...prev.micLevels.slice(-47), level] }
          : prev,
      );
    };

    startedAtRef.current = performance.now();
    setState((prev) => ({
      ...prev,
      status: "listening",
      error: null,
      elapsedMs: 0,
      sampleRate: capture.sampleRate,
    }));
    notify("Live transcription started.");
  }, [clearFinishTimer, dispose, fail, notify, releaseCapture]);

  const stop = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const runId = runIdRef.current;
    const startedAt = startedAtRef.current;
    const elapsedMs = startedAt != null ? Math.max(0, performance.now() - startedAt) : 0;
    startedAtRef.current = null;
    releaseCapture();
    setState((prev) => ({
      ...prev,
      status: "finishing",
      elapsedMs,
      micLevels: [],
    }));
    try {
      ws.send(JSON.stringify({ type: "stop" }));
    } catch {
      fail("Could not finish the live transcription.");
      return;
    }
    clearFinishTimer();
    finishTimerRef.current = window.setTimeout(() => {
      if (runIdRef.current === runId && wsRef.current === ws) {
        fail("The ASR service did not finish in time.");
      }
    }, FINISH_TIMEOUT_MS);
  }, [clearFinishTimer, fail, releaseCapture]);

  const reset = useCallback(() => {
    runIdRef.current += 1;
    dispose();
    setState(createIdleState());
  }, [dispose]);

  useEffect(() => {
    if (state.status !== "listening") return;
    const id = window.setInterval(() => {
      const startedAt = startedAtRef.current;
      if (startedAt == null) return;
      setState((prev) =>
        prev.status === "listening"
          ? { ...prev, elapsedMs: Math.max(0, performance.now() - startedAt) }
          : prev,
      );
    }, 100);
    return () => window.clearInterval(id);
  }, [state.status]);

  useEffect(() => {
    return () => {
      runIdRef.current += 1;
      dispose();
    };
  }, [dispose]);

  const busy =
    state.status === "connecting" || state.status === "listening" || state.status === "finishing";

  return { state, start, stop, reset, busy };
}
