function levenshtein(a: ArrayLike<string>, b: ArrayLike<string>): number {
  const n = a.length;
  const m = b.length;
  if (n === 0) return m;
  if (m === 0) return n;
  let prev = new Uint32Array(m + 1);
  let curr = new Uint32Array(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    curr[0] = i;
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const swap = prev;
    prev = curr;
    curr = swap;
  }
  return prev[m];
}

function normalizeText(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[.,!?;:"'()[\]{}Â«Â»â€¦â€”â€“\-_/\\|~`@#$%^&*+=<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface ErrorRates {
  cer: number;
  wer: number;
  referenceChars: number;
  referenceWords: number;
}

export function computeErrorRates(reference: string, hypothesis: string): ErrorRates {
  const ref = normalizeText(reference);
  const hyp = normalizeText(hypothesis);

  const refChars = Array.from(ref);
  const hypChars = Array.from(hyp);
  const cer = refChars.length === 0 ? 0 : levenshtein(refChars, hypChars) / refChars.length;

  const refWords = ref.length === 0 ? [] : ref.split(" ");
  const hypWords = hyp.length === 0 ? [] : hyp.split(" ");
  const wer = refWords.length === 0 ? 0 : levenshtein(refWords, hypWords) / refWords.length;

  return {
    cer,
    wer,
    referenceChars: refChars.length,
    referenceWords: refWords.length,
  };
}

export function formatRate(rate: number): string {
  if (!Number.isFinite(rate)) return "â€”";
  return `${(rate * 100).toFixed(1)}%`;
}
