"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { computeErrorRates, formatRate } from "@/features/asr/lib/compare";

interface CompareReferenceProps {
  hypothesis: string;
}

export function CompareReference({ hypothesis }: CompareReferenceProps) {
  const [open, setOpen] = useState(false);
  const [reference, setReference] = useState("");

  const rates = useMemo(() => {
    if (!reference.trim() || !hypothesis.trim()) return null;
    return computeErrorRates(reference, hypothesis);
  }, [hypothesis, reference]);

  return (
    <section className="panel p-4 sm:p-5">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 text-left"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <span className="text-[14px] font-semibold tracking-[-0.01em]">Compare with reference</span>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>

      {open ? (
        <div className="mt-4">
          <label
            htmlFor="reference-transcript"
            className="mb-1.5 block text-[12px] font-medium text-[var(--text-2)]"
          >
            Reference transcript
          </label>
          <textarea
            id="reference-transcript"
            className="field min-h-[88px] w-full resize-y"
            placeholder="Paste the ground-truth transcript here to compare against the model outputâ€¦"
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            spellCheck={false}
          />

          {rates ? (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="metric-box">
                <div className="stat-label">CER</div>
                <div className="stat-value tabular-nums">{formatRate(rates.cer)}</div>
                <div className="stat-hint">character error rate</div>
              </div>
              <div className="metric-box">
                <div className="stat-label">WER</div>
                <div className="stat-value tabular-nums">{formatRate(rates.wer)}</div>
                <div className="stat-hint">word error rate</div>
              </div>
              <div className="metric-box">
                <div className="stat-label">REF CHARS</div>
                <div className="stat-value tabular-nums">{rates.referenceChars}</div>
                <div className="stat-hint">after normalization</div>
              </div>
              <div className="metric-box">
                <div className="stat-label">REF WORDS</div>
                <div className="stat-value tabular-nums">{rates.referenceWords}</div>
                <div className="stat-hint">whitespace tokens</div>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-[12.5px] text-[var(--text-3)]">
              Enter a reference transcript to compute CER and WER locally.
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
