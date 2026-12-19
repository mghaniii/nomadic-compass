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

  const category = item?.categoryTag || "Restorasi otak";
  const duration = item?.readDuration || "4 mnt";
  const title = item?.title || "Kelelahan Kognitif & Gerakan Fisik";
  const snippet = item?.snippet || "Jalan santai tanpa gawai memicu Default Mode Network.";
  const imageUrl = item?.imageUrl;

  return (
    <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#e5e2db] bg-white p-6 transition-colors dark:border-white/10 dark:bg-[#101c1e]">
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#73787a] dark:text-[#8ea5a0]">
            Kompilasi Temuan Baru
          </span>
          <h3 className="text-[18px] font-bold tracking-[-0.01em] text-[#16282d] dark:text-[#f2f7f5]">
            Eksplorasi Neurosains Belajar
          </h3>
        </div>

        {/* Highlight Article Row */}
        <div className="flex gap-3.5 rounded-xl bg-[#f1f5f4] p-3.5 dark:bg-[#152327]">
          <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-[#dcebe0] dark:bg-white/5">
            {imageUrl && !imgError ? (
              <Image
                src={imageUrl}
                alt={title}
                fill
                sizes="56px"
                loading="lazy"
                className="object-cover"
                onError={() => setImgError(true)}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <BookOpen className="h-5 w-5 text-[#1d543c] dark:text-[#95d5b2]" />
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#1d543c] dark:text-[#95d5b2]">
              <span>{category}</span>
              <span className="opacity-50">·</span>
              <span className="font-medium text-[#64748b] dark:text-[#8ea5a0]">
                {duration} baca
              </span>
            </div>
            <h4 className="line-clamp-1 text-[13.5px] font-bold text-[#16282d] dark:text-[#f2f7f5]">
              {title}
            </h4>
            <p className="line-clamp-2 text-[11.5px] leading-snug text-[#64748b] dark:text-[#8ea5a0]">
              {snippet}
            </p>
          </div>
        </div>

        {/* Collapsible Summary Button */}
        <div>
          <button
            type="button"
            onClick={() => setShowSummary(!showSummary)}
            className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-[#e6b3a3] bg-[#faece6] px-3 py-2 text-xs font-semibold text-[#793019] transition-colors hover:bg-[#f5e1d8] dark:border-[#ee8b6d]/30 dark:bg-[#3a221c] dark:text-[#fca5a5] dark:hover:bg-[#462922]"
          >
            <span className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Ringkas intisari jurnal</span>
            </span>
            {showSummary ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          {showSummary && (
            <div className="mt-2 space-y-2 rounded-xl border border-[#e5e2db] bg-white p-3 text-[11px] text-[#16282d] animate-in fade-in duration-200 dark:border-white/10 dark:bg-[#142327] dark:text-[#e5ede9]">
              <div>
                <span className="mb-0.5 block font-bold">1. Intisari Utama</span>
                <p className="leading-relaxed text-[#64748b] dark:text-[#8ea5a0]">
                  Aktivitas fisik ringan tanpa layar selama 10–15 menit membantu memulihkan fokus dan menurunkan kelelahan korteks prefrontal.
                </p>
              </div>
              <div>
                <span className="mb-0.5 block font-bold">2. Mekanisme Kognitif</span>
                <p className="leading-relaxed text-[#64748b] dark:text-[#8ea5a0]">
                  Default Mode Network (DMN) aktif saat pikiran beristirahat sejenak, mendukung konsolidasi memori.
                </p>
              </div>
              <div className="rounded-lg border border-[#afcdbd] bg-[#dcebe0]/50 p-2 dark:border-[#52b788]/30 dark:bg-[#2d6a4f]/25">
                <span className="mb-0.5 flex items-center gap-1 font-bold text-[#1d543c] dark:text-[#95d5b2]">
                  <Check className="h-3 w-3" />
                  <span>3. Aksi Nyata Hari Ini</span>
                </span>
                <p className="font-medium leading-relaxed text-[#1d543c] dark:text-[#95d5b2]">
                  Lakukan jeda jalan kaki 10 menit tanpa ponsel pada jeda sesi belajar berikutnya.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-xs text-[#64748b] dark:text-[#8ea5a0]">
          Kurasi jurnal mingguan
        </span>
        <button
          type="button"
          onClick={onViewArchive}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#16282d] transition-colors hover:text-[#2d6a4f] dark:text-[#d8e3e0] dark:hover:text-[#95d5b2]"
        >
          <span>Jelajahi arsip</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
});
