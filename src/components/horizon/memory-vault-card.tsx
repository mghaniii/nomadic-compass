"use client";

import { memo } from "react";
import { Zap } from "lucide-react";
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

export const MemoryVaultCard = memo(function MemoryVaultCard({ vault, onStartActiveRecall }: MemoryVaultProps) {
  const preservedCount = vault?.preservedCount ?? 0;
  const fadingCount = vault?.fadingCount ?? 0;
  const preservedItems = vault?.preservedItems?.slice(0, 2) ?? [];
  const fadingItems = vault?.fadingItems?.slice(0, 2) ?? [];
  const sessionDuration =
    preservedCount === 0 && fadingCount === 0
      ? "Siap dimulai"
      : vault?.quickSessionDuration ?? "~4 mnt";

  return (
    <div className="rounded-xl bg-white p-4 flex flex-col justify-between shadow-xs border border-[#f0eee6]">
      <div className="flex flex-col gap-1.5">
        {/* Header */}
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-[#73787a] font-semibold">
            Brankas Memori
          </span>
          <div className="flex items-center gap-2 text-[10px] text-[#73787a] font-mono">
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-[#496457]" />
              Terjaga
            </span>
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-[#69250f]" />
              Memudar
            </span>
          </div>
        </div>

        {/* 2-Column Health Grid */}
        <div className="grid grid-cols-2 gap-2 mt-1">
          {/* Terjaga (>85%) */}
          <div className="p-2 rounded-lg bg-[#f6f3ec] flex flex-col gap-1 border border-[#f0eee6]">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#496457] pb-1 border-b border-[#f0eee6]">
              <span>Terjaga ({preservedCount})</span>
              <span className="font-mono">&gt;85%</span>
            </div>
            {preservedItems.length > 0 ? (
              preservedItems.map((item) => (
                <div key={item.id} className="flex justify-between text-[11px] text-[#1c1c17]">
                  <span className="truncate">{cleanVaultConceptTitle(item.conceptTitle)}</span>
                  <span className="font-semibold text-[#496457]">{item.retentionPercent}%</span>
                </div>
              ))
            ) : (
              <span className="text-[10px] text-[#73787a] italic py-1">
                Belum ada memori
              </span>
            )}
          </div>

          {/* Memudar (<45%) */}
          <div className="p-2 rounded-lg bg-[#ffdbd0]/30 flex flex-col gap-1 border border-[#ffb59f]/40">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#793019] pb-1 border-b border-[#ffb59f]/60">
              <span>Memudar ({fadingCount})</span>
              <span className="font-mono">&lt;45%</span>
            </div>
            {fadingItems.length > 0 ? (
              fadingItems.map((item) => (
                <div key={item.id} className="flex justify-between text-[11px] text-[#1c1c17]">
                  <span className="truncate">{cleanVaultConceptTitle(item.conceptTitle)}</span>
                  <span className="font-semibold text-[#69250f]">{item.retentionPercent}%</span>
                </div>
              ))
            ) : (
              <span className="text-[10px] text-[#73787a] italic py-1">
                Kondisi prima (0)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="pt-2 mt-2 flex items-center justify-between border-t border-[#f0eee6]">
        <span className="text-[11px] text-[#424849]">Sesi kilat: {sessionDuration}</span>
        <button
          type="button"
          onClick={onStartActiveRecall}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#16282d] text-white text-[11px] font-semibold hover:bg-[#2c3e43] active:bg-[#16282d] transition-colors shadow-xs"
        >
          <Zap className="h-3.5 w-3.5 text-[#cbead9]" />
          <span>Active Recall</span>
        </button>
      </div>
    </div>
  );
});

