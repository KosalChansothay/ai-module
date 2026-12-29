"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE_URL, getWsUrl } from "@/features/asr/lib/config";
import {
  TARGET_SAMPLE_RATE,
  computePeaks,
  computeSpectrogram,
  concatFloat32,
  decodeBlobToMono,
  encodeWavBlob,
} from "@/features/asr/lib/audio";
import type {
  SegmentItem,
  ServerInfo,
  SessionState,
  TranscribeResponse,
  WordItem,
} from "@/features/asr/lib/types";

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

interface MicHandle {
  ctx: AudioContext;
  media: MediaStream;
  node: AudioWorkletNode;
  src: MediaStreamAudioSourceNode;
  sink: GainNode;
  sampleRate: number;
  chunks: Float32Array[];
}

interface ActiveRun {
  runId: number;
  ws: WebSocket | null;
  abort: AbortController | null;
  mic: MicHandle | null;
  cancelled: boolean;
  finished: boolean;
}

interface Timing {
  overallStart: number;
  streamStart: number | null;
  recordingStart: number | null;
}

type NotifyTone = "default" | "error";
type NotifyFn = (text: string, tone?: NotifyTone) => void;

export const WORKLET_CODE = `
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(Math.round(sampleRate / 10)); this.n = 0; }
  process(inputs) {
    const ch = inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = ch[i];
      if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice()); this.n = 0; }
    }
    return true;
  }
}
registerProcessor("tap", Tap);
`;

function createIdleState(): SessionState {
  return {
    status: "idle",
    source: null,
    fileName: null,
    fileSize: null,
    fileUrl: null,
    peaks: null,
    spectrogram: null,
    duration: 0,
    partialText: "",
    text: "",
    separator: " ",
    segments: [],
    words: [],
    rtf: null,
    requestMs: null,
    roundTripMs: null,
    language: null,
    error: null,
    micActive: false,
    micLevel: 0,
    micLevels: [],
    recordingMs: 0,
    elapsedMs: 0,
    streamProgress: null,
    partialTick: 0,
  };
}

function createActive(runId: number): ActiveRun {
  return { runId, ws: null, abort: null, mic: null, cancelled: false, finished: false };
}

