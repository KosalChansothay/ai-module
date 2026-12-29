export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_ASR_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://127.0.0.1:8790"
).replace(/\/+$/, "");

export function getWsUrl(): string {
  const url = new URL(API_BASE_URL);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = "/ws";
  url.search = "";
  return url.toString();
}

export const SAMPLE_RATE = 16000;
