"use client";

import { MessageSquare, Printer, Compass, Sparkles } from "lucide-react";

interface LearningPathProps {
  onAskSocraticWA?: () => void;
  onPrint?: () => void;
}

export function MainLearningPathCard({ onAskSocraticWA, onPrint }: LearningPathProps) {
  return (
    <div className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-[0_1px_4px_rgba(0,0,0,0.03)] sm:p-6 flex flex-col justify-between">
      <div>
        {/* Header */}
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold tracking-wider text-[#73787a] uppercase">
            Jalur Belajar Utama
          </span>
          <span className="rounded-full bg-[#f0eee6] px-2.5 py-0.5 text-[10px] font-semibold text-[#424849]">
            Tingkat Menengah
          </span>
        </div>

        {/* Title & Description */}
        <h3 className="mt-3 text-lg font-bold text-[#16282d] tracking-tight">
          Neuroplastisitas & Kebiasaan Mikroskopis
        </h3>
        <p className="mt-1 text-xs text-[#73787a] leading-relaxed">
          Eksplorasi pembentukan sirkuit myelin via repetisi frekuensi rendah.
        </p>

        {/* Progress Box */}
        <div className="mt-4 rounded-xl border border-stone-200/70 bg-[#f6f3ec] p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#16282d]">Progres Konsolidasi Sirkuit</span>
            <span className="font-bold font-mono text-[#16282d]">68%</span>
          </div>

          <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#e5e2db]">
            <div
              className="h-full rounded-full bg-[#16282d] transition-all duration-500"
              style={{ width: "68%" }}
            />
          </div>

          <div className="mt-2.5 flex items-center justify-between text-[11px] text-[#73787a]">
            <span>Modul 4 dari 6</span>
            <span className="font-mono">Target: 22 Nov 2024</span>
          </div>
        </div>
      </div>

      {/* Buttons */}
      <div className="mt-5 grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onAskSocraticWA}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#16282d] hover:bg-[#203a42] active:bg-black px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors duration-150"
        >
          <MessageSquare className="h-4 w-4 text-[#cbead9]" />
          <span>Tanya Socratic WA</span>
        </button>

        <button
          type="button"
          onClick={onPrint}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-200 hover:bg-stone-50 active:bg-stone-100 px-4 py-2.5 text-xs font-semibold text-[#16282d] transition-colors duration-150 shadow-xs"
        >
          <Printer className="h-4 w-4 text-stone-500" />
          <span>Cetak</span>
        </button>
      </div>
    </div>
  );
}
