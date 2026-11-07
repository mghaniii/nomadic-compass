"use client";

import { useState, memo } from "react";
import Image from "next/image";
import { ArrowRight, Sparkles, Check, ChevronDown, ChevronUp, BookOpen } from "lucide-react";

interface ExplorationProps {
  onViewArchive?: () => void;
}

export const NeuroscienceExplorationCard = memo(function NeuroscienceExplorationCard({ onViewArchive }: ExplorationProps) {
  const [showSummary, setShowSummary] = useState(false);
  const [imgError, setImgError] = useState(false);

  return (
    <div className="rounded-xl bg-white dark:bg-[#101c1e] text-[#1c1c17] dark:text-[#e5ede9] p-4 flex flex-col justify-between shadow-xs border border-[#f0eee6] dark:border-white/10 transition-colors">
      <div className="flex flex-col gap-2">
        {/* Header */}
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-[#73787a] dark:text-[#8ea5a0] font-semibold">
            Eksplorasi Neurosains
          </span>
          <button
            type="button"
            onClick={onViewArchive}
            className="text-[11px] text-[#496457] dark:text-[#95d5b2] hover:text-[#16282d] dark:hover:text-white font-semibold flex items-center gap-0.5 transition-colors cursor-pointer"
          >
            <span>Arsip</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Featured Journal Item with Garden Photo */}
        <div className="rounded-lg bg-[#f6f3ec] dark:bg-[#152327] p-2 flex gap-2.5 items-center group hover:bg-[#f0eee6] dark:hover:bg-[#1b2f34] transition-all border border-[#f0eee6] dark:border-white/10">
          <div className="w-14 h-14 rounded overflow-hidden shrink-0 bg-[#ebe8e1] dark:bg-[#1f373d] relative flex items-center justify-center">
            {!imgError ? (
              <Image
                src="https://lh3.googleusercontent.com/aida-public/AB6AXuA2Ke-Sb3DFjOoEMAWv3qf8L7_Qbxl2KAWBD673GuzwTKgZ952A00j0FyTJoFnkgtEzPyJCArc5GZqQm3UlxRDtOIa1RSwwq2jtKo2v0ld7TjQy3S21wTSd7gZIzKeLKnH-YgIj-I5GnxakKKxzNMjOf5t9uu_6MWJ2qvCgoARbvinbvTm8AzjAl9Jm5Y6XdOHxzHksdnYI6V9VU2-zhBB6X3ECPg8CFbjZyIfp7XzUv_V1UgqvtU7h2w"
                alt="Zen garden with stones and water"
                width={56}
                height={56}
                sizes="56px"
                loading="lazy"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                onError={() => setImgError(true)}
              />
            ) : (
              <BookOpen className="h-6 w-6 text-[#496457] dark:text-[#95d5b2]" />
            )}
          </div>

          <div className="flex flex-col min-w-0 flex-1">
            <span className="text-[9px] text-[#69250f] dark:text-[#f87171] font-semibold uppercase">
              Restorasi Otak • 4 mnt
            </span>
            <h4 className="text-[12px] text-[#1c1c17] dark:text-[#e5ede9] font-semibold truncate group-hover:text-[#16282d] dark:group-hover:text-white">
              Kelelahan Kognitif &amp; Gerakan Fisik
            </h4>
            <p className="text-[10px] text-[#424849] dark:text-[#8ea5a0] truncate mt-0.5">
              Jalan santai tanpa gawai memicu Default Mode Network.
            </p>
          </div>
        </div>

        {/* Actionable Summary Expander (3 Pilar Intisari Jurnal - User requested) */}
        <div className="mt-1">
          <button
            type="button"
            onClick={() => setShowSummary(!showSummary)}
            className="w-full flex items-center justify-between rounded-lg border border-[#ffb59f]/60 dark:border-[#ee8b6d]/30 bg-[#ffdbd0]/40 dark:bg-[#422218]/40 px-2.5 py-1.5 text-[11px] font-semibold text-[#793019] dark:text-[#fca5a5] hover:bg-[#ffdbd0]/60 dark:hover:bg-[#422218]/60 transition-colors shadow-xs cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Sparkles className="h-3 w-3 text-[#793019] dark:text-[#fca5a5]" />
              <span>Ringkas Intisari Jurnal</span>
            </span>
            {showSummary ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          {showSummary && (
            <div className="mt-2 rounded-lg border border-[#e5e2db] dark:border-white/10 bg-white dark:bg-[#142327] p-3 text-[11px] text-[#1c1c17] dark:text-[#e5ede9] shadow-xs space-y-2 animate-in fade-in duration-200">
              <div>
                <span className="font-bold text-[#1c1c17] dark:text-[#e5ede9] block mb-0.5">
                  1. Intisari Utama (Core Finding)
                </span>
                <p className="text-[#424849] dark:text-[#8ea5a0] leading-relaxed text-[10.5px]">
                  Aktivitas fisik intensitas rendah tanpa layar selama 10–15 menit mengembalikan sensitivitas reseptor dopamin dan menurunkan kelelahan korteks prefrontal.
                </p>
              </div>

              <div>
                <span className="font-bold text-[#1c1c17] dark:text-[#e5ede9] block mb-0.5">
                  2. Mekanisme Kognitif (Evidence)
                </span>
                <p className="text-[#424849] dark:text-[#8ea5a0] leading-relaxed text-[10.5px]">
                  Default Mode Network (DMN) teraktivasi saat pikiran mengembara bebas di alam terbuka, mempercepat konsolidasi memori bawah sadar.
                </p>
              </div>

              <div className="rounded bg-[#cbead9]/40 dark:bg-[#2d6a4f]/25 border border-[#afcdbd] dark:border-[#52b788]/30 p-2">
                <span className="font-bold text-[#496457] dark:text-[#95d5b2] block mb-0.5 flex items-center gap-1">
                  <Check className="h-3 w-3 text-[#496457] dark:text-[#95d5b2]" />
                  <span>3. Aksi Nyata Hari Ini (Nglakoni)</span>
                </span>
                <p className="text-[#496457] dark:text-[#95d5b2] text-[10.5px] leading-relaxed font-medium">
                  Lakukan jeda jalan kaki 10 menit tanpa membuka ponsel di jeda sesi belajar berikutnya.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
