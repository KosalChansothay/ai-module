export interface LanguageOption {
  code: string;
  name: string;
}

export interface ServerInfo {
  language: string | null;
  languages: LanguageOption[];
  model: string;
  precision: string;
  sample_rate: number;
  decoding_method: string;
}

export interface SegmentItem {
  start: number;
  end: number;
  text: string;
}

export interface WordItem {
  start: number;
  end: number;
  text: string;
}

export interface SpectrogramData {
  cols: number;
  rows: number;
  data: number[];
}

export type SessionStatus =
  | "idle"
  | "preparing"
  | "recording"
  | "transcribing"
  | "complete"
  | "cancelled"
  | "error";

export type SessionSource = "file" | "mic";

export interface SessionState {
  status: SessionStatus;
  source: SessionSource | null;
  fileName: string | null;
  fileSize: number | null;
  fileUrl: string | null;
  peaks: number[] | null;
  spectrogram: SpectrogramData | null;
  duration: number;
  partialText: string;
  text: string;
  separator: string;
  segments: SegmentItem[];
  words: WordItem[];
  rtf: number | null;
  requestMs: number | null;
  roundTripMs: number | null;
  language: string | null;
  error: string | null;
  micActive: boolean;
  micLevel: number;
  micLevels: number[];
  recordingMs: number;
  elapsedMs: number;
  streamProgress: number | null;
  partialTick: number;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: "default" | "error";
}

export interface TranscribeResponse {
  text: string;
  duration: number;
  rtf: number;
  separator?: string;
  language?: string | null;
  segments?: SegmentItem[];
  words?: WordItem[];
}
