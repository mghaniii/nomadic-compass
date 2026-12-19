"use client";

import { useState, memo } from "react";
import Image from "next/image";
import { ArrowRight, Sparkles, Check, ChevronDown, ChevronUp, BookOpen } from "lucide-react";
import type { NeuroscienceArchiveItem } from "@/lib/horizon/types";

interface ExplorationProps {
  item?: NeuroscienceArchiveItem;
  onViewArchive?: () => void;
}

export const NeuroscienceExplorationCard = memo(function NeuroscienceExplorationCard({
  item,
  onViewArchive,
}: ExplorationProps) {
  const [showSummary, setShowSummary] = useState(false);
  const [imgError, setImgError] = useState(false);

  const category = item?.categoryTag || "Restorasi Otak";
  const duration = item?.readDuration || "4 mnt";
  const title = item?.title || "Kelelahan Kognitif & Gerakan Fisik";
  const snippet = item?.snippet || "Jalan santai tanpa gawai memicu Default Mode Network.";
  const imageUrl = item?.imageUrl;

  return (
    <div className="flex flex-col rounded-xl bg-white p-8 shadow-xs border border-[#D9E0E7] transition-colors dark:bg-[#101c1e] dark:border-white/10">
      {/* Header: eyebrow chip + judul (sesuai FigCraft node 419) */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="w-fit rounded bg-[#F1F5F9] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[1px] text-[#526277] dark:bg-[#152327] dark:text-[#8ea5a0]">
            Kompilasi Temuan Baru
          </span>
          <h3 className="text-[20px] font-bold leading-7 text-[#1C1C17] dark:text-[#e5ede9]">
            Eksplorasi Neurosains Belajar
          </h3>
        </div>
      </div>

      {/* Highlight Article Card (sesuai FigCraft node 434) */}
      <div className="mt-4 flex gap-4 rounded-2xl border border-[#E2E8F0]/80 bg-[#F8FAFB] p-[20px_16px_16px_16px] transition-colors dark:border-white/10 dark:bg-[#152327]">
        {/* Thumbnail ubin 80x80 */}
        <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-[#E2E8F0]/60 bg-[#16282D]/10 dark:bg-white/5">
          {imageUrl && !imgError ? (
            <Image
              src={imageUrl}
              alt={title}
              fill
              sizes="80px"
              loading="lazy"
              className="object-cover"
              onError={() => setImgError(true)}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <BookOpen className="h-5 w-5 text-[#047857] dark:text-[#95d5b2]" />
            </div>
          )}
        </div>

        {/* Kolom kanan: meta, judul, cuplikan */}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.5px]">
            <span className="text-[#047857] dark:text-[#95d5b2]">{category}</span>
            <span className="text-[#526277] dark:text-[#8ea5a0]">•</span>
            <span className="text-[#526277] dark:text-[#8ea5a0]">{duration} baca</span>
          </div>
          <h4 className="line-clamp-2 text-[14px] font-bold leading-[19.25px] text-[#16282D] dark:text-[#e5ede9]">
            {title}
          </h4>
          <p className="line-clamp-2 text-[12px] font-normal leading-[19.5px] text-[#64748B] dark:text-[#8ea5a0]">
            {snippet}
          </p>
        </div>
      </div>

      {/* Ringkas Intisari Jurnal (3 Pilar - fitur kustom) */}
      <div className="mt-4">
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

      {/* Footer Action Bar (sesuai FigCraft node 454) */}
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-[#F1F5F9] pt-4 dark:border-white/10">
        <span className="text-[12px] font-normal text-[#526277] dark:text-[#8ea5a0]">
          Kurasi jurnal mingguan
        </span>
        <button
          type="button"
          onClick={onViewArchive}
          className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-[12px] font-bold text-[#16282D] transition-colors hover:bg-[#F1F5F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16282D]/40 dark:text-[#95d5b2] dark:hover:bg-white/5 dark:focus-visible:ring-white/40"
        >
          <span>Jelajahi Seluruh Arsip</span>
          <ArrowRight className="h-2.5 w-2.5" />
        </button>
      </div>
    </div>
  );
});
