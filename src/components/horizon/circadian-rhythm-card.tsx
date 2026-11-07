"use client";

import { memo } from "react";
import { Eye, ShieldCheck, Moon, Sparkles } from "lucide-react";
import type { CircadianFocusLevel } from "@/hooks/use-circadian-timer";

interface CircadianProps {
  screenTimeFormatted?: string;
  focusLevel?: CircadianFocusLevel;
  focusBadgeLabel?: string;
  lastBreakFormatted?: string | null;
  hermesStatus?: "active" | "quiet_hours" | "fatigued_hold";
  hermesStatusLabel?: string;
  onTakeBreak?: () => void;
}

export const CircadianRhythmCard = memo(function CircadianRhythmCard({
  screenTimeFormatted = "0j 00m",
  focusLevel = "normal",
  focusBadgeLabel = "Fokus Sehat",
  lastBreakFormatted = null,
  hermesStatus = "active",
  hermesStatusLabel = "Hermes: Siaga Belajar",
  onTakeBreak,
}: CircadianProps) {
  const badgeStyle =
    focusLevel === "limit"
      ? "bg-[#ffdbd0] text-[#793019] border border-[#ffb59f]"
      : focusLevel === "warning"
      ? "bg-[#fef3c7] text-[#92400e] border border-[#fde68a]"
      : "bg-[#cbead9]/60 text-[#496457]";

  const hermesBadgeStyle =
    hermesStatus === "quiet_hours"
      ? "bg-[#ede9fe] text-[#5b21b6] border-[#ddd6fe]"
      : hermesStatus === "fatigued_hold"
      ? "bg-[#fef3c7] text-[#92400e] border-[#fde68a]"
      : "bg-[#cbead9]/40 text-[#496457] border-[#afcdbd]/50";

  return (
    <div
      className={`rounded-xl bg-white dark:bg-[#101c1e] text-[#1c1c17] dark:text-[#e5ede9] p-4 flex flex-col justify-between shadow-xs border transition-colors ${
        focusLevel === "warning" || focusLevel === "limit"
          ? "border-[#fde68a] dark:border-amber-600/40"
          : "border-[#f0eee6] dark:border-white/10"
      }`}
    >
      <div className="flex flex-col gap-2">
        {/* Header */}
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-[#73787a] dark:text-[#8ea5a0] font-semibold">
            Ritme Sirkadian
          </span>
          <Eye className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
        </div>

        {/* Screen Time Metric */}
        <div className="flex items-center justify-between">
          <div className="flex flex-col">
            <span className="text-[10px] text-[#424849] dark:text-[#8ea5a0]">
              Paparan Layar Sadar
            </span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-[18px] text-[#1c1c17] dark:text-[#e5ede9] font-bold font-mono">
                {screenTimeFormatted}
              </span>
              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${badgeStyle}`}>
                {focusBadgeLabel}
              </span>
            </div>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-[#73787a] dark:text-[#8ea5a0]">Batas: 4j 00m</span>
            <div className="text-[11px] text-[#424849] dark:text-[#8ea5a0] font-medium">
              {lastBreakFormatted ? `Jeda: ${lastBreakFormatted}` : "Pomodoro 50/10"}
            </div>
          </div>
        </div>

        {/* Inset Break Box */}
        <div
          className={`p-2.5 rounded-lg flex items-center justify-between border transition-colors ${
            focusLevel === "warning" || focusLevel === "limit"
              ? "bg-[#fffbeb] dark:bg-[#3d2c12] border-[#fde68a] dark:border-amber-600/40"
              : "bg-[#f6f3ec] dark:bg-[#152327] border-[#f0eee6] dark:border-white/10"
          }`}
        >
          <div className="flex flex-col min-w-0 pr-2">
            <span className="text-[10px] font-semibold text-[#69250f] dark:text-[#f87171] uppercase tracking-wide">
              {focusLevel === "limit"
                ? "Batas Harian Tercapai"
                : focusLevel === "warning"
                ? "Disarankan Jeda Sekarang"
                : "Istirahat Berkala • 20-20-20"}
            </span>
            <p className="text-[11px] text-[#424849] dark:text-[#8ea5a0] leading-tight truncate">
              {focusLevel === "limit"
                ? "Otot siliaris mata butuh istirahat penuh."
                : "Tatap 6 meter selama 20 detik."}
            </p>
          </div>
          <button
            type="button"
            onClick={onTakeBreak}
            className="px-2.5 py-1 rounded bg-[#496457] hover:bg-[#3d5449] text-white text-[11px] font-semibold shrink-0 transition-colors cursor-pointer shadow-xs"
          >
            Jeda
          </button>
        </div>

        {/* Hermes Ethical AI Scheduler Status Strip */}
        <div className={`mt-0.5 px-2.5 py-1.5 rounded-lg border text-[10.5px] font-medium flex items-center justify-between gap-1.5 ${hermesBadgeStyle}`}>
          <div className="flex items-center gap-1.5 min-w-0">
            {hermesStatus === "quiet_hours" ? (
              <Moon className="w-3.5 h-3.5 text-[#5b21b6] shrink-0" />
            ) : hermesStatus === "fatigued_hold" ? (
              <Sparkles className="w-3.5 h-3.5 text-[#92400e] shrink-0" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5 text-[#496457] dark:text-[#95d5b2] shrink-0" />
            )}
            <span className="truncate">{hermesStatusLabel}</span>
          </div>
          <span className="text-[9.5px] opacity-75 font-mono shrink-0">
            {hermesStatus === "quiet_hours" ? "22:00-07:00" : "Etika AI"}
          </span>
        </div>
      </div>
    </div>
  );
});

