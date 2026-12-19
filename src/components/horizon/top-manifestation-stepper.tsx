"use client";

import { memo } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight, Disc, Route } from "lucide-react";
import type { ManifestationCycle, ManifestationStage } from "@/lib/horizon/types";

interface StepperProps {
  cycleNumber?: number;
  manifestation?: ManifestationCycle;
}

type StageSlot = {
  pillLabel: string;
  title: string;
  description: string;
  statusLabel: string;
  isCompleted?: boolean;
  isActive?: boolean;
};

const DEFAULT_STAGES: StageSlot[] = [
  {
    pillLabel: "01 PAHAM",
    title: "Pahami Prinsip Dasar",
    description: "Sintesis literatur dan teori hierarki arsitektur navigasi.",
    statusLabel: "Mulai belajar",
  },
  {
    pillLabel: "02 REFLEKSI",
    title: "Kuis & Jurnal Belajar",
    description: "Jurnal Sokratis mandiri dan identifikasi friksi kognitif interaksi layar.",
    statusLabel: "Menunggu",
  },
  {
    pillLabel: "03 AKSI FISIK",
    title: "Bukti Karya Lapangan",
    description: "Uji coba interaksi di sandbox dan prototipe kode terapan.",
    statusLabel: "Menunggu",
  },
  {
    pillLabel: "04 KARYA",
    title: "Arsip Karya Otentik",
    description: "Terbitkan dokumen desain sistem siap pakai untuk publik.",
    statusLabel: "0/1 karya",
  },
];

function resolveStage(stages: ManifestationStage[] | undefined, index: number): StageSlot {
  const fallback = DEFAULT_STAGES[index];
  const stage = stages?.[index];
  if (!stage) return fallback;
  return {
    ...fallback,
    title: stage.subtext || fallback.title,
    statusLabel: stage.statusLabel || fallback.statusLabel,
    isCompleted: stage.isCompleted,
    isActive: stage.isActive,
  };
}

export const TopManifestationStepper = memo(function TopManifestationStepper({
  cycleNumber = 1,
  manifestation,
}: StepperProps) {
  const activeCycle = manifestation?.cycleNumber ?? cycleNumber;
  const formattedCycle = String(activeCycle).padStart(2, "0");

  const stage1 = resolveStage(manifestation?.stages, 0);
  const stage2 = resolveStage(manifestation?.stages, 1);
  const stage3 = resolveStage(manifestation?.stages, 2);
  const stage4 = resolveStage(manifestation?.stages, 3);

  const renderCard = (
    stage: StageSlot,
    index: number,
    href?: string,
    icon?: ReactNode,
    linkTitle?: string
  ) => {
    const isHighlighted = stage.isActive || (index === 0 && !stage2.isActive && !stage3.isActive && !stage4.isActive);

    const cardClass = isHighlighted
      ? "group flex min-h-[188px] flex-col justify-between rounded-2xl border border-[#2d6a4f] bg-[#f4faf6] p-5 text-left transition-all hover:shadow-sm dark:border-[#52b788]/50 dark:bg-[#142925]"
      : "group flex min-h-[188px] flex-col justify-between rounded-2xl border border-[#e5e2db] bg-white p-5 text-left transition-all hover:border-[#c8c4bb] dark:border-white/10 dark:bg-[#101c1e] dark:hover:border-white/20";

    const pillClass = isHighlighted
      ? "bg-[#dcebe0] text-[#1d543c] dark:bg-[#1e3d35] dark:text-[#95d5b2]"
      : "bg-[#f0eee6] text-[#57534e] dark:bg-[#1a292d] dark:text-[#9bb0ac]";

    const inner = (
      <>
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-[0.04em] uppercase ${pillClass}`}
            >
              {stage.pillLabel}
            </span>
            {icon && <span className="text-[#2d6a4f] dark:text-[#95d5b2]">{icon}</span>}
          </div>

          <h3 className="text-[15px] font-bold leading-snug text-[#16282d] dark:text-[#f2f7f5]">
            {stage.title}
          </h3>
          <p className="text-xs leading-relaxed text-[#64748b] dark:text-[#8ea5a0]">
            {stage.description}
          </p>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 pt-1">
          {isHighlighted ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#1d543c] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors group-hover:bg-[#163f2d] dark:bg-[#2d6a4f] dark:hover:bg-[#3a8060]">
              <span>Mulai belajar</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          ) : (
            <>
              <span className="truncate text-xs font-medium text-[#64748b] dark:text-[#8ea5a0]">
                {stage.statusLabel}
              </span>
              {href && (
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#16282d] dark:text-[#d8e3e0]">
                  <span>Buka</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              )}
            </>
          )}
        </div>
      </>
    );

    if (href) {
      return (
        <Link href={href} title={linkTitle || stage.title} className={cardClass}>
          {inner}
        </Link>
      );
    }

    return <div className={cardClass}>{inner}</div>;
  };

  return (
    <section className="flex flex-col gap-4">
      {/* Section Header */}
      <div className="flex items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#73787a] dark:text-[#8ea5a0]">
            Fokus Hari Ini
          </span>
          <h2 className="text-[20px] sm:text-[22px] font-bold tracking-[-0.015em] text-[#16282d] dark:text-[#f2f7f5]">
            Alur Manifestasi Belajar
          </h2>
          <p className="text-xs sm:text-[13px] text-[#64748b] dark:text-[#8ea5a0]">
            Dari sintesis pemahaman ke artefak nyata.
          </p>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#e5e2db] bg-white px-3 py-1 text-[11px] font-semibold text-[#424849] dark:border-white/10 dark:bg-[#101c1e] dark:text-[#b5c7c4]">
          <Route className="h-3 w-3 text-[#2d6a4f] dark:text-[#95d5b2]" />
          <span>Siklus aktif #{formattedCycle}</span>
        </span>
      </div>

      {/* 4-Step Cards Grid */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {renderCard(
          stage1,
          0,
          "/inbox",
          <Disc className="h-4 w-4" />,
          "Buka Ruang Dialog Sokratis (/inbox)"
        )}
        {renderCard(
          stage2,
          1,
          undefined,
          undefined,
          "Tahap refleksi batin"
        )}
        {renderCard(
          stage3,
          2,
          "/pipelines",
          undefined,
          "Buka Papan Aksi Nyata (/pipelines)"
        )}
        {renderCard(
          stage4,
          3,
          "/learning-paths",
          undefined,
          "Buka Peta Langkah Belajar (/learning-paths)"
        )}
      </div>
    </section>
  );
});
