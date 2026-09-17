"use client";

import { useState, useEffect, useCallback, memo } from "react";
import { createPortal } from "react-dom";
import {
  Sparkles,
  Leaf,
  Coffee,
  Wind,
  Zap,
  Eye,
  Activity,
  Brain,
  MessageSquare,
  Check,
  Timer,
  CheckCircle2,
} from "lucide-react";
import type {
  EmotionalFrictionState,
  EmotionalDynamicsPoint,
  ContemplationQuote,
} from "@/lib/horizon/types";
import { DEFAULT_CONTEMPLATION_QUOTES } from "@/lib/horizon/service";

interface MetacognitiveReflectModalProps {
  isOpen: boolean;
  onClose: () => void;
  emotionalHistory?: EmotionalDynamicsPoint[];
  contemplationQuotes?: ContemplationQuote[];
  activeEmotion?: EmotionalFrictionState;
  onSubmitReflection: (
    notes: string,
    ratings?: { difficulty?: number; confidence?: number; energy?: number },
    frictionState?: EmotionalFrictionState
  ) => Promise<boolean>;
  onOpenMindfulBreak?: () => void;
}

type ConditionOption = {
  id: EmotionalFrictionState;
  label: string;
  badge: string;
  icon: typeof Leaf;
  energyLevel: number;
  difficulty: number;
  confidence: number;
};

const CONDITIONS: ConditionOption[] = [
  {
    id: "Tenang",
    label: "Tenang & Fokus",
    badge: "Fokus",
    icon: Leaf,
    energyLevel: 5,
    difficulty: 3,
    confidence: 5,
  },
  {
    id: "Lelah",
    label: "Butuh Rekalibrasi / Jeda",
    badge: "~10m",
    icon: Coffee,
    energyLevel: 2,
    difficulty: 4,
    confidence: 3,
  },
  {
    id: "Overwhelmed",
    label: "Kejenuhan Kognitif",
    badge: "Reset",
    icon: Wind,
    energyLevel: 2,
    difficulty: 5,
    confidence: 2,
  },
  {
    id: "Stuck",
    label: "Butuh Penyelarasan Nalar",
    badge: "Sokratis",
    icon: Zap,
    energyLevel: 4,
    difficulty: 4,
    confidence: 4,
  },
];

