import type { SpectrogramData } from "./types";

export const TARGET_SAMPLE_RATE = 16000;

interface AudioContextWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

function makeAudioContext(): AudioContext {
  const win = window as unknown as AudioContextWindow;
  const Ctor = window.AudioContext || win.webkitAudioContext;
  if (!Ctor) throw new Error("Web Audio is not available in this browser.");
  return new Ctor();
}

export async function decodeBlobToMono(
  blob: Blob,
  targetRate = TARGET_SAMPLE_RATE,
): Promise<{ pcm: Float32Array; sourceDuration: number }> {
  const ctx = makeAudioContext();
  let decoded: AudioBuffer;
  try {
    const buffer = await blob.arrayBuffer();
    decoded = await ctx.decodeAudioData(buffer.slice(0));
  } finally {
    await ctx.close().catch(() => undefined);
  }

  if (!Number.isFinite(decoded.duration) || decoded.duration <= 0) {
    throw new Error("Audio file contains no decodable samples.");
  }

  const length = Math.max(1, Math.ceil(decoded.duration * targetRate));
  const offline = new OfflineAudioContext(1, length, targetRate);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const rendered = await offline.startRendering();
  const pcm = rendered.getChannelData(0);
  return { pcm, sourceDuration: decoded.duration };
}

export function computePeaks(pcm: Float32Array, buckets = 300): number[] {
  const count = Math.max(1, Math.floor(buckets));
  const peaks: number[] = new Array(count).fill(0);
  if (pcm.length === 0) return peaks;

  const size = Math.max(1, Math.floor(pcm.length / count));
  let max = 0;
  for (let b = 0; b < count; b++) {
    const start = b * size;
    const end = b === count - 1 ? pcm.length : Math.min(pcm.length, start + size);
    let local = 0;
    for (let i = start; i < end; i++) {
      const v = Math.abs(pcm[i]);
      if (v > local) local = v;
    }
    peaks[b] = local;
    if (local > max) max = local;
  }
  if (max <= 0) return peaks.map(() => 0.03);
  return peaks.map((p) => Math.max(0.02, Math.min(1, p / max)));
}

function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    const wLenRe = Math.cos(angle);
    const wLenIm = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      const half = len >> 1;
      for (let k = 0; k < half; k++) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + half] * wRe - im[i + k + half] * wIm;
        const vIm = re[i + k + half] * wIm + im[i + k + half] * wRe;
        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + half] = uRe - vRe;
        im[i + k + half] = uIm - vIm;
        const nextRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nextRe;
      }
    }
  }
}

export function computeSpectrogram(
  pcm: Float32Array,
  cols = 220,
  rows = 64,
): SpectrogramData {
  const N = 1024;
  const columnCount = Math.max(1, cols);
  const rowCount = Math.max(1, rows);
  const data: number[] = new Array(columnCount * rowCount).fill(0);
  if (pcm.length === 0) return { cols: columnCount, rows: rowCount, data };

  const hann = new Float64Array(N);
  for (let i = 0; i < N; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));

  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const maxStart = Math.max(0, pcm.length - N);
  let maxMag = 1e-9;

  for (let c = 0; c < columnCount; c++) {
    const start = columnCount === 1 ? 0 : Math.floor((c / (columnCount - 1)) * maxStart);
    for (let i = 0; i < N; i++) {
      const idx = start + i;
      re[i] = (idx < pcm.length ? pcm[idx] : 0) * hann[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let r = 0; r < rowCount; r++) {
      const binStart = Math.floor((r * (N / 2)) / rowCount);
      const binEnd = Math.max(binStart + 1, Math.floor(((r + 1) * (N / 2)) / rowCount));
      let sum = 0;
      for (let bin = binStart; bin < binEnd; bin++) {
        sum += Math.hypot(re[bin], im[bin]);
      }
      const mag = sum / Math.max(1, binEnd - binStart);
      data[r * columnCount + c] = mag;
      if (mag > maxMag) maxMag = mag;
    }
  }

  const logMax = Math.log1p(maxMag);
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.max(0, Math.min(1, Math.log1p(data[i]) / logMax));
  }
  return { cols: columnCount, rows: rowCount, data };
}

export function mimeToExtension(mime: string): string {
  const type = (mime || "").toLowerCase();
  if (type.includes("ogg")) return "ogg";
  if (type.includes("mp4") || type.includes("m4a") || type.includes("aac")) return "m4a";
  if (type.includes("wav")) return "wav";
  return "webm";
}

export function concatFloat32(chunks: Float32Array[]): Float32Array {
  let total = 0;
  for (const chunk of chunks) total += chunk.length;
  const out = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export function encodeWavBlob(pcm: Float32Array, sampleRate: number): Blob {
  const bytesPerSample = 2;
  const dataSize = pcm.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeString = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (let i = 0; i < pcm.length; i++) {
    const sample = Math.max(-1, Math.min(1, pcm[i]));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += bytesPerSample;
  }
  return new Blob([buffer], { type: "audio/wav" });
}
