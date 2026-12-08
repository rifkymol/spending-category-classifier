/**
 * The public static demo (GitHub Pages; `npm run build:demo` sets NEXT_PUBLIC_DEMO=1).
 *
 * It has no backend and never reads or sends a file. Its data is the real API's output for two
 * synthetic samples, precomputed by backend/scripts/export_demo_fixtures.py into public/demo/ and
 * loaded from this same site. next.config.ts swaps lib/api.ts and lib/labelsStore.ts for their
 * .demo.ts stand-ins, so the demo build holds no API URL and no corrections database.
 * scripts/check-demo.mjs checks the built site.
 */

import type { Locale } from "./i18n";
import type { ClassifyResponse } from "./types";

export const DEMO = process.env.NEXT_PUBLIC_DEMO === "1";
/** The site's base path ("/spending-category-classifier" on GitHub Pages; set in next.config.ts). */
export const BASE_PATH = process.env.DEMO_BASE_PATH ?? "";
export const REPO_URL = "https://github.com/rifkymol/spending-category-classifier";

/** The synthetic samples, named like their files in public/demo/. */
export const SAMPLES = {
  "sample-csv": { fileName: "sample_transactions.csv" },
  "sample-pdf": { fileName: "bca-sample-statement.pdf" },
} as const;
export type DemoSample = keyof typeof SAMPLES;

const demoFile = (name: string) => `${BASE_PATH}/demo/${name}`;

/** The precomputed classify response (rows, summary, insights) for a sample, in `locale`. */
export async function loadSample(sample: DemoSample, locale: Locale, signal?: AbortSignal): Promise<ClassifyResponse> {
  const res = await fetch(demoFile(`${sample}.${locale}.json`), { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** The precomputed report for a sample. The CSV report is English in every language, like the API's. */
export function reportUrl(sample: DemoSample, format: "csv" | "xlsx" | "pdf", locale: Locale): string {
  return demoFile(format === "csv" ? `${sample}.report.csv` : `${sample}.report.${locale}.${format}`);
}
