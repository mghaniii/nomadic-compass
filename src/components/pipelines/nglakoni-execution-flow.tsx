"use client";

import { CheckCircle2, Camera, Lock } from "lucide-react";

interface NglakoniExecutionFlowProps {
  currentStep?: 1 | 2 | 3 | 4;
}

export function NglakoniExecutionFlow({
  currentStep = 3,
}: NglakoniExecutionFlowProps) {
  return (
    <section className="bg-white p-5 rounded-2xl border border-[#ebe8e1] shadow-2xs flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold uppercase tracking-wider text-[#73787a]">
            Metodologi
          </span>
          <span className="text-[#c2c7c9]">•</span>
          <span className="font-bold text-[#16282d] text-sm sm:text-base">
            Alur Manifestasi Nglakoni
          </span>
        </div>
        <span className="text-[11px] font-semibold text-[#496457] bg-[#cbead9]/70 px-2 py-0.5 rounded-md">
          Siklus #04
        </span>
      </div>

      {/* Steps Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        {/* Step 1: Paham (Done) */}
        <div className="bg-[#f6f3ec]/80 border border-[#ebe8e1] p-3 rounded-xl flex flex-col justify-between gap-1 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#496457] tracking-wider uppercase">
              01 Paham
            </span>
            <CheckCircle2 className="h-4 w-4 text-[#496457]" />
          </div>
          <span className="text-xs sm:text-sm font-semibold text-[#16282d] truncate">
            Dialektika
          </span>
          <span className="text-[11px] text-[#73787a] truncate">
            Sokratis WA
          </span>
        </div>

        {/* Step 2: Refleksi (Done) */}
        <div className="bg-[#f6f3ec]/80 border border-[#ebe8e1] p-3 rounded-xl flex flex-col justify-between gap-1 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#496457] tracking-wider uppercase">
              02 Refleksi
            </span>
            <CheckCircle2 className="h-4 w-4 text-[#496457]" />
          </div>
          <span className="text-xs sm:text-sm font-semibold text-[#16282d] truncate">
            Sirkadian
          </span>
          <span className="text-[11px] text-[#73787a] truncate">
            Check-in Tenang
          </span>
        </div>

        {/* Step 3: Aksi Fisik (Active Pulse) */}
        <div
          className={`p-3 rounded-xl flex flex-col justify-between gap-1 relative overflow-hidden transition-all ${
            currentStep >= 3
              ? "bg-gradient-to-b from-[#cbead9]/30 to-white border-2 border-[#496457] shadow-sm"
              : "bg-[#f6f3ec]/80 border border-[#ebe8e1]"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#496457] tracking-wider uppercase flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#496457] animate-pulse" />
              03 Aksi Fisik
            </span>
            <Camera className="h-3.5 w-3.5 text-[#496457]" />
          </div>
          <span className="text-xs sm:text-sm font-bold text-[#16282d] truncate">
            Upload Bukti
          </span>
          <span className="text-[11px] font-semibold text-[#496457] truncate">
            Tahap Aktif
          </span>
        </div>

        {/* Step 4: Karya Nyata (Locked / Unlocked) */}
        <div
          className={`p-3 rounded-xl flex flex-col justify-between gap-1 transition-all ${
            currentStep === 4
              ? "bg-gradient-to-b from-[#cbead9]/30 to-white border-2 border-[#496457] shadow-sm"
              : "bg-[#ebe8e1]/60 border border-[#e5e2db] opacity-75"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#73787a] tracking-wider uppercase">
              04 Karya
            </span>
            {currentStep === 4 ? (
              <CheckCircle2 className="h-4 w-4 text-[#496457]" />
            ) : (
              <Lock className="h-3.5 w-3.5 text-[#73787a]" />
            )}
          </div>
          <span className="text-xs sm:text-sm font-medium text-[#73787a] truncate">
            Pencairan
          </span>
          <span className="text-[11px] text-[#73787a] truncate">
            +350 XP Lencana
          </span>
        </div>
      </div>

      {/* Micro Step Progress Bar */}
      <div className="w-full h-1.5 bg-[#e5e2db] rounded-full overflow-hidden flex">
        <div
          className={`h-full bg-[#496457] transition-all duration-500 ${
            currentStep === 4 ? "w-full" : "w-2/4"
          }`}
        />
        {currentStep === 3 && (
          <div className="h-full bg-[#496457]/40 w-1/4 animate-pulse" />
        )}
      </div>
    </section>
  );
}
