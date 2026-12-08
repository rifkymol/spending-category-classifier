/**
 * lib/labelsStore.ts in the static demo: next.config.ts resolves "@/lib/labelsStore" to this file
 * when NEXT_PUBLIC_DEMO=1, so the demo build has no code that opens the corrections database
 * (scripts/check-demo.mjs checks that its name is absent). Nothing is remembered: every call
 * does nothing, and the "Remember my corrections" controls are hidden in the demo.
 */

import type * as Real from "./labelsStore";

export type { Direction, ImportResult, LabelPayload, StoredLabel } from "./labelsStore";

// The same values as lib/labelsStore.ts.
export const MAX_LABEL_CHARS = 300;
export const MAX_LABELS = 20_000;

export const labelKey: typeof Real.labelKey = (description, direction) => `${description}|${direction ?? ""}`;
export const subscribeLabels: typeof Real.subscribeLabels = () => () => {};
export const getCachedCount: typeof Real.getCachedCount = () => 0;
export const getServerCount: typeof Real.getServerCount = () => 0;
export const isEnabled: typeof Real.isEnabled = () => false;
export const setEnabled: typeof Real.setEnabled = () => {};
export const saveLabel: typeof Real.saveLabel = async () => false;
export const getAll: typeof Real.getAll = async () => [];
export const labelsForUpload: typeof Real.labelsForUpload = async () => [];
export const count: typeof Real.count = async () => 0;
export const clearAll: typeof Real.clearAll = async () => false;
export const importCsv: typeof Real.importCsv = async () => null;

// Fails to compile when lib/labelsStore.ts gains an export this stand-in lacks.
type Missing = Exclude<keyof typeof Real, keyof typeof import("./labelsStore.demo")>;
export const COMPLETE: [Missing] extends [never] ? true : Missing = true;
