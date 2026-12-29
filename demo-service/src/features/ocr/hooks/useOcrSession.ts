"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { OCR_API_BASE_URL } from "@/features/ocr/lib/config";
import type {
  OcrResponse,
  OcrServerInfo,
  OcrState,
} from "@/features/ocr/lib/types";

function createIdleState(): OcrState {
  return {
    status: "idle",
    fileName: null,
    fileSize: null,
    fileUrl: null,
    isPdf: false,
    result: null,
    error: null,
  };
}

export function useOcrBackend() {
  const [info, setInfo] = useState<OcrServerInfo | null>(null);
  const [connected, setConnected] = useState(false);
  const [checking, setChecking] = useState(true);

  const check = useCallback(async () => {
    try {
      const [infoRes, healthRes] = await Promise.all([
        fetch(`${OCR_API_BASE_URL}/info`),
        fetch(`${OCR_API_BASE_URL}/health`),
      ]);
      if (!infoRes.ok || !healthRes.ok) throw new Error("OCR backend not ready");
      const data = (await infoRes.json()) as OcrServerInfo;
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

type NotifyFn = (text: string, tone?: "default" | "error") => void;

export function useOcrSession(onToast: NotifyFn) {
  const [state, setState] = useState<OcrState>(createIdleState);
  const abortRef = useRef<AbortController | null>(null);
  const urlRef = useRef<string | null>(null);
  const runIdRef = useRef(0);

  const revokeUrl = useCallback(() => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
  }, []);

  const disposeActive = useCallback(() => {
    if (abortRef.current) {
      const controller = abortRef.current;
      abortRef.current = null;
      try {
        controller.abort();
      } catch {
        /* already aborted */
      }
    }
  }, []);

  const reset = useCallback(() => {
    disposeActive();
    runIdRef.current += 1;
    revokeUrl();
    setState(createIdleState());
  }, [disposeActive, revokeUrl]);

  const startFile = useCallback(
    async (file: File) => {
      disposeActive();
      revokeUrl();
      const runId = ++runIdRef.current;

      const url = URL.createObjectURL(file);
      urlRef.current = url;
      const isPdf =
        file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

      setState({
        status: "processing",
        fileName: file.name,
        fileSize: file.size,
        fileUrl: url,
        isPdf,
        result: null,
        error: null,
      });

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const form = new FormData();
        form.append("file", file, file.name);
        const response = await fetch(`${OCR_API_BASE_URL}/api/ocr`, {
          method: "POST",
          body: form,
          signal: controller.signal,
        });

        if (runIdRef.current !== runId) return;

        if (!response.ok) {
          let message = `OCR failed (HTTP ${response.status})`;
          try {
            const body = (await response.json()) as { detail?: string };
            if (body?.detail) message = String(body.detail);
          } catch {
            /* non-JSON error body */
          }
          throw new Error(message);
        }

        const data = (await response.json()) as OcrResponse;
        if (runIdRef.current !== runId) return;
        abortRef.current = null;
        setState((previous) => ({
          ...previous,
          status: "complete",
          result: data,
          error: null,
        }));
        onToast("OCR complete.");
      } catch (error) {
        if (runIdRef.current !== runId) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        abortRef.current = null;
        const message = error instanceof Error ? error.message : "OCR failed.";
        setState((previous) => ({
          ...previous,
          status: "error",
          error: message,
        }));
        onToast(message, "error");
      }
    },
    [disposeActive, onToast, revokeUrl],
  );

  const cancel = useCallback(() => {
    const controller = abortRef.current;
    if (!controller) return;
    abortRef.current = null;
    controller.abort();
    runIdRef.current += 1;
    setState((previous) => ({
      ...previous,
      status: "error",
      error: "Cancelled.",
    }));
    onToast("OCR cancelled.");
  }, [onToast]);

  useEffect(() => {
    return () => {
      disposeActive();
      revokeUrl();
    };
  }, [disposeActive, revokeUrl]);

  return { state, startFile, reset, cancel };
}
