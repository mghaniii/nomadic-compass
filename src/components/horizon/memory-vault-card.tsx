"use client";

import { memo } from "react";
import { Archive, Clock, Zap, AlertCircle } from "lucide-react";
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
  const preservedItems = vault?.preservedItems?.slice(0, 3) ?? [];
  const fadingItems = vault?.fadingItems?.slice(0, 2) ?? [];
  const sessionDuration =
    preservedCount === 0 && fadingCount === 0
      ? "Siap dimulai"
      : vault?.quickSessionDuration ?? "~4 mnt";

  return (
    <div className="flex flex-col gap-[14px] rounded-xl bg-white p-8 shadow-xs border border-[#D9E0E7] transition-colors dark:bg-[#101c1e] dark:border-white/10">
      {/* Header: eyebrow + judul + aksi buka brankas */}
      <div className="flex items-center justify-between gap-3 border-b border-[#F5F5F4] pb-3 dark:border-white/10">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[10px] font-bold uppercase tracking-[0.5px] text-[#78716C] dark:text-[#8ea5a0]">
            Brankas Memori
          </span>
          <h3 className="text-[20px] font-bold leading-7 text-[#1C1C17] dark:text-[#e5ede9]">
            Retensi &amp; Interval Recall
          </h3>
        </div>
        <button
          type="button"
          onClick={onStartActiveRecall}
          title="Buka Brankas Memori"
          aria-label="Buka Brankas Memori"
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#E7E5E4]/80 bg-[#F6F3EC] text-[#78716C] transition-colors hover:bg-[#EFECE3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16282D]/40 dark:border-white/15 dark:bg-[#152327] dark:text-[#8ea5a0] dark:hover:bg-white/5 dark:focus-visible:ring-white/40"
        >
          <Archive className="h-4 w-4" />
        </button>
      </div>

      {/* 3-Tier Retention Breakdown */}
      <div className="flex flex-col gap-3">
        {/* Tier 1: Terjaga Kuat (>85%) */}
        <div className="flex flex-col gap-[7px] rounded-2xl border border-[#E7E5E4]/70 bg-[#F6F3EC]/70 p-[12px_14px] transition-colors dark:border-white/10 dark:bg-[#152327]">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-[12px] font-bold text-[#292524] dark:text-[#e5ede9]">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#496457] dark:bg-[#52b788]" />
              Terjaga Kuat ({preservedCount})
            </span>
            <span className="rounded-full bg-[#EAF0EC] px-2 py-0.5 text-[11px] font-bold text-[#496457] dark:bg-[#2d6a4f]/30 dark:text-[#95d5b2]">
              &gt;85%
            </span>
          </div>
          {preservedItems.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              {preservedItems.map((item) => (
                <div key={item.id} className="flex flex-col gap-[3px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-medium text-[#44403C] dark:text-[#8ea5a0]">
                      {cleanVaultConceptTitle(item.conceptTitle)}
                    </span>
                    <span className="shrink-0 text-[11px] font-bold tabular-nums text-[#496457] dark:text-[#95d5b2]">
                      {item.retentionPercent}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E7E5E4]/80 dark:bg-white/10">
                    <div
                      className="h-full rounded-full bg-[#496457] transition-all duration-500 dark:bg-[#52b788]"
                      style={{ width: `${item.retentionPercent}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <span className="py-1 text-[11px] italic text-[#78716C] dark:text-[#8ea5a0]">
              Belum ada memori tersimpan
            </span>
          )}
        </div>

        {/* Kelompok memudar: Tier 2 & Tier 3 dalam 2 kolom */}
        <div className="flex flex-col gap-[7px]">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-[12px] font-bold text-[#292524] dark:text-[#e5ede9]">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#E5A110]" />
              Memudar ({fadingCount})
            </span>
            <span className="rounded-full bg-[#FFF2DE] px-2 py-0.5 text-[10px] font-bold text-[#8F5500] dark:bg-[#422218]/60 dark:text-[#fca5a5]">
              &lt;45%
            </span>
          </div>

          {fadingItems.length > 0 ? (
            <div className="grid grid-cols-2 gap-3">
              {fadingItems.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-[3px] rounded-2xl bg-[#F6F3EC]/70 p-3 transition-colors dark:bg-[#152327]"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-[11px] font-medium text-[#44403C] dark:text-[#8ea5a0]">
                      {cleanVaultConceptTitle(item.conceptTitle)}
                    </span>
                    <span className="shrink-0 text-[11px] font-bold tabular-nums text-[#8F5500] dark:text-[#fca5a5]">
                      {item.retentionPercent}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E7E5E4]/80 dark:bg-white/10">
                    <div
                      className="h-full rounded-full bg-[#E5A110] transition-all duration-500"
                      style={{ width: `${item.retentionPercent}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-[#F6F3EC]/70 p-3 text-[11px] italic text-[#78716C] transition-colors dark:bg-[#152327] dark:text-[#8ea5a0]">
              Kondisi prima — tidak ada memori yang memudar
            </div>
          )}

          {fadingCount > 0 && (
            <div className="flex items-center gap-1 text-[10px] font-medium text-[#8F5500] dark:text-[#fbbf24]">
              <AlertCircle className="h-2 w-2 shrink-0 text-[#F43F5E]" />
              <span>Perlu penguatan memori hari ini</span>
            </div>
          )}
        </div>
      </div>

      {/* Footer Action Bar */}
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-[#F5F5F4] pt-3 dark:border-white/10">
        <span className="flex min-w-0 items-center gap-2 text-[12px] font-medium text-[#78716C] dark:text-[#8ea5a0]">
          <Clock className="h-3 w-3 shrink-0" />
          <span className="truncate">Sesi kilat: {sessionDuration}</span>
        </span>
        <button
          type="button"
          onClick={onStartActiveRecall}
          className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-2 rounded-full bg-[#16282D] px-5 py-2.5 text-[12px] font-bold text-white transition-colors hover:bg-[#2c3e43] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16282D]/40 dark:bg-[#1a333a] dark:text-[#e5ede9] dark:hover:bg-[#244650] dark:focus-visible:ring-white/40"
        >
          <Zap className="h-3.5 w-3.5 text-[#cbead9] dark:text-[#95d5b2]" />
          <span>Mulai Active Recall</span>
        </button>
      </div>
    </div>
  );
});