function createInactive(runId: number): ActiveRun {
  return { runId, ws: null, abort: null, mic: null, cancelled: true, finished: true };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stopMicImmediate(mic: MicHandle): void {
  try {
    mic.node.port.onmessage = null;
    mic.node.disconnect();
  } catch {
    /* already disconnected */
  }
  try {
    mic.src.disconnect();
  } catch {
    /* already disconnected */
  }
  try {
    mic.sink.disconnect();
  } catch {
    /* already disconnected */
  }
  try {
    mic.media.getTracks().forEach((track) => track.stop());
  } catch {
    /* already stopped */
  }
  try {
    void mic.ctx.close();
  } catch {
    /* already closed */
  }
}

function disposeActive(run: ActiveRun): void {
  run.cancelled = true;
  run.finished = true;
  if (run.ws) {
    const ws = run.ws;
    run.ws = null;
    ws.onopen = null;
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;
    try {
      ws.close();
    } catch {
      /* already closed */
    }
  }
  if (run.abort) {
    const abort = run.abort;
    run.abort = null;
    try {
      abort.abort();
    } catch {
      /* already aborted */
    }
  }
  if (run.mic) {
    const mic = run.mic;
    run.mic = null;
    stopMicImmediate(mic);
  }
}

function buildStartPayload(info: ServerInfo | null, sampleRate: number): Record<string, unknown> {
  const payload: Record<string, unknown> = { type: "start", sample_rate: sampleRate };
  if (info?.decoding_method) payload.decoding_method = info.decoding_method;
  if (info?.language) payload.language = info.language;
  return payload;
}

export function useAsrBackend() {
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const [connected, setConnected] = useState(false);
  const [checking, setChecking] = useState(true);

  const check = useCallback(async () => {
    try {
      const [infoRes, healthRes] = await Promise.all([
        fetch(`${API_BASE_URL}/info`),
        fetch(`${API_BASE_URL}/health`),
      ]);
      if (!infoRes.ok || !healthRes.ok) throw new Error("Backend not ready");
      const data = (await infoRes.json()) as ServerInfo;
      setInfo(data);
      setConnected(true);
    } catch {
      setConnected(false);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void check();
    const id = window.setInterval(() => void check(), 10000);
    return () => window.clearInterval(id);
  }, [check]);

  return { info, connected, checking, refresh: check };
}

export function useAsrSession(info: ServerInfo | null, onToast: NotifyFn) {
  const [state, setState] = useState<SessionState>(createIdleState);

  const infoRef = useRef<ServerInfo | null>(info);
  infoRef.current = info;
  const notifyRef = useRef<NotifyFn>(onToast);
  notifyRef.current = onToast;

  const runIdRef = useRef(0);
  const activeRef = useRef<ActiveRun>(createInactive(0));
  const timingRef = useRef<Timing>({ overallStart: 0, streamStart: null, recordingStart: null });
  const currentUrlRef = useRef<string | null>(null);

  const notify = useCallback((text: string, tone: NotifyTone = "default") => {
    notifyRef.current(text, tone);
  }, []);

  const revokeCurrentUrl = useCallback(() => {
    if (currentUrlRef.current) {
      URL.revokeObjectURL(currentUrlRef.current);
      currentUrlRef.current = null;
    }
  }, []);

  const setObjectUrl = useCallback((url: string) => {
    if (currentUrlRef.current && currentUrlRef.current !== url) {
      URL.revokeObjectURL(currentUrlRef.current);
    }
    currentUrlRef.current = url;
  }, []);

  const isAlive = useCallback((run: ActiveRun) => {
    return activeRef.current === run && !run.cancelled;
  }, []);

  const finishError = useCallback(
    (run: ActiveRun, message: string) => {
      if (run.cancelled || run.finished || activeRef.current !== run) return;
      run.finished = true;
      if (run.ws) {
        const ws = run.ws;
        run.ws = null;
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          ws.close();
        } catch {
          /* already closed */
        }
      }
      if (run.mic) {
        const mic = run.mic;
        run.mic = null;
        stopMicImmediate(mic);
      }
      setState((prev) => ({
        ...prev,
        status: "error",
        error: message,
        micActive: false,
        partialText: "",
        text: prev.text || prev.partialText,
        streamProgress: null,
      }));
      notify(message, "error");
    },
    [notify],
  );

  const attachSocket = useCallback(
    (run: ActiveRun, payload: Record<string, unknown>): Promise<WebSocket> => {
      return new Promise<WebSocket>((resolve, reject) => {
        let ws: WebSocket;
        try {
          ws = new WebSocket(getWsUrl());
        } catch (err) {
          reject(err instanceof Error ? err : new Error("Could not open the ASR stream."));
          return;
        }
        ws.binaryType = "arraybuffer";
        run.ws = ws;
        let opened = false;

        ws.onopen = () => {
          opened = true;
          try {
            ws.send(JSON.stringify(payload));
          } catch (err) {
            reject(err instanceof Error ? err : new Error("Could not start the ASR stream."));
            return;
          }
          resolve(ws);
        };

        ws.onerror = () => {
          if (!opened) {
            reject(new Error("ASR API is offline. Start the backend and try again."));
            return;
          }
          if (isAlive(run) && !run.finished) {
            finishError(run, "Connection to the ASR service was lost.");
          }
        };

        ws.onclose = () => {
          if (!opened) return;
          if (isAlive(run) && !run.finished) {
            finishError(run, "Connection closed before transcription completed.");
          }
        };

        ws.onmessage = (event) => {
          if (!isAlive(run) || run.finished) return;
          let msg: WsMessage;
          try {
            msg = JSON.parse(String(event.data)) as WsMessage;
          } catch {
            return;
          }
          if (msg.type === "error") {
            finishError(run, msg.message || "Streaming error.");
            return;
          }
          if (msg.type === "hotwords") return;
          if (msg.type === "partial") {
            const nextText = msg.text || "";
            setState((prev) => {
              const progress =
                msg.duration != null && prev.duration > 0
                  ? Math.max(0, Math.min(1, msg.duration / prev.duration))
                  : prev.streamProgress;
              const textChanged = nextText !== prev.partialText;
              return {
                ...prev,
                partialText: nextText,
                streamProgress: progress,
                partialTick: textChanged ? prev.partialTick + 1 : prev.partialTick,
                separator: msg.separator ?? prev.separator,
                segments: msg.segments && msg.segments.length > 0 ? msg.segments : prev.segments,
                words: msg.words && msg.words.length > 0 ? msg.words : prev.words,
              };
            });
            return;
          }
          if (msg.type === "final") {
            run.finished = true;
            const now = performance.now();
            const streamStart = timingRef.current.streamStart ?? now;
            const overallStart = timingRef.current.overallStart || streamStart;
            setState((prev) => ({
              ...prev,
              status: "complete",
              text: msg.text || "",
              partialText: "",
              separator: msg.separator ?? prev.separator,
              segments: msg.segments ?? prev.segments,
              words: msg.words ?? prev.words,
              duration: msg.duration ?? prev.duration,
              rtf: msg.rtf ?? null,
              requestMs: Math.max(0, now - streamStart),
              roundTripMs: Math.max(0, now - overallStart),
              error: null,
              micActive: false,
              streamProgress: null,
            }));
            timingRef.current.streamStart = null;
            try {
              ws.close();
            } catch {
              /* already closed */
            }
            notify("Transcription complete.");
          }
        };
      });
    },
    [finishError, isAlive, notify],
  );

  const transcribeRest = useCallback(
    async (run: ActiveRun, file: File) => {
      if (!isAlive(run)) return;
      const controller = new AbortController();
      run.abort = controller;
      timingRef.current.streamStart = performance.now();
      setState((prev) => ({
        ...prev,
        status: "transcribing",
        elapsedMs: 0,
        streamProgress: null,
        partialTick: 0,
      }));

      try {
        const infoNow = infoRef.current;
        const form = new FormData();
        form.append("file", file, file.name);
        if (infoNow?.language) form.append("language", infoNow.language);
        if (infoNow?.decoding_method) form.append("decoding_method", infoNow.decoding_method);

        const res = await fetch(`${API_BASE_URL}/api/transcribe`, {
          method: "POST",
          body: form,
          signal: controller.signal,
        });
        if (!isAlive(run)) return;
        if (!res.ok) {
          let message = `Transcription failed (HTTP ${res.status})`;
          try {
            const body = (await res.json()) as { detail?: string };
            if (body?.detail) message = String(body.detail);
          } catch {
            /* non-JSON error body */
          }
          throw new Error(message);
        }
        const data = (await res.json()) as TranscribeResponse;
        if (!isAlive(run)) return;

        run.finished = true;
        const now = performance.now();
        const streamStart = timingRef.current.streamStart ?? now;
        const overallStart = timingRef.current.overallStart || streamStart;
        setState((prev) => ({
          ...prev,
          status: "complete",
          text: data.text || "",
          partialText: "",
          separator: data.separator ?? prev.separator,
          segments: data.segments ?? [],
          words: data.words ?? [],
          duration: data.duration || prev.duration,
          rtf: data.rtf ?? null,
          requestMs: Math.max(0, now - streamStart),
          roundTripMs: Math.max(0, now - overallStart),
          language: data.language || prev.language,
          error: null,
          streamProgress: null,
        }));
        notify("Transcription complete.");
      } catch (err) {
        if (!isAlive(run)) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        finishError(run, err instanceof Error ? err.message : "Transcription failed.");
      }
    },
    [finishError, isAlive, notify],
  );

  const streamPcm = useCallback(
    async (
      run: ActiveRun,
      pcm: Float32Array,
      sampleRate: number,
      fallbackFile?: File,
    ) => {
      if (!isAlive(run)) return;
      timingRef.current.streamStart = performance.now();
      setState((prev) => ({
        ...prev,
        status: "transcribing",
        elapsedMs: 0,
        partialText: "",
        error: null,
        streamProgress: 0,
        partialTick: 0,
      }));

      let ws: WebSocket;
      try {
        ws = await attachSocket(run, buildStartPayload(infoRef.current, sampleRate));
      } catch {
        if (!isAlive(run) || run.finished) return;
        if (run.ws) {
          const stale = run.ws;
          run.ws = null;
          stale.onopen = null;
          stale.onmessage = null;
          stale.onerror = null;
          stale.onclose = null;
          try {
            stale.close();
          } catch {
            /* already closed */
          }
        }
        if (fallbackFile) {
          await transcribeRest(run, fallbackFile);
        } else {
          finishError(run, "ASR API is offline. Start the backend and try again.");
        }
        return;
      }

      try {
        const chunk = Math.max(1, Math.round(sampleRate / 2));
        for (let i = 0; i < pcm.length; i += chunk) {
          if (!isAlive(run)) return;
          if (ws.readyState !== WebSocket.OPEN) return;
          ws.send(pcm.slice(i, i + chunk));
          if (ws.bufferedAmount > 4_000_000) await sleep(35);
          else await sleep(14);
        }
        if (isAlive(run) && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "stop" }));
        }
      } catch {
        if (!isAlive(run) || run.finished) return;
        if (fallbackFile) {
          await transcribeRest(run, fallbackFile);
        } else {
          finishError(run, "Could not stream the audio to the ASR service.");
        }
      }
    },
    [attachSocket, finishError, isAlive, transcribeRest],
  );

  const startFile = useCallback(
    async (file: File) => {
      disposeActive(activeRef.current);
      const run = createActive(++runIdRef.current);
      activeRef.current = run;
      revokeCurrentUrl();

      const url = URL.createObjectURL(file);
      currentUrlRef.current = url;
      timingRef.current = { overallStart: performance.now(), streamStart: null, recordingStart: null };

      setState({
        ...createIdleState(),
        status: "preparing",
        source: "file",
        fileName: file.name,
        fileSize: file.size,
        fileUrl: url,
        language: infoRef.current?.language ?? null,
      });
      notify(`Preparing ${file.name}...`);

      let pcm: Float32Array;
      try {
        const decoded = await decodeBlobToMono(file, TARGET_SAMPLE_RATE);
        if (!isAlive(run)) return;
        pcm = decoded.pcm;
        const duration = decoded.sourceDuration || pcm.length / TARGET_SAMPLE_RATE;
        const peaks = computePeaks(pcm, 320);
        const spectrogram = computeSpectrogram(pcm, 220, 64);
        if (!isAlive(run)) return;
        setState((prev) => ({ ...prev, duration, peaks, spectrogram }));
      } catch {
        if (!isAlive(run)) return;
        await transcribeRest(run, file);
        return;
      }

      await streamPcm(run, pcm, TARGET_SAMPLE_RATE, file);
    },
    [isAlive, notify, revokeCurrentUrl, streamPcm, transcribeRest],
  );

  const startMic = useCallback(async () => {
    disposeActive(activeRef.current);
    const run = createActive(++runIdRef.current);
    activeRef.current = run;
    revokeCurrentUrl();
    timingRef.current = { overallStart: 0, streamStart: null, recordingStart: null };
    setState({
      ...createIdleState(),
      source: "mic",
      status: "recording",
      fileName: "Microphone recording",
    });

    let media: MediaStream;
    try {
      media = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: true,
        },
      });
    } catch {
      if (activeRef.current === run) activeRef.current = createInactive(++runIdRef.current);
      notify("Microphone permission denied.", "error");
      setState(createIdleState());
      return;
    }

    if (!isAlive(run)) {
      media.getTracks().forEach((track) => track.stop());
      return;
    }

    let ctx: AudioContext | null = null;
    let node: AudioWorkletNode | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let gain: GainNode | null = null;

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
      if (!isAlive(run)) {
        media.getTracks().forEach((track) => track.stop());
        void ctx.close();
        return;
      }

      node = new AudioWorkletNode(ctx, "tap");
      source = ctx.createMediaStreamSource(media);
      gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(node);
      node.connect(gain);
      gain.connect(ctx.destination);
      if (ctx.state !== "running") await ctx.resume();

      const mic: MicHandle = {
        ctx,
        media,
        node,
        src: source,
        sink: gain,
        sampleRate: ctx.sampleRate,
        chunks: [],
      };

      node.port.onmessage = (event: MessageEvent<Float32Array>) => {
        if (!isAlive(run)) return;
        const samples = event.data;
        mic.chunks.push(samples);
        let sum = 0;
        for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
        const level = Math.min(1, Math.sqrt(sum / Math.max(1, samples.length)) * 4.5);
        setState((prev) => {
          if (prev.status !== "recording") return prev;
          const levels = [...prev.micLevels.slice(-47), level];
          return { ...prev, micLevel: level, micLevels: levels };
        });
      };

      run.mic = mic;
      const startedAt = performance.now();
      timingRef.current.recordingStart = startedAt;
      timingRef.current.overallStart = startedAt;
      setState((prev) => ({ ...prev, micActive: true }));
      notify("Recording microphone audio...");
    } catch (err) {
      try {
        if (node) {
          node.port.onmessage = null;
          node.disconnect();
        }
      } catch {
        /* noop */
      }
      try {
        source?.disconnect();
      } catch {
        /* noop */
      }
      try {
        gain?.disconnect();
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
      const message =
        err instanceof Error ? err.message : "Could not start the microphone.";
      if (isAlive(run)) {
        finishError(run, message);
      } else {
        notify(message, "error");
      }
    }
  }, [finishError, isAlive, notify, revokeCurrentUrl]);

  const stopMic = useCallback(async () => {
    const run = activeRef.current;
    if (!run || !isAlive(run) || run.finished) return;
    const mic = run.mic;
    if (!mic) {
      disposeActive(run);
      timingRef.current.recordingStart = null;
      timingRef.current.streamStart = null;
      setState(createIdleState());
      return;
    }
    run.mic = null;

    const stopAt = performance.now();
    const recStart = timingRef.current.recordingStart;
    const recordingMs = recStart != null ? Math.max(0, stopAt - recStart) : 0;
    timingRef.current.recordingStart = null;
    timingRef.current.overallStart = stopAt;
    timingRef.current.streamStart = null;

    try {
      mic.src.disconnect();
    } catch {
      /* noop */
    }
    try {
      mic.node.port.onmessage = null;
      mic.node.disconnect();
    } catch {
      /* noop */
    }
    try {
      mic.sink.disconnect();
    } catch {
      /* noop */
    }
    try {
      mic.media.getTracks().forEach((track) => track.stop());
    } catch {
      /* noop */
    }
    try {
      void mic.ctx.close();
    } catch {
      /* noop */
    }

    if (!isAlive(run)) return;

    setState((prev) => ({
      ...prev,
      micActive: false,
      micLevel: 0,
      recordingMs,
      status: "preparing",
      elapsedMs: 0,
      partialText: "",
    }));

    try {
      const pcm = concatFloat32(mic.chunks);
      const sampleRate = mic.sampleRate || TARGET_SAMPLE_RATE;
      if (pcm.length === 0) {
        disposeActive(run);
        setState(createIdleState());
        notify("No audio was captured.", "error");
        return;
      }

      const duration = pcm.length / sampleRate;
      const peaks = computePeaks(pcm, 320);
      const spectrogram = computeSpectrogram(pcm, 220, 64);
      const wavBlob = encodeWavBlob(pcm, sampleRate);
      const url = URL.createObjectURL(wavBlob);
      setObjectUrl(url);
      const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const fileName = `microphone-${stamp}.wav`;
      let fallbackFile: File | undefined;
      try {
        fallbackFile = new File([wavBlob], fileName, { type: "audio/wav" });
      } catch {
        fallbackFile = undefined;
      }

      if (!isAlive(run)) return;
      setState((prev) => ({
        ...prev,
        source: "mic",
        fileName,
        fileSize: wavBlob.size,
        fileUrl: url,
        peaks,
        spectrogram,
        duration,
        status: "preparing",
        micActive: false,
        recordingMs,
        elapsedMs: 0,
        partialText: "",
      }));

      await streamPcm(run, pcm, sampleRate, fallbackFile);
    } catch (err) {
      if (!isAlive(run)) return;
      finishError(run, err instanceof Error ? err.message : "Could not process the recording.");
    }
  }, [finishError, isAlive, notify, setObjectUrl, streamPcm]);

  const cancel = useCallback(() => {
    const run = activeRef.current;
    if (!run || run.cancelled || run.finished) return;
    disposeActive(run);
    timingRef.current.recordingStart = null;
    timingRef.current.streamStart = null;
    setState((prev) => ({
      ...prev,
      status: "cancelled",
      micActive: false,
      micLevel: 0,
      partialText: "",
      text: prev.text || prev.partialText,
      error: null,
      streamProgress: null,
    }));
    notify("Transcription cancelled.");
  }, [notify]);

  const reset = useCallback(() => {
    disposeActive(activeRef.current);
    activeRef.current = createInactive(++runIdRef.current);
    timingRef.current = { overallStart: 0, streamStart: null, recordingStart: null };
    revokeCurrentUrl();
    setState(createIdleState());
  }, [revokeCurrentUrl]);

  useEffect(() => {
    if (state.status !== "recording" && state.status !== "transcribing") return;
    const id = window.setInterval(() => {
      const timing = timingRef.current;
      if (state.status === "recording") {
        if (timing.recordingStart == null) return;
        setState((prev) =>
          prev.status === "recording"
            ? { ...prev, recordingMs: Math.max(0, performance.now() - timing.recordingStart!) }
            : prev,
        );
      } else if (timing.streamStart != null) {
        const start = timing.streamStart;
        setState((prev) =>
          prev.status === "transcribing"
            ? { ...prev, elapsedMs: Math.max(0, performance.now() - start) }
            : prev,
        );
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [state.status]);

  useEffect(() => {
    return () => {
      disposeActive(activeRef.current);
      revokeCurrentUrl();
    };
  }, [revokeCurrentUrl]);

  const busy =
    state.status === "preparing" || state.status === "recording" || state.status === "transcribing";

  return { state, startFile, startMic, stopMic, cancel, reset, busy };
}