export const MetacognitiveReflectModal = memo(function MetacognitiveReflectModal({
  isOpen,
  onClose,
  emotionalHistory = [],
  contemplationQuotes = DEFAULT_CONTEMPLATION_QUOTES,
  activeEmotion = "Tenang",
  onSubmitReflection,
  onOpenMindfulBreak,
}: MetacognitiveReflectModalProps) {
  const [selectedCondition, setSelectedCondition] = useState<EmotionalFrictionState>(activeEmotion);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Body scroll lock
  useEffect(() => {
    if (!isOpen) return;
    const orig = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = orig;
    };
  }, [isOpen]);

  useEffect(() => {
    if (activeEmotion) {
      setSelectedCondition(activeEmotion);
    }
  }, [activeEmotion]);

  // Keyboard shortcut: ESC to close
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const handleSelectCondition = useCallback((condition: EmotionalFrictionState) => {
    setSelectedCondition(condition);
  }, []);

  const handleComplete = useCallback(async () => {
    if (saving) return;
    setSaving(true);

    const cfg = CONDITIONS.find((c) => c.id === selectedCondition) || CONDITIONS[0];
    const generatedNote = `Sesi perenungan dan kesadaran diri: Kondisi [${cfg.label}]`;

    const success = await onSubmitReflection(
      generatedNote,
      {
        difficulty: cfg.difficulty,
        confidence: cfg.confidence,
        energy: cfg.energyLevel,
      },
      selectedCondition
    );

    setSaving(false);
    if (success) {
      setSaved(true);
      setTimeout(() => {
        setSaved(false);
        onClose();
      }, 900);
    }
  }, [saving, selectedCondition, onSubmitReflection, onClose]);

  if (!isOpen || !mounted) return null;

  // Dynamic sentiment calculation from real Supabase reflection history & Hermes AI Agent
  const latestHermesLog = emotionalHistory.find(
    (h) => h.source === "whatsapp_hermes" || h.source === "web_hermes" || h.noteSnippet.includes("Hermes")
  );

  const recentCalmRate = latestHermesLog?.calmScore ?? (
    emotionalHistory.length > 0
      ? Math.round(
          (emotionalHistory.filter((h) => h.emotion === "Tenang" || h.energyLevel >= 4).length /
            emotionalHistory.length) *
            100
        )
      : 88
  );

  const sentimentLabel = latestHermesLog
    ? `Terdeteksi emosi ${latestHermesLog.emotion.toLowerCase()} (${recentCalmRate}% ketenangan sinaptik via ${latestHermesLog.source === 'whatsapp_hermes' ? 'WhatsApp' : 'Hermes Agent'}).`
    : `Terdeteksi stabil dan reflektif dalam 24 jam terakhir (Rata-rata ${recentCalmRate}% ketenangan sinaptik).`;

  const displayedQuote =
    (contemplationQuotes || []).find((q) => q.targetEmotion === selectedCondition) ||
    DEFAULT_CONTEMPLATION_QUOTES.find((q) => q.targetEmotion === selectedCondition) ||
    DEFAULT_CONTEMPLATION_QUOTES[0];

  return createPortal(
    <div
      id="reflection-overlay"
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 md:p-6 overflow-y-auto bg-slate-950/60 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="relative w-full max-w-[680px] my-auto rounded-3xl shadow-2xl p-5 sm:p-6 md:p-8 animate-in zoom-in-95 duration-200 font-sans"
        style={{
          backgroundColor: "#FCF9F2",
          border: "1px solid rgba(229, 226, 219, 0.9)",
          color: "#16282D",
        }}
      >
        {/* 1. Header */}
        <div className="flex items-start justify-between gap-4 pb-4 sm:pb-5 border-b border-[#f0eee6]">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#cbead9]/50 border border-[#496457]/20 flex items-center justify-center text-[#496457] shrink-0 mt-0.5">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg md:text-xl font-bold tracking-tight text-[#16282d] leading-tight">
                Cermin Kesadaran Diri &amp; Refleksi Batin
              </h2>
              <p className="text-xs md:text-sm text-[#424849] mt-1 leading-normal">
                Hentikan sejenak pacuan. Dengarkan kondisi emosi dan sirkadianmu.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-[#424849] hover:text-[#1c1c17] bg-[#ebe8e1] hover:bg-[#dcdad3] transition-colors border border-[#f0eee6] shrink-0 cursor-pointer"
          >
            <span>Tutup</span>
            <kbd className="text-[10px] font-mono opacity-60">[ESC]</kbd>
          </button>
        </div>

        {saved ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2.5 text-center animate-in fade-in duration-300">
            <div className="w-12 h-12 rounded-full bg-[#cbead9] flex items-center justify-center text-[#496457]">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <h3 className="text-base font-bold text-[#16282d]">
              Refleksi Berhasil Diselaraskan
            </h3>
            <p className="text-xs text-[#424849] max-w-sm">
              Status batin Anda telah diperbarui ke Supabase. Kesiapan aksi fisik kini telah aktif.
            </p>
          </div>
        ) : (
          <>
            {/* 2. Concentric Breathing Quote Banner */}
            <div
              className="mt-4 sm:mt-5 rounded-2xl p-4 sm:p-5 border border-[#f0eee6]"
              style={{
                background:
                  "linear-gradient(135deg, rgba(240, 238, 230, 0.75) 0%, rgba(203, 234, 217, 0.25) 100%)",
              }}
            >
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div key={selectedCondition} className="flex-1 animate-in fade-in duration-300">
                  <p className="text-[13.5px] sm:text-sm md:text-base text-[#1c1c17] italic leading-relaxed">
                    &ldquo;{displayedQuote.quote}&rdquo;
                  </p>
                  {displayedQuote.subQuote && (
                    <div className="mt-3 pt-3 border-t border-[#f0eee6] flex items-center gap-2 text-[11px] sm:text-xs text-[#424849]">
                      <Leaf className="w-3.5 h-3.5 text-[#496457] shrink-0" />
                      <span>
                        &ldquo;{displayedQuote.subQuote}&rdquo;
                      </span>
                    </div>
                  )}
                  {displayedQuote.authorOrSource && (
                    <p className="mt-2 text-[10.5px] text-[#73787a] font-medium tracking-wide">
                      — {displayedQuote.authorOrSource}
                    </p>
                  )}
                </div>

                {/* SVG Concentric Breathing Graphic */}
                <div className="shrink-0 w-20 h-20 sm:w-24 sm:h-24 flex items-center justify-center relative">
                  <svg className="w-full h-full" viewBox="0 0 100 100">
                    <circle
                      cx="50"
                      cy="50"
                      fill="none"
                      r="42"
                      stroke="#496457"
                      strokeDasharray="3 3"
                      strokeOpacity="0.35"
                      strokeWidth="1.5"
                    />
                    <circle
                      className="animate-breathe"
                      cx="50"
                      cy="50"
                      fill="none"
                      r="34"
                      stroke="#496457"
                      strokeOpacity="0.5"
                      strokeWidth="2"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      fill="#cbead9"
                      fillOpacity="0.7"
                      r="24"
                    />
                    <circle cx="50" cy="50" fill="#496457" r="10" />
                  </svg>
                </div>
              </div>
            </div>

            {/* 3. Emotional & Mental State (2x2 Grid) */}
            <div className="mt-4 sm:mt-5">
              <label className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#16282d] mb-2.5 sm:mb-3">
                <Brain className="w-4 h-4 text-[#496457]" />
                <span>Bagaimana Kondisi Emosi &amp; Energi Mentalmu Saat Ini?</span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5">
                {CONDITIONS.map((cond) => {
                  const isSelected = selectedCondition === cond.id;
                  const Icon = cond.icon;

                  return (
                    <button
                      key={cond.id}
                      type="button"
                      onClick={() => handleSelectCondition(cond.id)}
                      className={`p-3 sm:p-3.5 rounded-xl border flex items-center justify-between text-left transition-all cursor-pointer ${
                        isSelected
                          ? "border-[#496457] shadow-xs"
                          : "border-[#f0eee6] bg-white/80 hover:bg-[#f6f3ec]"
                      }`}
                      style={{
                        backgroundColor: isSelected
                          ? "rgba(203, 234, 217, 0.45)"
                          : undefined,
                      }}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="w-6 h-6 rounded-lg bg-[#f0eee6] flex items-center justify-center text-[#496457] shrink-0">
                          <Icon className="w-3.5 h-3.5" />
                        </span>
                        <span
                          className={`text-xs sm:text-sm ${
                            isSelected ? "font-bold text-[#16282d]" : "font-medium text-[#1c1c17]"
                          }`}
                        >
                          {cond.label}
                        </span>
                      </div>

                      {isSelected ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#496457] text-white">
                          <Check className="w-3 h-3" />
                          <span>{cond.badge}</span>
                        </span>
                      ) : (
                        <span className="text-xs text-[#73787a] font-mono">
                          {cond.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Sentiment Log Strip from Supabase */}
              <div className="mt-2.5 sm:mt-3 px-3.5 py-2.5 rounded-xl border border-[#496457]/30 bg-[#cbead9]/40 text-xs text-[#496457] font-medium flex items-center gap-2">
                <Activity className="w-4 h-4 shrink-0" />
                <span>
                  <strong>Sentiment Log WA (Hermes AI):</strong> {sentimentLabel}
                </span>
              </div>
            </div>

            {/* 4. Rekomendasi Jeda Fisik */}
            <div className="mt-4 sm:mt-5">
              <label className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#16282d] mb-2 sm:mb-2.5">
                <Activity className="w-4 h-4 text-[#496457]" />
                <span>Rekomendasi Jeda Fisik (Pilih 1 Aksi Sederhana):</span>
              </label>

              <div className="flex flex-col gap-2">
                {/* Item 1: Box Breathing */}
                <div className="p-2.5 rounded-xl border border-[#f0eee6] bg-white flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-[#f0eee6] flex items-center justify-center text-[#16282d] shrink-0">
                      <Wind className="w-3.5 h-3.5" />
                    </span>
                    <span className="text-xs font-semibold text-[#1c1c17] truncate">
                      Latihan Pernapasan 3 Menit (Box Breathing)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenMindfulBreak?.();
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold bg-[#ebe8e1] hover:bg-[#dcdad3] text-[#1c1c17] border border-[#f0eee6] shrink-0 transition-colors cursor-pointer"
                  >
                    <Timer className="w-3 h-3 text-[#496457]" />
                    <span>Mulai Timer</span>
                  </button>
                </div>

                {/* Item 2: Aturan 20-20-20 */}
                <div className="p-2.5 rounded-xl border border-[#f0eee6] bg-white flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-[#f0eee6] flex items-center justify-center text-[#793019] shrink-0">
                      <Eye className="w-3.5 h-3.5" />
                    </span>
                    <span className="text-xs font-medium text-[#1c1c17] truncate">
                      Istirahat Mata (Aturan 20–20–20: Tatap Objek 6 Meter)
                    </span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#ffdbd0] text-[#793019] shrink-0">
                    Sangat Disarankan
                  </span>
                </div>

                {/* Item 3: Peregangan Leher & Bahu */}
                <div className="p-2.5 rounded-xl border border-[#f0eee6] bg-white flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-[#f0eee6] flex items-center justify-center text-[#73787a] shrink-0">
                      <Activity className="w-3.5 h-3.5" />
                    </span>
                    <span className="text-xs font-medium text-[#1c1c17] truncate">
                      Peregangan Otot Leher &amp; Bahu Ringan
                    </span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#f0eee6] text-[#73787a] shrink-0">
                    10 Menit
                  </span>
                </div>
              </div>
            </div>

            {/* 5. Footer Action Buttons */}
            <div className="mt-5 sm:mt-6 pt-3.5 sm:pt-4 border-t border-[#f0eee6] flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={handleComplete}
                disabled={saving}
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#496457] hover:bg-[#3d5449] active:bg-[#324c40] text-white font-semibold text-xs sm:text-sm transition-all shadow-xs cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4 text-[#cbead9]" />
                <span>{saving ? "Menyinkronkan ke Supabase..." : "Selesaikan Refleksi & Pulihkan Energi"}</span>
              </button>

              <a
                href="https://wa.me/?text=Halo%20Hermes,%20saya%20ingin%20refleksi%20singkat%20tentang%20kondisi%20belajar%20hari%20ini"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-[#e5e2db] bg-white hover:bg-[#f6f3ec] text-[#1c1c17] font-medium text-xs sm:text-sm transition-all"
              >
                <MessageSquare className="w-4 h-4 text-[#496457]" />
                <span>Curhat via WA Hermes</span>
              </a>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
});
