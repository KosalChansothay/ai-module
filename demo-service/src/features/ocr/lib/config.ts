export const OCR_API_BASE_URL = (
  process.env.NEXT_PUBLIC_OCR_API_URL || "http://127.0.0.1:8791"
).replace(/\/+$/, "");
