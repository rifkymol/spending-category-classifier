"use client";

import { REPO_URL } from "@/lib/demo";
import { useLocale } from "@/lib/i18n";

/** Shown on every screen of the static demo (lib/demo.ts). */
export default function DemoBanner() {
  const { t } = useLocale();
  return (
    <div role="note" className="border-b border-line bg-accent-soft px-4 py-2 text-center text-sm text-ink">
      {t("demo.banner")}{" "}
      <a
        href={REPO_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="focus-ring whitespace-nowrap rounded-sm font-medium text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent"
      >
        {t("demo.bannerLink")}
      </a>
    </div>
  );
}
