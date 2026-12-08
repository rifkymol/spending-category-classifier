"use client";

import { useId, useState } from "react";
import { LockIcon, UploadIcon } from "./icons";
import { loadSample, SAMPLES, type DemoSample } from "@/lib/demo";
import { useLocale, type Locale, type MessageKey } from "@/lib/i18n";
import type { ClassifyResponse } from "@/lib/types";

interface Props {
  onResult: (result: ClassifyResponse, sample: DemoSample, locale: Locale) => void;
}

const CHOICES: { sample: DemoSample; label: MessageKey; note: MessageKey }[] = [
  { sample: "sample-csv", label: "demo.tryCsv", note: "demo.tryCsvNote" },
  { sample: "sample-pdf", label: "demo.tryPdf", note: "demo.tryPdfNote" },
];

/**
 * The upload screen of the static demo (lib/demo.ts): two synthetic samples to try. A file the
 * user drops or picks is never read, not even its name: the demo only says it doesn't process files.
 */
export default function DemoUpload({ onResult }: Props) {
  const { locale, t } = useLocale();
  const inputId = useId();
  const [loading, setLoading] = useState<DemoSample | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(sample: DemoSample) {
    if (loading) return;
    setError(null);
    setLoading(sample);
    try {
      onResult(await loadSample(sample, locale), sample, locale);
    } catch {
      setError(t("demo.loadError"));
      setLoading(null);
    }
  }

  const refuseFile = () => setError(t("demo.noFiles"));

  return (
    <section aria-labelledby="demo-heading" className="animate-fade-in">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="demo-heading" className="text-3xl font-semibold tracking-tight sm:text-4xl">
            {t("demo.heading")}
          </h2>
          <p className="mt-2 text-ink-2">{t("demo.sub")}</p>
        </div>
        <p className="inline-flex items-center gap-1.5 self-start rounded-full bg-accent-soft px-3 py-1 text-xs font-medium text-accent sm:self-auto">
          <LockIcon className="h-3.5 w-3.5" />
          {t("demo.privacy")}
        </p>
      </div>

      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        {CHOICES.map(({ sample, label, note }) => (
          <button
            key={sample}
            type="button"
            onClick={() => choose(sample)}
            disabled={loading !== null}
            className="focus-ring flex flex-col items-start rounded-xl border border-line-strong bg-surface px-5 py-5 text-left transition-colors duration-150 hover:border-accent disabled:opacity-60"
          >
            <span className="font-medium text-ink">
              {loading === sample ? (
                <span role="status" className="inline-flex items-center gap-2">
                  <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-line-strong border-t-accent" />
                  {t("upload.loading")}
                </span>
              ) : (
                <>
                  {t(label)} <span aria-hidden="true">→</span>
                </>
              )}
            </span>
            <span className="mt-1 text-sm text-muted">{t(note)}</span>
            <span className="mt-2 font-mono text-xs text-muted">{SAMPLES[sample].fileName}</span>
          </button>
        ))}
      </div>

      {/* A drop or pick is refused without touching the file (no FileReader, no arrayBuffer). */}
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          refuseFile();
        }}
        className={`mt-4 flex cursor-pointer items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-6 text-center text-sm transition-colors duration-200 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent ${
          dragging ? "border-accent bg-accent-soft" : "border-line-strong text-muted hover:border-ink-2/40"
        }`}
      >
        <UploadIcon className="h-5 w-5 shrink-0" />
        <span>{t("demo.ownFile")}</span>
        <input
          id={inputId}
          type="file"
          accept=".csv,.pdf,text/csv,application/pdf"
          className="sr-only"
          onChange={(e) => {
            e.target.value = "";
            refuseFile();
          }}
        />
      </label>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
