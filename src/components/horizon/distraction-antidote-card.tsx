"use client";

import { memo } from "react";
import { BrainCircuit, Flower2, ArrowRight } from "lucide-react";

interface AntidoteCardProps {
  title?: string;
  quote?: string;
  principleTitle?: string;
  principleContent?: string;
  reflectionsCount?: number;
  onReflect?: () => void;
  onPrefetch?: () => void;
}

export const DistractionAntidoteCard = memo(function DistractionAntidoteCard({
  title = "De-masking Perbandingan Sosial",
  quote = "“Perjalananmu adalah garis linear yang unik, bukan algoritma validasi orang lain.”",
  principleTitle = "Prinsip Detoks Ego",
  principleContent = "Ukur pertumbuhan dari kedalaman pemahaman kemarin, bukan kecepatan orang lain.",
  reflectionsCount = 0,
  onReflect,
  onPrefetch,
}: AntidoteCardProps) {
  return (
    <div className="rounded-xl bg-white dark:bg-[#101c1e] text-[#1c1c17] dark:text-[#e5ede9] p-4 flex flex-col justify-between shadow-xs border border-[#f0eee6] dark:border-white/10 flex-1 transition-colors">
      <div className="flex flex-col gap-2">
        {/* Header */}
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-[#69250f] dark:text-[#f87171] uppercase tracking-wider font-semibold">
            Penawar Distraksi
          </span>
          <BrainCircuit className="h-4 w-4 text-[#69250f] dark:text-[#f87171]" />
        </div>

        {/* Title & Philosophy */}
        <div>
          <h2 className="text-[15px] text-[#1c1c17] dark:text-[#e5ede9] font-semibold tracking-tight">
            {title}
          </h2>
          <p className="text-[12px] text-[#424849] dark:text-[#8ea5a0] leading-relaxed mt-0.5">
            &ldquo;{quote.replace(/^[“"]|[”"]$/g, "")}&rdquo;
          </p>
        </div>

        {/* Inset Box: Prinsip Detoks Ego */}
        <div className="p-2.5 rounded-lg bg-[#f6f3ec] dark:bg-[#152327] flex flex-col gap-0.5 border border-[#f0eee6] dark:border-white/10">
          <div className="flex items-center gap-1 text-[#1c1c17] dark:text-[#e5ede9] text-[11px] font-semibold">
            <Flower2 className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
            <span>{principleTitle}</span>
          </div>
          <p className="text-[11px] text-[#424849] dark:text-[#8ea5a0] leading-snug">
            {principleContent}
          </p>
        </div>
      </div>

      {/* Footer */}
      <div className="pt-2 mt-2 flex items-center justify-between border-t border-[#f0eee6] dark:border-white/10">
        <span className="text-[11px] text-[#73787a] dark:text-[#8ea5a0]">
          {reflectionsCount > 0 ? `Refleksi tersimpan #${reflectionsCount}` : "Belum ada refleksi tersimpan"}
        </span>
        <button
          type="button"
          onClick={onReflect}
          onMouseEnter={onPrefetch}
          onFocus={onPrefetch}
          className="text-[#496457] dark:text-[#95d5b2] hover:text-[#16282d] dark:hover:text-white text-[12px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
        >
          <span>Renungkan</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
});

