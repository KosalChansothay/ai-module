export interface OcrBbox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OcrTextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  confidence?: number | null;
  [key: string]: unknown;
}

export interface OcrTableCell {
  text?: string | null;
  bbox?: OcrBbox;
  [key: string]: unknown;
}

export interface OcrBlock {
  kind: string;
  text?: string | null;
  bbox: OcrBbox;
  text_item_indices?: number[];
  header?: OcrTableCell[];
  rows?: OcrTableCell[][];
  [key: string]: unknown;
}

export interface OcrPage {
  page_num: number;
  page_label?: string | null;
  width: number;
  height: number;
  text: string;
  blocks: OcrBlock[];
  text_items: OcrTextItem[];
}

export interface OcrStructured {
  engine: string;
  engine_version: string | null;
  backend: string;
  page_count: number;
  pages: OcrPage[];
}

export interface OcrPreviewPage {
  page_num: number;
  width: number;
  height: number;
  mime: string;
  data: string;
}

export interface OcrResponse {
  file_name: string;
  engine: string;
  engine_version: string | null;
  duration_ms: number;
  page_count: number;
  text: string;
  markdown: string;
  json: OcrStructured;
  preview_pages: OcrPreviewPage[];
}

export interface OcrServerInfo {
  engine: string;
  engine_version: string | null;
  backend: string;
  model_package: string;
  weights_dir: string;
  models_ready: boolean;
  max_upload_mb: number;
  max_pages: number;
  supported_extensions: string[];
  device: string;
}

export type OcrStatus = "idle" | "processing" | "complete" | "error";

export interface OcrState {
  status: OcrStatus;
  fileName: string | null;
  fileSize: number | null;
  fileUrl: string | null;
  isPdf: boolean;
  result: OcrResponse | null;
  error: string | null;
}

export interface OcrResultTab {
  id: "text" | "preview" | "json";
  label: string;
}
