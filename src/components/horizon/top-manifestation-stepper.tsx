"use client";

import { memo } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { CheckCircle2, Clock, Gem, ChevronRight } from "lucide-react";
import type { ManifestationCycle, ManifestationStage } from "@/lib/horizon/types";

interface StepperProps {
  cycleNumber?: number;
  manifestation?: ManifestationCycle;
}

type StageSlot = {
  stepNumber: string;
  statusLabel: string;
  subtext: string;
  description: string;
  isCompleted?: boolean;
  isActive?: boolean;
};

const DEFAULT_STAGES: StageSlot[] = [
  {
    stepNumber: "01 • PAHAM (NGERTI)",
    statusLabel: "3 Entri Tersimpan",
    subtext: "Eksplorasi Teori",
    description: "Sintesis literatur & konsolidasi teori hierarki arsitektur navigasi.",
  },
  {
    stepNumber: "02 • REFLEKSI (NGROSO)",
    statusLabel: "Menunggu",
    subtext: "Penajaman Rasa Batin",
    description: "Jurnal Socratic mandiri & identifikasi friksi kognitif interaksi layar.",
  },
  {
    stepNumber: "03 • AKSI FISIK (NGLAKONI)",
    statusLabel: "Menunggu",
    subtext: "Eksperimen Fisik",
    description: "Uji coba interaksi di sandbox dan prototipe kode terapan.",
  },
  {
    stepNumber: "04 • KARYA NYATA",
    statusLabel: "0/1",
    subtext: "Artefak Portofolio",
    description: "Penerbitan dokumen desain sistem siap pakai untuk publik.",
  },
];

function resolveStage(stages: ManifestationStage[] | undefined, index: number): StageSlot {
  const fallback = DEFAULT_STAGES[index];
  const stage = stages?.[index];
  if (!stage) return fallback;
  return {
    ...fallback,
    stepNumber: stage.stepNumber ?? fallback.stepNumber,
    statusLabel: stage.statusLabel ?? fallback.statusLabel,
    subtext: stage.subtext ?? fallback.subtext,
    isCompleted: stage.isCompleted,
    isActive: stage.isActive,
  };
}

export const TopManifestationStepper = memo(function TopManifestationStepper({
  cycleNumber = 1,
  manifestation,
}: StepperProps) {
  const activeCycle = manifestation?.cycleNumber ?? cycleNumber;
  const title = manifestation?.title ?? "Alur Manifestasi Belajar Tri-Nga";
  const subtitle =
    manifestation?.subtitle ??
    "Dari pemahaman murni menuju artefak nyata yang bermanfaat bagi sesama.";

  const stage1 = resolveStage(manifestation?.stages, 0);
  const stage2 = resolveStage(manifestation?.stages, 1);
  const stage3 = resolveStage(manifestation?.stages, 2);
  const stage4 = resolveStage(manifestation?.stages, 3);

  const chipClass = (stage: StageSlot) =>
    stage.isActive
      ? "bg-[#16282d] text-white"
      : stage.isCompleted
        ? "bg-[#EAF0EC] text-[#496457]"
        : "bg-[#E7E5E4] text-[#44403C]";

  const titleColor = (stage: StageSlot) =>
    stage.isActive || stage.isCompleted ? "text-[#16282D]" : "text-[#44403C]";

  const metaColor = (stage: StageSlot) =>
    stage.isActive || stage.isCompleted ? "text-[#16282D]" : "text-[#6B625D]";

  const renderCard = (
    stage: StageSlot,
    icon: ReactNode,
    href?: string,
    onClick?: () => void,
    linkTitle = stage.subtext
  ) => {
    const cardBg = stage.isActive || stage.isCompleted ? "bg-white" : "bg-[#F6F3EC]";
    // Kartu aktif: border 2px #16282D + drop shadow (0,1) blur 2 black 5%;
    // lainnya: border 1px #E4DFD5 (sesuai FigCraft)
    const cardBorder = stage.isActive
      ? "border-2 border-[#16282D] shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
      : "border border-[#E4DFD5]";

    const interactive = !!(href || onClick);

    const inner = (
      <>
        {stage.isActive && (
          <span className="absolute -top-2.5 left-24 inline-flex items-center gap-1.5 rounded-full bg-[#16282d] px-3 py-0.5 text-[10px] font-semibold tracking-wide text-white shadow-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
            <span>FOKUS HARI INI</span>
          </span>
        )}
        <div className="flex flex-1 flex-col gap-1">
          {/* Chip row: pill langkah + ikon tahap */}
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex max-w-full items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${chipClass(stage)}`}
            >
              <span className="truncate">{stage.stepNumber}</span>
            </span>
            <span className="shrink-0 text-[#496457] dark:text-[#95d5b2]">{icon}</span>
          </div>

          <h3 className={`mt-1 text-[16px] font-bold leading-tight ${titleColor(stage)}`}>
            {stage.subtext}
          </h3>
          <p className={`text-[12px] font-normal leading-snug ${metaColor(stage)}`}>
            {stage.description}
          </p>
        </div>

        {/* Baris bawah: meta + aksi "Buka" */}
        <div
          className={`flex items-center justify-between gap-2 border-t border-[#f0eee6] pt-3 text-[11px] font-semibold ${metaColor(stage)}`}
        >
          <span className="truncate">{stage.statusLabel}</span>
          {interactive && (
            <span className="flex shrink-0 items-center gap-1.5 text-[#16282D]">
              <span className="text-[12px] font-semibold">Buka</span>
              <ChevronRight className="h-2.5 w-2.5" />
            </span>
          )}
        </div>
      </>
    );

    const cardClass = `group relative flex w-full min-h-[218px] flex-col justify-between rounded-xl p-6 text-left transition-all hover:shadow-md ${cardBg} ${cardBorder}`;

    if (href) {
      return (
        <Link href={href} title={linkTitle} className={cardClass}>
          {inner}
        </Link>
      );
    }
    if (onClick) {
      return (
        <button type="button" onClick={onClick} title={linkTitle} className={cardClass}>
          {inner}
        </button>
      );
    }
    return <div className={cardClass}>{inner}</div>;
  };

  return (
    <section className="flex flex-col gap-4 py-2">
      {/* Section Header */}
      <div className="flex items-start justify-between gap-4 px-1">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[12px] font-semibold text-[#065F46]">TAHAPAN BERJENJANG</span>
          <h2 className="truncate text-[20px] font-semibold text-[#1C1C17] dark:text-[#e5ede9]">
            {title}
          </h2>
          <p className="truncate text-[14px] font-normal text-[#64748B]">{subtitle}</p>
        </div>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#cbead9] font-mono text-[13px] font-bold text-[#4f6a5d] shadow-xs">
          {activeCycle}
        </div>
      </div>

      {/* 4-Step Cards Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {renderCard(
          stage1,
          <CheckCircle2 className="h-4 w-4" />,
          "/inbox",
          undefined,
          "Buka Ruang Dialog Sokratis (/inbox)"
        )}
        {renderCard(
          stage2,
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#ee8b6d]" />,
          undefined,
          undefined,
          "Tahap refleksi batin sedang dinonaktifkan"
        )}
        {renderCard(
          stage3,
          <Clock className="h-4 w-4" />,
          "/pipelines",
          undefined,
          "Buka Papan Aksi Nyata (Nglakoni Board)"
        )}
        {renderCard(
          stage4,
          <Gem className="h-4 w-4" />,
          "/learning-paths",
          undefined,
          "Buka Peta Langkah Belajar & Portofolio (/learning-paths)"
        )}
      </div>
    </section>
  );
});
