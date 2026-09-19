"use client";

import { memo } from "react";
import Link from "next/link";
import { CheckCircle2, Clock, Gem } from "lucide-react";
import type { ManifestationCycle } from "@/lib/horizon/types";

interface StepperProps {
  cycleNumber?: number;
  manifestation?: ManifestationCycle;
  onReflectClick?: () => void;
}

export const TopManifestationStepper = memo(function TopManifestationStepper({ cycleNumber = 1, manifestation, onReflectClick }: StepperProps) {
  const activeCycle = manifestation?.cycleNumber ?? cycleNumber;
  const title = manifestation?.title ?? "Alur Manifestasi Belajar";
  const subtitle =
    manifestation?.subtitle ?? `Siklus Aktif #${activeCycle} • Dari sintesis pemahaman ke artefak nyata`;
  const stages = manifestation?.stages;

  const stage1 = stages?.[0] ?? {
    stepNumber: "01 PAHAM",
    statusLabel: "Mulai",
    subtext: "Eksplorasi Konsep",
  };
  const stage2 = stages?.[1] ?? {
    stepNumber: "02 REFLEKSI",
    statusLabel: "Menunggu",
    subtext: "Kuis & Jurnal Belajar",
  };
  const stage3 = stages?.[2] ?? {
    stepNumber: "03 AKSI FISIK",
    statusLabel: "Menunggu",
    subtext: "Praktik Nyata",
  };
  const stage4 = stages?.[3] ?? {
    stepNumber: "04 KARYA",
    statusLabel: "0/1",
    subtext: "Publikasi Portofolio",
  };

  return (
    <section className="bg-white dark:bg-[#101c1e] text-[#1c1c17] dark:text-[#e5ede9] rounded-xl p-2.5 sm:p-3 shadow-xs border border-[#f0eee6] dark:border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3 transition-all">
      {/* Left: Cycle Number Squircle & Title */}
      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        <div className="flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#cbead9] dark:bg-[#1d4735] text-[#4f6a5d] dark:text-[#95d5b2] font-bold font-mono text-[12px] sm:text-[13px] shadow-xs shrink-0">
          {activeCycle}
        </div>
        <div className="min-w-0">
          <div className="text-[13px] sm:text-[14px] font-semibold text-[#1c1c17] dark:text-[#e5ede9] leading-tight truncate">
            {title}
          </div>
          <div className="text-[10.5px] sm:text-[11px] text-[#424849] dark:text-[#8ea5a0] truncate">
            {subtitle}
          </div>
        </div>
      </div>

      {/* Right: 4 Stages Grid (Fluid 2 cols on mobile, 4 cols on sm+, compact single row on md+) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 flex-1 w-full md:max-w-[68%] lg:max-w-[72%] xl:max-w-[74%]">
        {/* Stage 01: Paham */}
        <Link
          href="/inbox"
          title="Buka Ruang Dialog Sokratis (/inbox)"
          className="flex items-center gap-1.5 sm:gap-2 p-1.5 sm:p-2 rounded-lg bg-[#cbead9]/40 dark:bg-[#2d6a4f]/25 border border-[#afcdbd] dark:border-[#52b788]/30 min-w-0 transition-all hover:bg-[#cbead9]/55 dark:hover:bg-[#2d6a4f]/40 group cursor-pointer"
        >
          <CheckCircle2 className="text-[#496457] dark:text-[#95d5b2] h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[9.5px] sm:text-[10px] uppercase font-bold text-[#496457] dark:text-[#95d5b2] truncate group-hover:underline">
                {stage1.stepNumber}
              </span>
              <span className="text-[9.5px] sm:text-[10px] font-mono text-[#73787a] dark:text-[#8ea5a0] shrink-0 font-semibold">
                {stage1.statusLabel}
              </span>
            </div>
            <div className="text-[10.5px] sm:text-[11px] text-[#1c1c17] dark:text-[#e5ede9] truncate font-medium">
              {stage1.subtext}
            </div>
          </div>
        </Link>

        {/* Stage 02: Refleksi */}
        <button
          type="button"
          onClick={onReflectClick}
          title="Tulis Jurnal Refleksi Nalar Sokratis"
          className="flex items-center text-left gap-1.5 sm:gap-2 p-1.5 sm:p-2 rounded-lg bg-[#d2e6ec]/50 dark:bg-[#1c353d]/50 border border-[#496457]/30 dark:border-[#52b788]/30 ring-1 ring-[#496457]/20 min-w-0 transition-all hover:bg-[#d2e6ec]/75 dark:hover:bg-[#1c353d]/75 cursor-pointer group"
        >
          <span className="h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full bg-[#496457] dark:bg-[#52b788] animate-pulse shrink-0 ml-0.5" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[9.5px] sm:text-[10px] uppercase font-bold text-[#384a4f] dark:text-[#95d5b2] truncate group-hover:underline">
                {stage2.stepNumber}
              </span>
              <span className="text-[9px] font-semibold text-[#496457] dark:text-[#95d5b2] shrink-0 bg-[#cbead9] dark:bg-[#2d6a4f]/50 px-1 py-0.2 rounded">
                {stage2.statusLabel}
              </span>
            </div>
            <div className="text-[10.5px] sm:text-[11px] text-[#1c1c17] dark:text-[#e5ede9] truncate font-medium">
              {stage2.subtext}
            </div>
          </div>
        </button>

        {/* Stage 03: Aksi Fisik */}
        <Link
          href="/pipelines"
          title="Buka Papan Aksi Nyata (Nglakoni Board)"
          className="flex items-center gap-1.5 sm:gap-2 p-1.5 sm:p-2 rounded-lg bg-[#ffdbd0]/30 dark:bg-[#422218]/40 border border-[#ee8b6d]/40 dark:border-[#ee8b6d]/30 min-w-0 transition-all hover:bg-[#ffdbd0]/50 dark:hover:bg-[#422218]/60 group cursor-pointer"
        >
          <Clock className="text-[#69250f] dark:text-[#f87171] h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[9.5px] sm:text-[10px] uppercase font-bold text-[#69250f] dark:text-[#f87171] truncate group-hover:underline">
                {stage3.stepNumber}
              </span>
              <span className="text-[9.5px] sm:text-[10px] text-[#793019] dark:text-[#fca5a5] shrink-0 font-semibold bg-[#ffdbd0] dark:bg-[#5c2419] px-1 rounded truncate max-w-[80px]">
                {stage3.statusLabel || "Praktik"}
              </span>
            </div>
            <div className="text-[10.5px] sm:text-[11px] text-[#424849] dark:text-[#8ea5a0] truncate font-medium">
              {stage3.subtext}
            </div>
          </div>
        </Link>

        {/* Stage 04: Karya */}
        <Link
          href="/learning-paths"
          title="Buka Peta Langkah Belajar & Portofolio (/learning-paths)"
          className="flex items-center gap-1.5 sm:gap-2 p-1.5 sm:p-2 rounded-lg bg-[#f6f3ec] dark:bg-[#152327] border border-[#f0eee6] dark:border-white/10 opacity-85 hover:opacity-100 min-w-0 transition-all group cursor-pointer"
        >
          <Gem className="text-[#73787a] dark:text-[#8ea5a0] group-hover:text-[#496457] dark:group-hover:text-[#95d5b2] h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 transition-colors" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[9.5px] sm:text-[10px] uppercase font-semibold text-[#73787a] dark:text-[#8ea5a0] group-hover:text-[#16282d] dark:group-hover:text-[#e5ede9] truncate transition-colors">
                {stage4.stepNumber}
              </span>
              <span className="text-[9.5px] sm:text-[10px] text-[#73787a] dark:text-[#8ea5a0] shrink-0 font-medium font-mono">
                {stage4.statusLabel}
              </span>
            </div>
            <div className="text-[10.5px] sm:text-[11px] text-[#424849] dark:text-[#8ea5a0] truncate">
              {stage4.subtext}
            </div>
          </div>
        </Link>
      </div>
    </section>
  );
});
