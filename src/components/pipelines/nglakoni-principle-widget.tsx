"use client";

import { ShieldCheck } from "lucide-react";

export function NglakoniPrincipleWidget() {
  return (
    <section className="bg-[#16282d] text-white p-5 sm:p-6 rounded-2xl shadow-2xs relative overflow-hidden flex flex-col gap-3 border border-[#2c3e43]">
      <div className="flex items-center justify-between">
        <span className="text-[11px] text-[#cbead9] uppercase tracking-wider font-bold">
          Prinsip Nglakoni #03
        </span>
        <ShieldCheck className="h-4 w-4 text-[#cbead9]" />
      </div>
      <blockquote className="text-sm sm:text-base text-[#fcf9f2] font-medium leading-relaxed italic">
        &ldquo;Pemahaman yang tidak diuji pada materi fisik hanyalah ilusi kognitif. Setiap goresan pena dan baris terminal adalah jejak kedaulatanmu.&rdquo;
      </blockquote>
      <div className="flex items-center justify-between pt-1 text-[11px] text-[#95a9af] border-t border-white/10">
        <span>Manifesto Belajar Mandiri</span>
        <span className="font-semibold text-[#cbead9]">Nomadic Compass Core</span>
      </div>
    </section>
  );
}
