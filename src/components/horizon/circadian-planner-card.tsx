"use client";

import { memo, useId, useState } from "react";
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
  const gradientId = useId().replace(/:/g, "");

  return (
    <article className="flex flex-1 flex-col gap-4 rounded-[20px] border border-[#f0eee6] bg-[#FBFAF6] p-6 pt-7 text-[#14211A] shadow-xs transition-colors dark:border-white/10 dark:bg-[#101c1e] dark:text-[#e5ede9]">
      <span className="self-start rounded-lg bg-[#DCEBE0] px-3.5 py-[7px] text-xs font-semibold tracking-[0.08em] text-[#2E5D41] uppercase dark:bg-[#1d4735] dark:text-[#95d5b2]">
        Perencana Sirkadian
      </span>

      <h2 className="text-[28px] leading-[1.15] font-bold tracking-[-0.01em] max-[420px]:text-[24px]">
        Cermin Kesadaran Diri &amp;
        <br />
        Penjaga Sirkadian
      </h2>

      <p className="text-[15px] leading-normal text-[#5A5F66] dark:text-[#8ea5a0]">
        Mari petakan rutinitas harianmu agar AI Hermes menemukan waktu belajar
        paling efektif tanpa mengganggu jam istirahat biologismu.
      </p>

      <div className="mt-1.5 flex items-center justify-between">
        <span className="text-xs font-semibold tracking-[0.06em] text-[#8A8F87] uppercase dark:text-[#8ea5a0]">
          Jendela Fokus Hari Ini
        </span>
        <span className="text-xs text-[#8A8F87] dark:text-[#8ea5a0]">24 jam</span>
      </div>

      <div
        role="group"
        aria-label="Pilih jendela fokus"
        className="-mt-1 flex flex-wrap gap-2"
      >
        {FOCUS_WINDOWS.map((window) => {
          const isActive = activeWindow === window;
          return (
            <button
              key={window}
              type="button"
              aria-pressed={isActive}
              onClick={() => setActiveWindow(window)}
              className={`cursor-pointer rounded-[9px] px-3.5 py-[9px] text-[13px] transition-colors ${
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

      {/* Grafik area: dua puncak, highlight di puncak pertama */}
      <svg
        className="block h-[100px] w-full overflow-visible"
        viewBox="0 0 400 100"
        preserveAspectRatio="none"
        role="img"
        aria-label="Grafik jendela fokus"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2E7D52" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#2E7D52" stopOpacity="0" />
          </linearGradient>
        </defs>

        <rect x="150" y="4" width="70" height="92" fill="#2E7D52" fillOpacity="0.10" rx="2" />

        <path
          d="M0,95 C60,95 80,60 140,20 C170,2 190,2 215,25 C245,55 270,80 300,68 C330,55 340,20 360,35 C380,50 390,80 400,95 L400,95 L0,95 Z"
          fill={`url(#${gradientId})`}
        />

        <path
          d="M0,95 C60,95 80,60 140,20 C170,2 190,2 215,25 C245,55 270,80 300,68 C330,55 340,20 360,35 C380,50 390,80 400,95"
          fill="none"
          stroke="#2E7D52"
          strokeWidth="2.2"
          strokeLinecap="round"
        />

        <circle cx="150" cy="18" r="4" fill="#1F5133" />
      </svg>

      <button
        type="button"
        onClick={onPrimaryAction}
        onMouseEnter={onPrefetch}
        onFocus={onPrefetch}
        className="mt-1.5 flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#0F2620] px-5 py-4 text-[15px] font-medium text-white transition-all hover:opacity-90 active:scale-[0.99] dark:bg-[#95d5b2] dark:text-[#0F2620]"
      >
        <Calendar className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span>Renungkan &amp; Atur Jadwal Belajar</span>
      </button>
    </article>
  );
});
