"use client";

import { memo, useId } from "react";
import { createPortal } from "react-dom";
import { X, ArrowLeft } from "lucide-react";

export interface CircadianRecommendedSlot {
  label: string;
  start: string;
  end: string;
  variant?: "warm" | "plain";
  note?: string;
}

export interface CircadianHealthGuard {
  time: string;
  label: string;
}

export interface CircadianRecommendation {
  slots: CircadianRecommendedSlot[];
  healthGuards: CircadianHealthGuard[];
}

interface CircadianRoutineResultSheetProps {
  isOpen: boolean;
  onClose: () => void;
  recommendation: CircadianRecommendation | null;
  loading?: boolean;
  onBack: () => void;
  onSave: () => void;
  saving?: boolean;
}

const VARIANT_STYLES: Record<NonNullable<CircadianRecommendedSlot["variant"]>, string> = {
  warm: "bg-[#ffdbd0] border-[#ee8b6d]/40",
  plain: "bg-white border-[#f0eee6]",
};

const VARIANT_TITLE_STYLES: Record<NonNullable<CircadianRecommendedSlot["variant"]>, string> = {
  warm: "text-[#69250f]",
  plain: "text-[#496457]",
};

function SlotSkeleton() {
  return (
    <div className="flex min-h-[96px] animate-pulse flex-col gap-2.5 rounded-xl border border-[#f0eee6] bg-white p-3.5">
      <div className="h-3 w-3/4 rounded bg-[#f0eee6]" />
      <div className="mt-auto h-4 w-1/2 rounded bg-[#f0eee6]" />
    </div>
  );
}

export const CircadianRoutineResultSheet = memo(function CircadianRoutineResultSheet({
  isOpen,
  onClose,
  recommendation,
  loading = false,
  onBack,
  onSave,
  saving = false,
}: CircadianRoutineResultSheetProps) {
  const titleId = useId();

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-3 sm:p-4 overflow-y-auto bg-slate-950/60 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-[390px] my-auto rounded-3xl border border-[#e5e2db]/90 bg-[#FCF9F2] p-5 text-[#16282D] shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-200"
      >
        {/* Header: Step indicator + close */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="rounded-full bg-[#cbead9]/50 px-2.5 py-1 font-mono text-[11px] font-semibold tracking-[0.04em] text-[#496457]">
              02 / 02
            </span>
            <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#16282d]">
              Rekomendasi AI
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#f0eee6] bg-white text-[#16282d] transition-colors hover:bg-[#f6f3ec]"
          >
            <X className="h-3 w-3" />
          </button>
        </header>

        {/* Title block */}
        <div className="mt-5 flex flex-col gap-2">
          <h2
            id={titleId}
            className="text-2xl font-extrabold leading-[1.18] tracking-[-0.02em] text-[#16282d]"
          >
            Hasil Rekomendasi Jadwal
            <br />
            Belajar Adaptif
          </h2>
          <p className="text-[13px] leading-[1.5] text-[#424849]">
            Rekomendasi AI Hermes berdasarkan rutinitas dan target tidur di langkah sebelumnya.
          </p>
        </div>

        {/* Slot grid */}
        {loading ? (
          <div className="mt-5 grid grid-cols-2 gap-2.5" aria-busy="true" aria-label="Memuat rekomendasi">
            <SlotSkeleton />
            <SlotSkeleton />
          </div>
        ) : recommendation && recommendation.slots.length > 0 ? (
          <div className="mt-5 grid grid-cols-2 gap-2.5" role="list" aria-label="Slot jadwal belajar">
            {recommendation.slots.map((slot, index) => {
              const variant = slot.variant ?? (index === 0 ? "warm" : "plain");
              return (
                <article
                  key={`${slot.start}-${index}`}
                  role="listitem"
                  className={`flex min-h-[96px] flex-col gap-2.5 rounded-xl border p-3.5 pb-4 ${VARIANT_STYLES[variant]}`}
                >
                  <span
                    className={`text-[12px] font-bold leading-[1.35] tracking-[-0.005em] ${VARIANT_TITLE_STYLES[variant]}`}
                  >
                    {slot.label}
                  </span>
                  <span className="mt-auto font-mono text-[13.5px] font-bold tabular-nums tracking-[-0.01em] text-[#16282d]">
                    {slot.start} - {slot.end} WIB
                  </span>
                  {slot.note && (
                    <span className="text-[10.5px] leading-snug text-[#73787a]">
                      {slot.note}
                    </span>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="mt-5 rounded-xl border border-[#f0eee6] bg-white p-4 text-center text-[12.5px] font-medium text-[#73787a]">
            Belum ada rekomendasi. Kembali ke langkah input untuk menganalisis rutinitasmu.
          </div>
        )}

        {/* Health protection card */}
        {recommendation && recommendation.healthGuards.length > 0 && (
          <section
            aria-label="Proteksi Kesehatan Sirkadian"
            className="mt-4 flex flex-col gap-2.5 rounded-2xl bg-[#16282d] p-4"
          >
            <span className="text-[13px] font-bold tracking-[0.005em] text-[#95d5b2]">
              Proteksi Kesehatan Sirkadian
            </span>
            {recommendation.healthGuards.map((guard, index) => (
              <div key={`${guard.time}-${index}`} className="flex items-baseline gap-2">
                <span className="font-mono text-[12.5px] font-bold tabular-nums tracking-[-0.01em] text-white">
                  {guard.time} WIB
                </span>
                <span className="text-[11.5px] font-medium text-[#8ea5a0]">{guard.label}</span>
              </div>
            ))}
          </section>
        )}

        {/* Actions */}
        <button
          type="button"
          onClick={onSave}
          disabled={loading || saving || !recommendation || recommendation.slots.length === 0}
          className="mt-5 inline-flex h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#16282d] text-[13px] font-bold tracking-[0.005em] text-white transition-all hover:opacity-90 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? "Menyimpan Jadwal..." : "Simpan & Aktifkan Jadwal"}
        </button>

        <button
          type="button"
          onClick={onBack}
          className="mt-2.5 inline-flex h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#f0eee6] bg-[#f6f3ec] text-[13px] font-semibold text-[#16282d] transition-colors hover:bg-[#ebe8e1]"
        >
          <ArrowLeft className="h-3 w-3" />
          <span>Ubah rutinitas</span>
        </button>
      </section>
    </div>,
    document.body
  );
});
