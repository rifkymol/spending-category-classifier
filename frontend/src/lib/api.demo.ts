/**
 * lib/api.ts in the static demo: next.config.ts resolves "@/lib/api" to this file when
 * NEXT_PUBLIC_DEMO=1, so the demo build contains no API URL and no code that reads or sends a file.
 * Every call fails; the demo uses lib/demo.ts's precomputed files instead.
 */

import type * as Real from "./api";
import { translate, type Locale } from "./i18n";

export const API_URL = "";
// The same values as lib/api.ts.
export const MAX_BYTES = 5 * 1024 * 1024;
export const REVIEW_THRESHOLD = 0.6;
export const MAX_INCOME = 1e12;

const unavailable = (locale: Locale) => Promise.reject(new Error(translate(locale, "demo.noFiles")));

export const isPdf: typeof Real.isPdf = (file) => file.name.toLowerCase().endsWith(".pdf");
export const classify: typeof Real.classify = (_file, locale) => unavailable(locale);
export const fetchInsights: typeof Real.fetchInsights = (_rows, _income, locale) => unavailable(locale);

export const REPORT_FORMATS = ["csv", "xlsx", "pdf"] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];
export const downloadReport: typeof Real.downloadReport = (_rows, _format, _income, locale) => unavailable(locale);

// Fails to compile when lib/api.ts gains an export this stand-in lacks.
type Missing = Exclude<keyof typeof Real, keyof typeof import("./api.demo")>;
export const COMPLETE: [Missing] extends [never] ? true : Missing = true;
