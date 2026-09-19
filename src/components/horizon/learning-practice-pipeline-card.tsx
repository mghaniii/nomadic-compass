"use client";

import { memo } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Camera,
  Printer,
  Mic,
  GitBranch,
  MessageSquare,
  Compass,
  ArrowRight,
  Clock,
  Lock,
  Zap,
  Sparkles,
} from "lucide-react";
import type { LearningPipelineModule } from "@/lib/horizon/types";

interface PipelineCardProps {
  pipeline?: LearningPipelineModule[];
  isReadyForAction?: boolean;
  onAskSocraticWA?: () => void;
  onUploadProof?: () => void;
  onOpenReflect?: () => void;
  onPrefetchReflect?: () => void;
  onPrint?: () => void;
  onAudioAnswer?: () => void;
  onStartRecall?: () => void;
}

export const LearningPracticePipelineCard = memo(function LearningPracticePipelineCard({
  pipeline = [],
  isReadyForAction = true,
  onAskSocraticWA,
  onUploadProof,
  onOpenReflect,
  onPrefetchReflect,
  onPrint,
  onAudioAnswer,
  onStartRecall,
}: PipelineCardProps) {
  const handlePrint = () => {
    if (onPrint) {
      onPrint();
    } else {
      window.print();
    }
  };

  const handleWA = () => {
    if (onAskSocraticWA) {
      onAskSocraticWA();
    } else {
      const waUrl = `https://wa.me/?text=${encodeURIComponent(
        "Halo Socrates, saya siap berdiskusi mengenai modul pembelajaran mandiri saya."
      )}`;
      window.open(waUrl, "_blank");
    }
  };

  const hasItems = pipeline.length > 0;

  return (
    <div className="flex flex-col gap-3 h-full justify-start">
      {/* Pipeline Header */}
      <div className="flex items-center justify-between pb-1">
        <span className="text-[11px] uppercase tracking-wider text-[#496457] font-bold flex items-center gap-1.5">
          <GitBranch className="h-3.5 w-3.5 text-[#496457]" />
          <span>Alur Belajar &amp; Praktik Nyata</span>
        </span>
        {hasItems ? (
          <Link
            href="/learning-paths"
            title="Buka Peta Langkah Belajar (/learning-paths)"
            className="text-[10px] text-[#496457] hover:text-[#1b4332] bg-[#f0eee6] hover:bg-[#cbead9]/60 px-2 py-0.5 rounded-full font-semibold transition-all inline-flex items-center gap-1 group cursor-pointer"
          >
            <span>{`Siklus Aktif (${pipeline.length} Modul)`}</span>
            <ArrowRight className="h-2.5 w-2.5 group-hover:translate-x-0.5 transition-transform" />
          </Link>
        ) : (
          <span className="text-[10px] text-[#424849] bg-[#f0eee6] px-2 py-0.5 rounded-full font-medium">
            Mulai Belajar
          </span>
        )}
      </div>

      {!hasItems ? (
        /* Clean Zero-State Card */
        <div className="rounded-xl bg-white dark:bg-[#101c1e] p-5 border-2 border-dashed border-[#afcdbd]/50 dark:border-[#52b788]/30 shadow-xs flex flex-col items-center justify-center text-center gap-3 my-auto transition-colors">
          <div className="w-10 h-10 rounded-xl bg-[#cbead9]/50 dark:bg-[#2d6a4f]/30 text-[#496457] dark:text-[#95d5b2] flex items-center justify-center shadow-2xs">
            <Compass className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#1c1c17] dark:text-[#e5ede9]">Belum Ada Misi Praktik Aktif</h3>
            <p className="text-xs text-[#424849] dark:text-[#8ea5a0] mt-1 max-w-sm leading-relaxed">
              Mulailah dengan merancang atau memotong materi belajar mandiri pertama Anda di Peta Langkah Belajar.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-2 w-full pt-1">
            <Link
              href="/learning-paths"
              className="w-full sm:flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-[#2d6a4f] hover:bg-[#24543f] text-white text-xs font-semibold shadow-xs transition-all"
            >
              <span>Rancang di Peta Langkah</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <button
              type="button"
              onClick={handleWA}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-[#f0eee6] dark:bg-[#16282d] hover:bg-[#e5e2db] dark:hover:bg-[#1e343a] text-[#16282d] dark:text-[#e5ede9] text-xs font-semibold transition-all"
            >
              <MessageSquare className="w-3.5 h-3.5 text-[#2d6a4f] dark:text-[#95d5b2]" />
              <span>Chat WA Sokratis</span>
            </button>
          </div>
        </div>
      ) : (
        /* Dynamic Modules List */
        <div className="flex flex-col gap-2.5">
          {pipeline.map((item, idx) => {
            const isCompleted = item.badgeLabel?.includes("Selesai") || item.badgeLabel?.includes("100%");
            const isHero = item.moduleType === "project" || (idx === 1 && item.badgeVariant !== "muted");

            if (isHero) {
              return (
                <div
                  key={item.id}
                  className="rounded-xl bg-white dark:bg-[#101c1e] p-3 border-2 border-[#ffb59f] dark:border-[#ee8b6d]/50 shadow-xs flex flex-col gap-2 relative overflow-hidden transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[#69250f] dark:bg-[#f87171] animate-pulse shrink-0 mt-1" />
                        <span className="text-[13px] font-bold text-[#1c1c17] dark:text-[#e5ede9] leading-snug line-clamp-2">
                          {item.title}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#424849] dark:text-[#8ea5a0] mt-1 leading-snug">
                        {item.metaText || "Misi pembelajaran aktif. Selesaikan aksi nyata dan buktikan secara fisik."}
                      </p>
                    </div>
                    <span className="text-[9px] font-bold uppercase text-[#793019] dark:text-[#fca5a5] bg-[#ffdbd0] dark:bg-[#5c2419] px-2 py-0.5 rounded shrink-0 whitespace-nowrap">
                      {item.badgeLabel === "Tuntas Terverifikasi (3-Layer)" ? "Tuntas (3-Layer)" : item.badgeLabel || "Sedang Berjalan"}
                    </span>
                  </div>

                  {/* Implementation Progress Bar (Screen.png & code.html) */}
                  <div className="bg-[#f6f3ec] dark:bg-[#152327] p-2 rounded-lg flex flex-col gap-1 border border-[#f0eee6] dark:border-white/10">
                    <div className="flex justify-between items-baseline">
                      <span className="text-[11px] text-[#1c1c17] dark:text-[#e5ede9] font-medium">Progres Implementasi</span>
                      <span className="text-[11px] font-bold text-[#69250f] dark:text-[#f87171]">{item.progressPercent ?? 60}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[#e5e2db] dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-[#69250f] dark:bg-[#f87171] rounded-full transition-all duration-500"
                        style={{ width: `${item.progressPercent ?? 60}%` }}
                      />
                    </div>
                  </div>

                  {/* Prerequisite Alert if not ready for physical action */}
                  {!isReadyForAction && (
                    <div className="flex items-center justify-between gap-1.5 p-2 rounded-lg bg-[#fffbeb] dark:bg-[#3d2c12] border border-[#fde68a] dark:border-amber-600/40 text-[10.5px] text-[#92400e] dark:text-[#fde68a]">
                      <span className="flex items-center gap-1 font-medium">
                        <Sparkles className="h-3 w-3 text-[#d97706] shrink-0" />
                        <span>Prasyarat: Lakukan Refleksi Batin dahulu sebelum aksi fisik.</span>
                      </span>
                      <button
                        type="button"
                        onClick={onOpenReflect}
                        onMouseEnter={onPrefetchReflect}
                        onFocus={onPrefetchReflect}
                        className="font-bold underline hover:text-[#78350f] dark:hover:text-white shrink-0 cursor-pointer"
                      >
                        Renungkan
                      </button>
                    </div>
                  )}

                  {/* 4 Action Buttons Grid */}
                  <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={handleWA}
                      className="inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#16282d] dark:bg-[#1a333a] text-white text-[10.5px] font-semibold hover:bg-[#2c3e43] dark:hover:bg-[#23454f] active:bg-[#16282d] transition-all shadow-xs cursor-pointer"
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-[#cbead9] dark:text-[#95d5b2] shrink-0" />
                      <span>Chat WA Socratic</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!isReadyForAction && onOpenReflect) {
                          onOpenReflect();
                        } else if (onUploadProof) {
                          onUploadProof();
                        }
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-[10.5px] font-semibold transition-all shadow-xs cursor-pointer ${
                        isReadyForAction
                          ? "bg-[#496457] dark:bg-[#2d6a4f] text-white hover:bg-[#496457]/90 dark:hover:bg-[#3b8564] active:bg-[#324c40]"
                          : "bg-[#e5e2db] dark:bg-white/10 text-[#73787a] dark:text-[#8ea5a0] hover:bg-[#d8d5cd] dark:hover:bg-white/15"
                      }`}
                      title={isReadyForAction ? "Unggah Bukti Nglakoni" : "Lakukan Refleksi Batin dahulu"}
                    >
                      <Camera className="h-3.5 w-3.5 shrink-0" />
                      <span>{isReadyForAction ? "Unggah Bukti Nglakoni" : "Aksi Fisik (Perlu Refleksi)"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handlePrint}
                      className="inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg border border-[#e5e2db] dark:border-white/10 bg-[#f6f3ec] dark:bg-[#152327] text-[#424849] dark:text-[#e5ede9] text-[10.5px] font-medium hover:bg-[#ebe8e1] dark:hover:bg-[#1d3137] transition-all shadow-2xs cursor-pointer"
                    >
                      <Printer className="h-3.5 w-3.5 text-[#73787a] dark:text-[#8ea5a0] shrink-0" />
                      <span>Cetak Kartu Diskusi</span>
                    </button>

                    <div className="relative inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg border border-[#e5e2db] dark:border-white/10 bg-[#f6f3ec] dark:bg-[#152327] text-[#424849] dark:text-[#8ea5a0] text-[10.5px] font-medium cursor-not-allowed">
                      <Mic className="h-3.5 w-3.5 text-[#73787a] dark:text-[#8ea5a0] shrink-0" />
                      <span>Jawab Suara</span>
                      <span className="text-[8px] bg-[#e5e2db] dark:bg-white/10 px-0.5 rounded text-[#73787a] dark:text-[#8ea5a0]">Coming Soon</span>
                      <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-[#16282d] text-white text-[10px] rounded whitespace-nowrap opacity-0 transition-opacity pointer-events-none hover:opacity-100">
                        Fitur jawaban suara via Groq akan segera hadir
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            if (item.moduleType === "review") {
              return (
                <div
                  key={item.id}
                  className="rounded-xl bg-[#ffdbd0]/20 dark:bg-[#3d1e16]/30 p-3 border border-[#ffdbd0]/60 dark:border-[#ee8b6d]/30 shadow-xs flex flex-col gap-1.5 transition-colors"
                >
                  <div className="flex items-start justify-between gap-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Zap className="h-3.5 w-3.5 text-[#d97706] shrink-0" />
                      <span className="text-[12px] font-bold text-[#1c1c17] dark:text-[#e5ede9] truncate">
                        {item.title}
                      </span>
                    </div>
                    <span className="text-[9px] font-bold text-[#793019] dark:text-[#fca5a5] bg-[#ffdbd0] dark:bg-[#5c2419] px-1.5 py-0.5 rounded shrink-0">
                      {item.badgeLabel || "Retensi 45%"}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-[#424849] dark:text-[#8ea5a0] leading-normal pl-5 pb-0.5">
                    {item.metaText || "Grafik Ebbinghaus mendeteksi penurunan ingatan. Lakukan ulasan singkat sebelum sinapsis memudar."}
                  </p>
                  <div className="flex justify-end pl-5 pt-0.5">
                    <button
                      type="button"
                      onClick={onStartRecall}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#69250f] dark:bg-[#8e2e13] hover:bg-[#4b1000] dark:hover:bg-[#69250f] text-white text-[10.5px] font-semibold transition-opacity shadow-xs cursor-pointer"
                    >
                      <Zap className="h-3 w-3" />
                      <span>Active Recall WA</span>
                    </button>
                  </div>
                </div>
              );
            }

            if (item.moduleType === "locked" || item.badgeVariant === "muted") {
              return (
                <div
                  key={item.id}
                  className="rounded-xl bg-[#f6f3ec] dark:bg-[#152327] p-2.5 border border-[#f0eee6] dark:border-white/10 flex flex-col gap-1 opacity-75 transition-colors"
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5">
                      <Lock className="text-[#73787a] dark:text-[#8ea5a0] h-3.5 w-3.5" />
                      <span className="text-[12px] font-semibold text-[#73787a] dark:text-[#8ea5a0] truncate">
                        {item.title}
                      </span>
                    </div>
                    <span className="text-[9px] uppercase font-semibold text-[#73787a] dark:text-[#8ea5a0] bg-[#f0eee6] dark:bg-[#1a2d32] px-1.5 py-0.5 rounded flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" />
                      Terkunci
                    </span>
                  </div>
                  <p className="text-[10px] text-[#73787a] dark:text-[#8ea5a0] leading-tight pl-5">
                    {item.lockedReason || "Terbuka otomatis setelah Proyek Item 2 diverifikasi melalui bukti foto aksi."}
                  </p>
                </div>
              );
            }

            // Default Course Module Card (matching code.html)
            return (
              <div
                key={item.id}
                className="rounded-xl bg-white dark:bg-[#101c1e] p-3 border border-[#496457]/30 dark:border-white/10 shadow-xs flex flex-col gap-1.5 transition-all hover:border-[#496457]/50"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <CheckCircle2 className="h-4 w-4 text-[#496457] dark:text-[#95d5b2] shrink-0" />
                    <span className="text-[12px] font-bold text-[#1c1c17] dark:text-[#e5ede9] truncate">
                      {item.title}
                    </span>
                  </div>
                  <span
                    className={`text-[9px] uppercase font-bold px-1.5 py-0.5 rounded shrink-0 ${
                      isCompleted ? "text-[#496457] dark:text-[#95d5b2] bg-[#cbead9]/60 dark:bg-[#2d6a4f]/30" : "text-[#424849] dark:text-[#8ea5a0] bg-[#f0eee6] dark:bg-white/06"
                    }`}
                  >
                    {item.badgeLabel || "Selesai 100%"}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[10px] text-[#424849] dark:text-[#8ea5a0] pl-6">
                  <span className="bg-[#f0eee6] dark:bg-[#18282c] px-1.5 py-0.5 rounded font-medium">
                    Teori &amp; Analogi (10 Menit)
                  </span>
                  {isCompleted ? (
                    <span className="text-[#496457] dark:text-[#95d5b2] font-semibold flex items-center gap-1">
                      Ingatan: 95% <span className="h-1.5 w-1.5 rounded-full bg-[#496457] dark:bg-[#52b788]" />
                    </span>
                  ) : (
                    <span className="text-[#73787a] dark:text-[#8ea5a0] font-medium flex items-center gap-1">
                      Belum Dipelajari <span className="h-1.5 w-1.5 rounded-full bg-[#73787a]/40" />
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});


