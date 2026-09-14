"use client";

import { Eye, SunMedium } from "lucide-react";

interface CircadianProps {
  screenTimeFormatted?: string;
  onTakeBreak?: () => void;
}

export function CircadianRhythmCard({
  screenTimeFormatted = "2j 15m",
  onTakeBreak,
}: CircadianProps) {
  return (
    <div className="rounded-xl bg-white p-4 flex flex-col justify-between shadow-xs border border-[#f0eee6]">
      <div className="flex flex-col gap-2">
        {/* Header */}
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-[#73787a] font-semibold">
            Ritme Sirkadian
          </span>
          <Eye className="h-4 w-4 text-[#496457]" />
        </div>

        {/* Screen Time Metric */}
        <div className="flex items-center justify-between">
          <div className="flex flex-col">
            <span className="text-[10px] text-[#424849]">
              Paparan Layar Sadar
            </span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-[18px] text-[#1c1c17] font-bold font-mono">
                {screenTimeFormatted}
              </span>
              <span className="text-[10px] text-[#496457] font-semibold bg-[#cbead9]/60 px-1.5 py-0.5 rounded">
                Fokus Sehat
              </span>
            </div>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-[#73787a]">Batas: 4j 00m</span>
            <div className="text-[11px] text-[#424849] font-medium">
              Pomodoro 50/10
            </div>
          </div>
        </div>

        {/* Inset Break Box */}
        <div className="p-2.5 rounded-lg bg-[#f6f3ec] flex items-center justify-between border border-[#f0eee6]">
          <div className="flex flex-col">
            <span className="text-[10px] font-semibold text-[#69250f] uppercase tracking-wide">
              Istirahat Siang • 12m lagi
            </span>
            <p className="text-[11px] text-[#424849] leading-tight">
              Aturan 20-20-20: tatap 6 meter selama 20 detik.
            </p>
          </div>
          <button
            type="button"
            onClick={onTakeBreak}
            className="px-2.5 py-1 rounded bg-[#496457]/15 hover:bg-[#496457]/25 text-[#496457] text-[11px] font-semibold shrink-0 transition-colors"
          >
            Jeda
          </button>
        </div>
      </div>
    </div>
  );
}
