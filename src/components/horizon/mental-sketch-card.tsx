"use client";

import { ExternalLink, Layers, Check } from "lucide-react";

interface MentalSketchProps {
  onOpenCanvas?: () => void;
}

export function MentalSketchCard({ onOpenCanvas }: MentalSketchProps) {
  return (
    <div className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-[0_1px_4px_rgba(0,0,0,0.03)] sm:p-6 flex flex-col justify-between">
      <div>
        {/* Header */}
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold tracking-wider text-[#73787a] uppercase">
            Sketsa Mental
          </span>
          <button
            type="button"
            onClick={onOpenCanvas}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#16282d] hover:text-[#2d6a4f] transition-colors"
          >
            <span>Kanvas Penuh</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Title & Subtitle */}
        <h3 className="mt-3 text-lg font-bold text-[#16282d] tracking-tight">
          Peta Kognitif: Daur Ulang Dopamin
        </h3>
        <p className="mt-1 text-xs text-[#73787a] leading-relaxed">
          Sintesis visual konsep reset stimulasi & friksi belajar.
        </p>

        {/* Canvas Visual Preview Box (Dot Matrix Mesh) */}
        <div className="relative mt-4 h-44 w-full overflow-hidden rounded-xl border border-stone-200/80 bg-[#f6f3ec] p-4">
          {/* Subtle Grid Dot Pattern Background */}
          <div
            className="absolute inset-0 opacity-40"
            style={{
              backgroundImage: "radial-gradient(#94A3B8 1px, transparent 1px)",
              backgroundSize: "14px 14px",
            }}
          />

          {/* Node 1: Baseline Reseptor (Soft Mint Post-It) */}
          <div className="absolute left-4 top-4 z-10 w-32 rounded-lg border border-[#2d6a4f]/25 bg-[#cbead9]/90 p-2.5 shadow-xs">
            <span className="block text-[11px] font-bold text-[#16282d] leading-tight">
              Baseline Reseptor
            </span>
            <span className="mt-1 block text-[10px] text-[#2d6a4f] font-medium">
              Tonic vs Phasic
            </span>
          </div>

          {/* Node 2: Friksi Belajar (Soft Peach Post-It) */}
          <div className="absolute left-36 top-5 z-10 w-32 rounded-lg border border-[#ffb59f] bg-[#ffdbd0]/90 p-2.5 shadow-xs">
            <span className="block text-[11px] font-bold text-[#793019] leading-tight">
              Friksi Belajar
            </span>
            <span className="mt-1 block text-[10px] text-[#793019]/80 font-medium">
              Membangun fokus
            </span>
          </div>

          {/* SVG Connector Dotted Lines */}
          <svg className="absolute inset-0 h-full w-full pointer-events-none" xmlns="http://www.w3.org/2000/svg">
            <path
              d="M 120 40 Q 150 90 230 110"
              fill="none"
              stroke="#64748B"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
            <circle cx="230" cy="110" r="3.5" fill="#16282d" />
          </svg>

          {/* Badge: 14 nodus aktif */}
          <div className="absolute bottom-3 right-3 z-10 rounded-full border border-stone-200/80 bg-white/95 px-2.5 py-1 text-[10px] font-mono font-semibold text-[#16282d] shadow-xs backdrop-blur-xs">
            14 nodus aktif
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3 text-[11px] text-[#73787a]">
        <span>Tersimpan 25m lalu</span>
        <div className="flex items-center gap-1.5 font-medium text-[#2d6a4f]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#2d6a4f] animate-pulse" />
          <span>Auto-sync aktif</span>
        </div>
      </div>
    </div>
  );
}
