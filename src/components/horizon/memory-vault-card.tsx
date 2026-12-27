"use client";

import { memo } from "react";
import { Sparkles } from "lucide-react";
import { ACTIVE_RECALL_CONFIG } from "@/lib/horizon/ebbinghaus";
import type { MemoryVaultSummary } from "@/lib/horizon/types";

interface MemoryVaultProps {
  vault?: MemoryVaultSummary;
  onStartActiveRecall?: () => void;
}

export function cleanVaultConceptTitle(rawTitle?: string): string {
  if (!rawTitle) return "";
  return rawTitle
    .replace(/^(?:Zen Focus(?:\s+Active)?\s+Recall:\s*)/i, "")
    .replace(/^(?:Active Recall:\s*)/i, "")
    .trim();
}

export const MemoryVaultCard = memo(function MemoryVaultCard({
  vault,
  onStartActiveRecall,
}: MemoryVaultProps) {
  const preservedCount = vault?.preservedCount ?? 0;
  const fadingCount = vault?.fadingCount ?? 0;
  const preservedItems = vault?.preservedItems ?? [];
  const fadingItems = vault?.fadingItems ?? [];
  // Kartu Memory Vault = kartu Active Recall per subtopik (bukan soal kuis).
  const totalSubtopicCards = preservedCount + fadingCount;
  const preservedThreshold = Math.round(
    ACTIVE_RECALL_CONFIG.PRESERVED_THRESHOLD * 100
  );
  const MAX_DISPLAY_ITEMS = 3;
  const sessionDuration =
    preservedCount === 0 && fadingCount === 0
      ? "siap dimulai"
      : vault?.quickSessionDuration ?? "~4 mnt";

  return (
    <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#e5e2db] bg-white p-6 transition-colors dark:border-white/10 dark:bg-[#101c1e]">
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#73787a] dark:text-[#8ea5a0]">
            Brankas Memori
          </span>
          <h3 className="text-[18px] font-bold tracking-[-0.01em] text-[#16282d] dark:text-[#f2f7f5]">
            Retensi &amp; Interval Recall
          </h3>
        </div>

        {/* Row 1: Terjaga kuat */}
        <div className="flex flex-col gap-2 rounded-xl bg-[#f6f3ec] px-3.5 py-3 dark:bg-[#152327]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-col">
              <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
                Terjaga kuat ({preservedCount}
                {totalSubtopicCards > 0 && `/${totalSubtopicCards}`} subtopik)
              </span>
              {preservedItems.length === 0 && (
                <span className="text-[11px] text-[#73787a] dark:text-[#8ea5a0]">
                  Belum ada subtopik terjaga.
                </span>
              )}
            </div>
            <span className="shrink-0 rounded-full bg-[#dcebe0] px-2 py-0.5 text-[10px] font-bold text-[#1d543c] dark:bg-[#1d3f35] dark:text-[#95d5b2]">
              &ge;{preservedThreshold}%
            </span>
          </div>
          {preservedItems.length > 0 && (
            <div className="flex max-h-36 flex-col gap-1.5 overflow-y-auto pr-1">
              {preservedItems.slice(0, MAX_DISPLAY_ITEMS).map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-2 text-[11px]">
                  <span
                    title={cleanVaultConceptTitle(item.conceptTitle)}
                    className="min-w-0 flex-1 break-words leading-snug text-[#424849] dark:text-[#a3b5b2]"
                  >
                    {cleanVaultConceptTitle(item.conceptTitle)}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-[#2d6a4f] dark:text-[#95d5b2]">
                    {item.retentionPercent}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Row 2: Memudar */}
        <div className="flex flex-col gap-2 rounded-xl bg-[#f6f3ec] px-3.5 py-3 dark:bg-[#152327]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-col">
              <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
                Memudar ({fadingCount}
                {totalSubtopicCards > 0 && `/${totalSubtopicCards}`} subtopik)
              </span>
              {fadingItems.length === 0 && (
                <span className="text-[11px] text-[#73787a] dark:text-[#8ea5a0]">
                  Tidak ada subtopik yang memudar.
                </span>
              )}
            </div>
            <span className="shrink-0 rounded-full bg-[#f9efd8] px-2 py-0.5 text-[10px] font-bold text-[#8f5500] dark:bg-[#3d2c12] dark:text-[#fbbf24]">
              &lt;{preservedThreshold}%
            </span>
          </div>
          {fadingItems.length > 0 && (
            <div className="flex max-h-44 flex-col gap-1.5 overflow-y-auto pr-1">
              {fadingItems.slice(0, MAX_DISPLAY_ITEMS).map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-2 text-[11px]">
                  <span
                    title={cleanVaultConceptTitle(item.conceptTitle)}
                    className="min-w-0 flex-1 break-words leading-snug text-[#424849] dark:text-[#a3b5b2]"
                  >
                    {cleanVaultConceptTitle(item.conceptTitle)}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-[#8f5500] dark:text-[#fbbf24]">
                    {item.retentionPercent}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="truncate text-xs text-[#64748b] dark:text-[#8ea5a0]">
          Sesi kilat: {sessionDuration}
        </span>
        <button
          type="button"
          onClick={onStartActiveRecall}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-[#102629] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1c3b40] dark:bg-[#1a333a] dark:hover:bg-[#244650]"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#95d5b2]" />
          <span>Mulai Active Recall</span>
        </button>
      </div>
    </div>
  );
});
