"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import remarkGfm from "remark-gfm";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  FileImage,
  FileText,
  Loader2,
  RefreshCw,
  ScanText,
  X,
} from "lucide-react";
import { useOcrBackend, useOcrSession } from "@/features/ocr/hooks/useOcrSession";
import { formatBytes } from "@/features/ocr/lib/format";
import { createHighlightPlugin, pickHighlightQuery } from "@/features/ocr/lib/highlight";
import type { OcrTextItem } from "@/features/ocr/lib/types";

const FALLBACK_EXTENSIONS = [
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".bmp",
  ".tif",
  ".tiff",
  ".gif",
  ".pdf",
];
const DEFAULT_MAX_UPLOAD_MB = 25;

type ResultTab = "text" | "preview" | "json";

interface SelectedBox {
  pageIndex: number;
  itemIndex: number;
}

interface ToastMessage {
  id: number;
  text: string;
  tone: "default" | "error";
}

function boxTone(confidence: number | null | undefined): string {
  if (confidence == null) return "is-mid";
  if (confidence >= 0.9) return "is-high";
  if (confidence >= 0.75) return "is-mid";
  return "is-low";
}

export function OcrPlayground() {
  const { info, connected, checking, refresh } = useOcrBackend();
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastSeq = useRef(0);
  const [tab, setTab] = useState<ResultTab>("preview");
  const [showOverlay, setShowOverlay] = useState(true);
  const [pageIndex, setPageIndex] = useState(0);
  const [selectedBox, setSelectedBox] = useState<SelectedBox | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const pushToast = useCallback((text: string, tone: "default" | "error" = "default") => {
    const id = ++toastSeq.current;
    setToasts((previous) => [...previous.slice(-2), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((previous) => previous.filter((toast) => toast.id !== id));
    }, 3400);
  }, []);

  const { state, startFile, reset, cancel } = useOcrSession(pushToast);

  useEffect(() => {
    setPageIndex(0);
    setCopied(false);
    setSelectedBox(null);
    if (state.status === "complete") setTab("preview");
  }, [state.result, state.status]);

  const extensions = info?.supported_extensions?.length
    ? info.supported_extensions
    : FALLBACK_EXTENSIONS;
  const maxUploadMb = info?.max_upload_mb ?? DEFAULT_MAX_UPLOAD_MB;

  const handleFile = useCallback(
    (file: File | null | undefined) => {
      if (!file) return;
      if (!connected) {
        pushToast("OCR API is offline. Start the OCR service and try again.", "error");
        return;
      }
      if (file.size <= 0) {
        pushToast("That file is empty.", "error");
        return;
      }
      if (file.size > maxUploadMb * 1024 * 1024) {
        pushToast(`Files must be ${maxUploadMb} MB or smaller.`, "error");
        return;
      }
      const dot = file.name.lastIndexOf(".");
      const extension = dot >= 0 ? file.name.slice(dot).toLowerCase() : "";
      if (!extensions.includes(extension)) {
        pushToast(`Unsupported file type. Use ${extensions.join(", ")}.`, "error");
        return;
      }
      setCopied(false);
      void startFile(file);
    },
    [connected, extensions, maxUploadMb, pushToast, startFile],
  );

  const pages = state.result?.json.pages ?? [];
  const previewPages = state.result?.preview_pages ?? [];
  const safePageIndex = Math.min(pageIndex, Math.max(0, pages.length - 1));
  const currentPage = pages[safePageIndex] ?? null;
  const currentPreview = previewPages[safePageIndex] ?? null;

  const viewerSrc = state.isPdf
    ? currentPreview
      ? `data:${currentPreview.mime};base64,${currentPreview.data}`
      : null
    : state.fileUrl;
  const showPdfEmbed = state.isPdf && !viewerSrc && Boolean(state.fileUrl);

  const overlayItems: OcrTextItem[] =
    currentPage && showOverlay ? currentPage.text_items : [];
  const activeSelection =
    selectedBox && selectedBox.pageIndex === safePageIndex ? selectedBox : null;
  const markdownSource = state.result ? state.result.markdown || state.result.text || "" : "";

  const highlightQuery = useMemo(() => {
    if (!activeSelection || !currentPage) return null;
    const item = currentPage.text_items[activeSelection.itemIndex];
    if (!item) return null;
    const block = currentPage.blocks.find(
      (candidate) =>
        Array.isArray(candidate.text_item_indices) &&
        candidate.text_item_indices.includes(activeSelection.itemIndex),
    );
    return pickHighlightQuery(item.text, item, block, markdownSource);
  }, [activeSelection, currentPage, markdownSource]);

  const rehypePlugins = useMemo(
    () => (highlightQuery ? [rehypeRaw, createHighlightPlugin(highlightQuery)] : [rehypeRaw]),
    [highlightQuery],
  );

  useEffect(() => {
    if (tab !== "preview" || !highlightQuery) return;
    const container = previewRef.current;
    if (!container) return;
    const mark = container.querySelector(".ocr-preview-hl") as HTMLElement | null;
    if (!mark) return;
    const containerRect = container.getBoundingClientRect();
    const markRect = mark.getBoundingClientRect();
    const target =
      markRect.top -
      containerRect.top +
      container.scrollTop -
      container.clientHeight / 2 +
      markRect.height / 2;
    container.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
  }, [tab, highlightQuery, selectedBox, state.result]);

  const handleBoxClick = useCallback(
    (itemIndex: number) => {
      setSelectedBox((previous) => {
        if (
          previous &&
          previous.pageIndex === safePageIndex &&
          previous.itemIndex === itemIndex
        ) {
          return null;
        }
        return { pageIndex: safePageIndex, itemIndex };
      });
      setTab("preview");
    },
    [safePageIndex],
  );

  const tabContent = useMemo(() => {
    if (!state.result) return "";
    if (tab === "text") return state.result.text;
    if (tab === "preview") return state.result.markdown || state.result.text;
    return JSON.stringify(state.result.json, null, 2);
  }, [state.result, tab]);

  const handleCopy = useCallback(async () => {
    if (!tabContent) return;
    try {
      await navigator.clipboard.writeText(tabContent);
      setCopied(true);
      pushToast("Copied to clipboard.");
      if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      pushToast("Could not copy.", "error");
    }
  }, [pushToast, tabContent]);

  const handleReset = useCallback(() => {
    reset();
    setTab("preview");
    setShowOverlay(true);
    setSelectedBox(null);
    setCopied(false);
  }, [reset]);

  const apiLabel = connected ? "API ready" : checking ? "Checking API" : "API offline";
  const apiClass = connected
    ? "api-pill api-pill-ready"
    : checking
      ? "api-pill api-pill-pending"
      : "api-pill api-pill-offline";

  let statusText = "Ready for a test";
  let statusDot = "dot-green";
  if (state.status === "processing") {
    statusText = "Running OCR…";
    statusDot = "dot-amber";
  } else if (state.status === "complete") {
    statusText = "Test completed";
    statusDot = "dot-green";
  } else if (state.status === "error") {
    statusText = "Something went wrong";
    statusDot = "dot-red";
  } else if (!connected) {
    statusText = checking ? "Connecting to API…" : "API offline";
    statusDot = "dot-amber";
  }

  const statusLabel =
    state.status === "processing"
      ? "PROCESSING"
      : state.status === "complete"
        ? "COMPLETE"
        : state.status === "error"
          ? "ERROR"
          : "READY";
  const statusPillClass =
    state.status === "processing"
      ? "pill pill-amber"
      : state.status === "complete"
        ? "pill pill-green"
        : state.status === "error"
          ? "pill pill-red"
          : "pill pill-neutral";

  const engineLabel = info?.engine
    ? `${info.engine}${info.engine_version ? ` ${info.engine_version}` : ""}`
    : "ocria-nano";

  const subtitle =
    state.status === "processing"
      ? `running ${engineLabel}…`
      : state.status === "complete" && state.result
        ? `${formatBytes(state.fileSize)} · ${state.result.page_count} ${
            state.result.page_count === 1 ? "page" : "pages"
          } · ${state.result.duration_ms} ms`
        : state.status === "error"
          ? state.error || "OCR failed"
          : "ready";

  return (
    <>
      <section className="mb-6 mt-2 flex flex-wrap items-end justify-between gap-5 sm:mb-8">
        <div>
          <div className="eyebrow">OPTICAL CHARACTER RECOGNITION · HOMELAB</div>
          <h1 className="mt-3 max-w-[820px] text-[38px] font-semibold leading-[1.02] tracking-[-0.045em] sm:text-[54px]">
            OCR Playground
          </h1>
          <p className="mt-4 max-w-[560px] text-[14.5px] leading-6 text-[var(--text-2)] sm:text-[15px]">
            Upload an image or PDF, extract text with OCRia-nano, and compare the original side by
            side with the raw text, rendered preview, and structured JSON.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={apiClass}
            onClick={() => void refresh()}
            title="Re-check the OCR backend"
            aria-label={`${apiLabel}. Click to re-check.`}
          >
            <span className={`status-dot ${connected ? "dot-green" : "dot-amber"}`} />
            <span>{apiLabel}</span>
            <RefreshCw size={11} className={checking ? "spin" : "opacity-50"} />
          </button>
          <div className="status-pill">
            <span className={`status-dot ${statusDot}`} />
            {statusText}
          </div>
        </div>
      </section>

      <input
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff,.gif,.pdf"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          handleFile(file);
        }}
      />

      {state.status === "idle" ? (
        <section className="panel-soft flex flex-col p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <div className="feature-icon" aria-hidden="true">
              <ScanText size={17} />
            </div>
            <h2 className="text-[15px] font-semibold tracking-[-0.01em]">Upload a document</h2>
          </div>

          <div
            className="dropzone mt-4"
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                inputRef.current?.click();
              }
            }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              handleFile(event.dataTransfer.files?.[0]);
            }}
          >
            <div className="dropzone-icon" aria-hidden="true">
              <FileImage size={20} />
            </div>
            <div className="mt-4 text-[15px] font-semibold tracking-[-0.01em]">
              Drop an image or PDF
            </div>
            <div className="mt-1.5 text-center text-[12px] leading-5 text-[var(--text-3)]">
              {extensions.join(", ")} · up to {maxUploadMb} MB
            </div>
            <button
              type="button"
              className="btn btn-dark mt-4"
              onClick={(event) => {
                event.stopPropagation();
                inputRef.current?.click();
              }}
            >
              Choose File
            </button>
          </div>
        </section>
      ) : (
        <div className="flex min-w-0 flex-col gap-4">
          <section className="panel flex flex-wrap items-center gap-3 px-4 py-3.5 sm:flex-nowrap">
            <div className="file-chip" aria-hidden="true">
              {state.isPdf ? <FileText size={17} /> : <FileImage size={17} />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-semibold tracking-[-0.01em]">
                {state.fileName}
              </div>
              <div className="mt-0.5 truncate text-[12px] text-[var(--text-3)]">
                {subtitle}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span className={statusPillClass}>
                {state.status === "processing" ? <span className="status-dot dot-amber" /> : null}
                {state.status === "complete" ? <span className="status-dot dot-green" /> : null}
                {state.status === "error" ? <span className="status-dot dot-red" /> : null}
                {statusLabel}
              </span>
              {state.status === "processing" ? (
                <button type="button" className="btn btn-ghost" onClick={cancel}>
                  Cancel
                </button>
              ) : null}
              <button type="button" className="btn btn-ghost" onClick={() => inputRef.current?.click()}>
                Replace file
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={handleReset}
                aria-label="Remove and start over"
                title="Remove and start over"
              >
                <X size={16} />
              </button>
            </div>
          </section>

          <div className="ocr-split">
            <section className="panel ocr-panel">
              <div className="ocr-panel-head">
                <div className="flex min-w-0 items-center gap-2">
                  <FileImage size={15} className="text-[var(--text-3)]" />
                  <h2 className="text-[13px] font-semibold tracking-[-0.01em]">Original</h2>
                </div>
                <div className="flex items-center gap-1.5">
                  {pages.length > 1 ? (
                    <div className="flex items-center gap-1 text-[11.5px] text-[var(--text-3)]">
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => {
                          setSelectedBox(null);
                          setPageIndex((index) => Math.max(0, index - 1));
                        }}
                        disabled={safePageIndex <= 0}
                      >
                        Prev
                      </button>
                      <span className="tabular-nums">
                        {safePageIndex + 1} / {pages.length}
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => {
                          setSelectedBox(null);
                          setPageIndex((index) => Math.min(pages.length - 1, index + 1));
                        }}
                        disabled={safePageIndex >= pages.length - 1}
                      >
                        Next
                      </button>
                    </div>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => setShowOverlay((value) => !value)}
                    disabled={!currentPage || !viewerSrc}
                    aria-pressed={showOverlay}
                    title="Toggle text-line bounding boxes"
                  >
                    {showOverlay ? <Eye size={14} /> : <EyeOff size={14} />}
                    Boxes
                  </button>
                </div>
              </div>
              <div className="ocr-panel-body">
                <div className="ocr-viewer">
                  {viewerSrc ? (
                    <div className="ocr-viewer-media">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={viewerSrc} alt={state.fileName ?? "Original document"} />
                      {overlayItems.length > 0 && currentPage ? (
                        <div className="ocr-overlay">
                          {overlayItems.map((item, index) => {
                            const left = (item.x / currentPage.width) * 100;
                            const top = (item.y / currentPage.height) * 100;
                            const width = (item.width / currentPage.width) * 100;
                            const height = (item.height / currentPage.height) * 100;
                            const confidence =
                              item.confidence != null
                                ? `${Math.round(item.confidence * 100)}%`
                                : "n/a";
                            const selected = activeSelection?.itemIndex === index;
                            return (
                              <button
                                key={index}
                                type="button"
                                className={`ocr-box ${boxTone(item.confidence)} ${
                                  selected ? "is-selected" : ""
                                }`}
                                style={{
                                  left: `${left}%`,
                                  top: `${top}%`,
                                  width: `${width}%`,
                                  height: `${height}%`,
                                }}
                                title={`${item.text} (${confidence})`}
                                aria-label={`Highlight "${item.text}" in preview`}
                                aria-pressed={selected}
                                onClick={() => handleBoxClick(index)}
                              />
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  ) : showPdfEmbed ? (
                    <iframe
                      src={`${state.fileUrl}#toolbar=0&navpanes=0`}
                      title={state.fileName ?? "PDF preview"}
                      className="ocr-pdf-frame"
                    />
                  ) : (
                    <div className="flex min-h-[320px] w-full flex-col items-center justify-center gap-2 text-[12.5px] text-[var(--text-3)]">
                      <FileImage size={24} strokeWidth={1.7} />
                      No preview available
                    </div>
                  )}
                </div>
                {state.status === "processing" ? (
                  <div className="mt-3 flex items-center gap-2 text-[12px] text-[var(--text-3)]">
                    <Loader2 size={13} className="spin" />
                    Detecting text and layout…
                  </div>
                ) : overlayItems.length > 0 ? (
                  <div className="mt-2 text-[11.5px] text-[var(--text-3)]">
                    Click a box to highlight the matching text in Preview.
                  </div>
                ) : null}
              </div>
            </section>

            <section className="panel ocr-panel">
              <div className="ocr-panel-head">
                <div className="flex min-w-0 items-center gap-2">
                  <ScanText size={15} className="text-[var(--text-3)]" />
                  <h2 className="text-[13px] font-semibold tracking-[-0.01em]">Result</h2>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => void handleCopy()}
                  disabled={!tabContent}
                  title="Copy the current tab"
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <div className="ocr-panel-body">
                <div className="ocr-tabs-row">
                  <div className="segmented" role="tablist" aria-label="OCR result views">
                    {(
                      [
                        ["text", "Raw text"],
                        ["preview", "Preview"],
                        ["json", "JSON"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={tab === id}
                        className={`segmented-item ${tab === id ? "is-active" : ""}`}
                        onClick={() => setTab(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {tab === "text" && state.result ? (
                    <span className="text-[11px] text-[var(--text-3)]">
                      {state.result.text.length.toLocaleString()} chars
                    </span>
                  ) : null}
                </div>

                {state.status === "processing" ? (
                  <div className="ocr-empty">
                    <Loader2 size={18} className="spin" />
                    <span>Running OCR with {engineLabel}…</span>
                  </div>
                ) : state.status === "error" ? (
                  <div className="error-box mt-3">
                    <X size={15} className="mt-0.5 shrink-0" />
                    <span>{state.error || "OCR failed."}</span>
                  </div>
                ) : state.result && tab === "text" ? (
                  <pre className="ocr-pre">{state.result.text || "No text detected."}</pre>
                ) : state.result && tab === "json" ? (
                  <pre className="ocr-pre ocr-json">
                    {JSON.stringify(state.result.json, null, 2)}
                  </pre>
                ) : state.result ? (
                  <div ref={previewRef} className="ocr-markdown transcript-text">
                    <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={rehypePlugins}>
                      {state.result.markdown || state.result.text || "_No content detected._"}
                    </ReactMarkdown>
                  </div>
                ) : null}
              </div>
            </section>
          </div>
        </div>
      )}

      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast ${toast.tone === "error" ? "toast-error" : "toast-default"}`}
            role="status"
          >
            {toast.text}
          </div>
        ))}
      </div>
    </>
  );
}
