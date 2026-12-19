"use client";

import { memo } from "react";
import { Eye, Timer } from "lucide-react";
import type { CircadianFocusLevel } from "@/hooks/use-circadian-timer";
import { SCREEN_TIME_LIMIT_MINUTES, formatSecondsToScreenTime } from "@/hooks/use-circadian-timer";

interface CircadianProps {
  screenTimeFormatted?: string;
  focusLevel?: CircadianFocusLevel;
  focusBadgeLabel?: string;
  lastBreakFormatted?: string | null;
  sessionSeconds?: number;
  onTakeBreak?: () => void;
}

export const CircadianRhythmCard = memo(function CircadianRhythmCard({
  screenTimeFormatted = "0j 00m",
  focusLevel = "normal",
  focusBadgeLabel = "Fokus Sehat",
  lastBreakFormatted = null,
  sessionSeconds = 0,
  onTakeBreak,
}: CircadianProps) {
  const badgeStyle =
    focusLevel === "limit"
      ? "bg-[#ffdbd0] text-[#793019] border border-[#ffb59f]"
      : focusLevel === "warning"
      ? "bg-[#fef3c7] text-[#92400e] border border-[#fde68a]"
      : "bg-[#ECFDF5] text-[#047857]";

  const FOCUS_BLOCK_MINUTES = 50;
  const remainingMinutes = Math.max(0, FOCUS_BLOCK_MINUTES - Math.ceil(sessionSeconds / 60));
  const breakCountdownLabel = remainingMinutes === 0 ? "Waktunya Jeda" : `${remainingMinutes} menit lagi`;
  const screenTimeLimitLabel = formatSecondsToScreenTime(SCREEN_TIME_LIMIT_MINUTES * 60);

  return (
    <div
      className={`rounded-xl bg-white dark:bg-[#101c1e] text-[#1c1c17] dark:text-[#e5ede9] p-8 gap-5 flex flex-col shadow-xs border transition-colors ${
        focusLevel === "warning" || focusLevel === "limit"
          ? "border-[#fde68a] dark:border-amber-600/40"
          : "border-[#D9E0E7] dark:border-white/10"
      }`}
    >
      <div className="flex flex-1 flex-col gap-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-[#526277] dark:text-[#8ea5a0] font-semibold rounded bg-[#F1F5F9] dark:bg-[#152327] px-2.5 py-1">
            Ritme Sirkadian
          </span>
          <Eye className="h-4 w-4 text-[#64748B] dark:text-[#8ea5a0]" />
        </div>

        {/* Screen Time Metric (sesuai FigCraft: label 12px, angka 24/700, badge pill) */}
        <div className="flex items-end justify-between gap-2">
          <div className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold text-[#64748B] dark:text-[#8ea5a0]">
              Paparan Layar Sadar Hari Ini
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[24px] font-bold leading-none tracking-[-0.9px] tabular-nums text-[#1C1C17] dark:text-[#e5ede9]">
                {screenTimeFormatted}
              </span>
              <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[12px] font-bold ${badgeStyle}`}>
                {focusBadgeLabel}
              </span>
            </div>
          </div>
          <span className="shrink-0 pb-1 text-[12px] font-normal text-[#526277] dark:text-[#8ea5a0]">
            Batas: {screenTimeLimitLabel}
          </span>
        </div>

        {/* Inset Break Box */}
        <div
          className={`flex flex-col gap-1 rounded-2xl border border-[#FDE68A]/70 bg-[#FFFBEB]/70 px-4 pt-5 pb-4 transition-colors ${
            focusLevel === "warning" || focusLevel === "limit"
              ? "dark:bg-[#3d2c12] dark:border-amber-600/40"
              : "dark:bg-[#152327] dark:border-white/10"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#78350F] dark:text-[#fbbf24]">
              {focusLevel === "limit"
                ? "Batas Harian Tercapai"
                : focusLevel === "warning"
                  ? "Jeda Restorasi Siang"
                  : "Istirahat Berkala • 20-20-20"}
            </span>
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#F59E0B]" />
          </div>
          <p className="py-0.5 text-[16px] font-extrabold leading-[24px] text-[#451A03] dark:text-[#fbbf24]">
            {breakCountdownLabel}
          </p>
          <p className="text-[12px] font-normal leading-snug text-[#78350F]/80 dark:text-[#fbbf24]/80">
            {focusLevel === "limit"
              ? "Otot siliaris mata butuh istirahat penuh."
              : "Terapkan aturan 20-20-20: alihkan pandangan ke objek hijau berjarak 6 meter selama 20 detik untuk mengendurkan lensa mata."}
          </p>
        </div>

        {/* Footer: metode fokus + aksi ambil jeda (sesuai desain FigCraft) */}
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-[#F1F5F9] dark:border-white/10 pt-3">
          <span className="truncate text-[12px] font-medium text-[#64748B] dark:text-[#8ea5a0]">
            {lastBreakFormatted
              ? `Jeda terakhir: ${lastBreakFormatted}`
              : "Metode Pomodoro Kognitif (50/10)"}
          </span>
          <button
            type="button"
            onClick={onTakeBreak}
            className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1 rounded-lg px-3 text-[12px] font-bold text-[#16282D] transition-colors hover:bg-[#F1F5F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16282D]/40 dark:text-[#95d5b2] dark:hover:bg-white/5 dark:focus-visible:ring-white/40"
          >
            <Timer className="h-3 w-3" />
            <span>Ambil Jeda Sekarang</span>
          </button>
        </div>
      </div>
    </div>
  );
});

