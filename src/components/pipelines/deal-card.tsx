"use client";

import type { Deal, PipelineStage } from "@/types";
import { Calendar, Clock, Layers, ShieldCheck, User } from "lucide-react";

interface DealCardProps {
  deal: Deal;
  stage: PipelineStage | null;
  onEdit: (deal: Deal) => void;
  onVerifyProof?: (deal: Deal) => void;
  isOverlay?: boolean;
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("id-ID", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function initials(name?: string, fallback?: string) {
  const source = (name || fallback || "?").trim();
  if (!source) return "?";
  return source.charAt(0).toUpperCase();
}

export function DealCard({
  deal,
  stage,
  onEdit,
  onVerifyProof,
  isOverlay,
}: DealCardProps) {
  const contactLabel = deal.contact?.name || deal.contact?.phone || "Pembelajar Mandiri";
  const assigneeLabel = deal.assignee?.full_name || null;

  const isStageAksi =
    stage?.name?.toLowerCase().includes("aksi") ||
    stage?.name?.toLowerCase().includes("nglakoni") ||
    stage?.position === 2;

  const isStageKarya =
    stage?.name?.toLowerCase().includes("karya") ||
    stage?.name?.toLowerCase().includes("terverifikasi") ||
    stage?.position === 3 ||
    deal.status === "won";

  const isStageRenung =
    stage?.name?.toLowerCase().includes("renung") ||
    stage?.name?.toLowerCase().includes("ngroso") ||
    stage?.position === 1;

  // Format focus minutes / points instead of financial currency
  const focusTimeLabel =
    deal.value && deal.value > 0
      ? `${deal.value} Menit Fokus`
      : "45 Menit Fokus";

  return (
    <div
      onClick={(e) => {
        if (isOverlay) return;
        e.stopPropagation();
        onEdit(deal);
      }}
      className={`group relative w-full cursor-pointer rounded-xl border border-[#ebe8e1] bg-[#ffffff] pl-4 pr-3.5 py-3.5 text-left shadow-2xs transition-all ${
        isOverlay
          ? "shadow-xl border-[#496457]"
          : "hover:-translate-y-0.5 hover:border-[#cbead9] hover:bg-[#ffffff] hover:shadow-md"
      }`}
    >
      {/* 4px left accent bar using stage color */}
      <span
        aria-hidden
        className="absolute left-0 top-0 h-full w-1 rounded-l-xl"
        style={{ backgroundColor: stage?.color ?? "#496457" }}
      />

      {/* Header row with Title and Stage Status */}
      <div className="flex items-start justify-between gap-2">
        <h4 className="flex-1 text-[13px] font-semibold leading-snug text-[#16282d] break-words">
          {deal.title}
        </h4>

        {isStageKarya ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#cbead9] px-2 py-0.5 text-[10px] font-semibold text-[#4f6a5d] border border-[#afcdbd]">
            <ShieldCheck className="h-3 w-3 text-[#496457]" />
            Terverifikasi
          </span>
        ) : isStageAksi ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#ffdbd0] px-2 py-0.5 text-[10px] font-semibold text-[#793019]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#793019] animate-pulse" />
            Aksi Nyata
          </span>
        ) : isStageRenung ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#ebe8e1] px-2 py-0.5 text-[10px] font-medium text-[#424849]">
            Refleksi
          </span>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#f0eee6] px-2 py-0.5 text-[10px] font-medium text-[#73787a]">
            Paham
          </span>
        )}
      </div>

      {/* Contact / Learner partner */}
      <div className="mt-2.5 flex items-center gap-1.5">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#f6f3ec] border border-[#e5e2db] text-[10px] font-semibold text-[#16282d]">
          {initials(deal.contact?.name, deal.contact?.phone)}
        </span>
        <span className="truncate text-xs text-[#424849] font-medium">
          {contactLabel}
        </span>
      </div>

      {/* Focus duration and schedule */}
      <div className="mt-2.5 flex items-center justify-between text-xs pt-2 border-t border-[#f0eee6]">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#496457]">
          <Clock className="h-3 w-3" />
          {focusTimeLabel}
        </span>

        {deal.expected_close_date && (
          <span className="flex items-center gap-1 text-[10px] text-[#73787a]">
            <Calendar className="h-3 w-3" />
            {formatDate(deal.expected_close_date)}
          </span>
        )}
      </div>

      {/* Action: 3-Layer Proof Trigger for Stage 03 */}
      {isStageAksi && onVerifyProof && (
        <div className="mt-3 pt-2 border-t border-[#f0eee6]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onVerifyProof(deal);
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16282d] text-white hover:bg-[#2c3e43] text-[11px] font-semibold shadow-2xs transition-colors"
          >
            <Layers className="h-3.5 w-3.5 text-[#cbead9]" />
            <span>Uji Bukti (3-Layer Proof)</span>
          </button>
        </div>
      )}
    </div>
  );
}
