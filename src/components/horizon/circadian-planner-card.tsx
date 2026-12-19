"use client";

import { memo, useState } from "react";
import { Calendar } from "lucide-react";

const FOCUS_WINDOWS = ["06:30–08:00", "09:00–11:00", "15:00–16:30"] as const;
const DEFAULT_WINDOW = "09:00–11:00";

interface CircadianPlannerCardProps {
  onPrimaryAction?: () => void;
  onPrefetch?: () => void;
}

export const CircadianPlannerCard = memo(function CircadianPlannerCard({
  onPrimaryAction,
  onPrefetch,
}: CircadianPlannerCardProps) {
  const [activeWindow, setActiveWindow] = useState<string>(DEFAULT_WINDOW);

  return (
    <article className="flex flex-1 flex-col gap-4 rounded-2xl border border-[#f0eee6] bg-[#FCFAF5] p-6 text-[#14211A] shadow-xs transition-colors dark:border-white/10 dark:bg-[#101c1e] dark:text-[#e5ede9]">
      <span className="self-start rounded-md bg-[#ECF8F0] px-2.5 py-1 text-[10px] font-normal text-[#065F46] dark:bg-[#1d4735] dark:text-[#95d5b2]">
        PERENCANA SIRKADIAN
      </span>

      <h2 className="text-[24px] leading-[1.2] font-bold tracking-[-0.01em] text-[#16282D] dark:text-[#e5ede9]">
        Cermin Kesadaran Diri &amp;
        <br />
        Penjaga Sirkadian
      </h2>

      <p className="text-[14px] leading-normal text-[#475569] dark:text-[#8ea5a0]">
        Mari petakan rutinitas harianmu agar AI Hermes menemukan waktu belajar
        paling efektif tanpa mengganggu jam istirahat biologismu.
      </p>

      <div className="flex items-center justify-between">
        <span className="text-[12px] font-semibold tracking-[0.04em] text-[#64748B] dark:text-[#8ea5a0]">
          Jendela Fokus Hari Ini
        </span>
        <span className="text-[12px] text-[#64748B] dark:text-[#8ea5a0]">24 jam</span>
      </div>

      <div
        role="group"
        aria-label="Pilih jendela fokus"
        className="flex flex-wrap gap-2"
      >
        {FOCUS_WINDOWS.map((window) => {
          const isActive = activeWindow === window;
          return (
            <button
              key={window}
              type="button"
              aria-pressed={isActive}
              onClick={() => setActiveWindow(window)}
              className={`cursor-pointer rounded-[9px] px-3.5 py-2.5 text-[13px] transition-colors ${
                isActive
                  ? "bg-[#DCEBE0] font-semibold text-[#1F5133] dark:bg-[#2d6a4f]/50 dark:text-[#95d5b2]"
                  : "bg-[#F1EFE7] font-medium text-[#4A4A45] hover:bg-[#e8e4d8] dark:bg-[#152327] dark:text-[#cbd5d1] dark:hover:bg-[#1a2d32]"
              }`}
            >
              {window}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onPrimaryAction}
        onMouseEnter={onPrefetch}
        onFocus={onPrefetch}
        className="mt-auto flex h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#16282D] px-3 text-[14px] font-medium text-white transition-all hover:opacity-90 active:scale-[0.99] dark:bg-[#95d5b2] dark:text-[#0F2620]"
      >
        <Calendar className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
        <span>Renungkan &amp; Atur Jadwal Belajar</span>
      </button>
    </article>
  );
});
