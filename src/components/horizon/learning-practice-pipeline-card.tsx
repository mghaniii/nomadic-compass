"use client";

import { memo } from "react";
import Link from "next/link";
import {
  Camera,
  Mic,
  GitBranch,
  MessageSquare,
  Compass,
  ArrowRight,
  Lock,
} from "lucide-react";
import type { LearningPipelineModule } from "@/lib/horizon/types";

interface PipelineCardProps {
  pipeline?: LearningPipelineModule[];
  isReadyForAction?: boolean;
  onAskSocraticWA?: () => void;
  onUploadProof?: () => void;
  onAudioAnswer?: () => void;
}

export const LearningPracticePipelineCard = memo(function LearningPracticePipelineCard({
  pipeline = [],
  isReadyForAction = true,
  onAskSocraticWA,
  onUploadProof,
  onAudioAnswer,
}: PipelineCardProps) {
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

  const heroIndex = pipeline.findIndex(
    (m) => m.moduleType === "project" || m.moduleType === "course"
  );
  const hero = heroIndex >= 0 ? pipeline[heroIndex] : pipeline[0];
  const sprintLabel = `SPRINT #${String(Math.max(heroIndex, 0) + 1).padStart(2, "0")} • JALUR UTAMA`;

  // Modul review (Active Recall WA) sengaja tidak ditampilkan di kartu ini;
  // sisanya (locked/course) tetap dirender kompak di bawah.
  const others = hasItems
    ? pipeline.filter((m, idx) => idx !== heroIndex && m.moduleType !== "review")
    : [];

  return (
    <div className="flex h-full flex-col justify-between gap-5 rounded-2xl border border-[#e5e2db] bg-white p-6 transition-colors dark:border-white/10 dark:bg-[#101c1e]">
      {!hasItems ? (
        /* Clean Left-Aligned Zero-State Card */
        <div className="flex h-full flex-col justify-between gap-5">
          <div className="flex flex-col gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#73787a] dark:text-[#8ea5a0]">
              Misi Praktik
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#dcebe0] text-[#1d543c] dark:bg-[#1d3f35] dark:text-[#95d5b2]">
              <Compass className="h-4.5 w-4.5" />
            </div>
            <div className="flex flex-col gap-1.5">
              <h3 className="text-[18px] font-bold tracking-[-0.01em] text-[#16282d] dark:text-[#f2f7f5]">
                Belum ada misi praktik aktif
              </h3>
              <p className="max-w-md text-xs sm:text-[13px] leading-relaxed text-[#64748b] dark:text-[#8ea5a0]">
                Rancang atau bagi materi belajar menjadi modul di Peta Langkah Belajar untuk memulai misi.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Link
              href="/learning-paths"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2d6a4f]/25 bg-[#f0f7f2] px-3.5 py-2 text-xs font-semibold text-[#1d543c] transition-colors hover:bg-[#dcebe0] dark:border-[#52b788]/30 dark:bg-[#19332c] dark:text-[#95d5b2] dark:hover:bg-[#22443b]"
            >
              <span>Rancang di Peta Langkah</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={handleWA}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#e5e2db] bg-white px-3.5 py-2 text-xs font-semibold text-[#16282d] transition-colors hover:bg-[#f6f3ec] dark:border-white/15 dark:bg-[#142326] dark:text-[#e5ede9] dark:hover:bg-[#1c2f34]"
            >
              <MessageSquare className="h-3.5 w-3.5 text-[#2d6a4f] dark:text-[#95d5b2]" />
              <span>Chat WA Sokratis</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Sprint Header: eyebrow + judul modul */}
          <div className="flex items-start justify-between gap-3 border-b border-[#F5F5F4] pb-3 dark:border-white/10">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wide text-[#64748B] dark:text-[#8ea5a0]">
                <GitBranch className="h-3 w-3 shrink-0" />
                <span>{sprintLabel}</span>
              </div>
              <h3 className="mt-1.5 line-clamp-2 text-[16px] font-extrabold leading-tight text-[#16282D] dark:text-[#e5ede9]">
                {hero?.title || "Modul Belajar Utama"}
              </h3>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#496457] dark:text-[#95d5b2]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981] animate-pulse" />
              {isReadyForAction ? "Siap Aksi" : "Perlu Refleksi"}
            </span>
          </div>

          {/* Deskripsi naratif */}
          <p className="text-[12px] leading-relaxed text-[#57534E] dark:text-[#8ea5a0]">
            {hero?.metaText || "Misi pembelajaran aktif. Selesaikan aksi nyata dan buktikan secara fisik."}
          </p>

          {/* Big Progress Indicator */}
          <div className="flex flex-col gap-2 rounded-2xl border border-[#E7E5E4] bg-[#F6F3EC] p-4 dark:border-white/10 dark:bg-[#152327]">
            <div className="flex items-baseline justify-between text-[11px] font-semibold text-[#44403C] dark:text-[#cbd5d1]">
              <span>Progres Belajar</span>
              <span className="font-mono text-[#16282D] dark:text-[#e5ede9]">
                {hero?.progressPercent ?? 0}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#E7E5E4] dark:bg-white/10">
              <div
                className="h-full rounded-full bg-[#16282D] transition-all duration-500 dark:bg-[#95d5b2]"
                style={{ width: `${hero?.progressPercent ?? 0}%` }}
              />
            </div>
            <div className="flex items-baseline justify-between text-[10px] font-medium text-[#6B625D] dark:text-[#8ea5a0]">
              <span className="truncate">{hero?.badgeLabel || "Sedang Berjalan"}</span>
              <span className="shrink-0">{pipeline.length} Modul</span>
            </div>
          </div>

          {/* Prasyarat refleksi sengaja disembunyikan: layar Refleksi Batin dinonaktifkan sementara */}

          {/* Action Footer: pill sesuai desain FigCraft */}
          <div className="flex flex-wrap items-center gap-2.5 border-t border-[#F5F5F4] pt-4 dark:border-white/10">
            <button
              type="button"
              onClick={handleWA}
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#16282D] px-4 py-2.5 text-[12px] font-bold text-white transition-all hover:opacity-90 active:scale-[0.99] cursor-pointer"
            >
              <MessageSquare className="h-3.5 w-3.5 shrink-0" />
              <span>Dialog Sokratis (AI)</span>
            </button>

            <button
              type="button"
              onClick={onUploadProof}
              title="Unggah Bukti Nglakoni"
              className="inline-flex shrink-0 items-center gap-2 rounded-full border border-[#E4DFD5] bg-white px-4 py-2.5 text-[12px] font-bold text-[#16282D] transition-all hover:bg-[#F6F3EC] dark:border-white/15 dark:bg-transparent dark:text-[#e5ede9] dark:hover:bg-white/5 cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5 shrink-0" />
              <span>Bukti Aksi Nyata</span>
            </button>

            <button
              type="button"
              onClick={onAudioAnswer}
              disabled
              title="Fitur jawaban suara akan segera hadir"
              className="inline-flex shrink-0 cursor-not-allowed items-center gap-2 rounded-full border border-[#E4DFD5] bg-white px-4 py-2.5 text-[12px] font-bold text-[#6B625D] opacity-70 dark:border-white/15 dark:bg-transparent dark:text-[#8ea5a0]"
            >
              <Mic className="h-3.5 w-3.5 shrink-0" />
              <span>Jawab Suara</span>
              <span className="rounded bg-[#EFECE3] px-1 text-[9px] font-semibold uppercase dark:bg-white/10">
                Segera
              </span>
            </button>
          </div>

          {/* Modul lainnya kompak (locked / course) */}
          {others.length > 0 && (
            <div className="flex flex-col gap-2.5">
              {others.map((item) => {
                if (item.moduleType === "locked" || item.badgeVariant === "muted") {
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col gap-1 rounded-xl border border-[#E4DFD5] bg-[#F6F3EC] p-2.5 opacity-75 transition-colors dark:border-white/10 dark:bg-[#152327]"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <Lock className="h-3.5 w-3.5 shrink-0 text-[#73787a] dark:text-[#8ea5a0]" />
                          <span className="truncate text-[12px] font-semibold text-[#73787a] dark:text-[#8ea5a0]">
                            {item.title}
                          </span>
                        </div>
                        <span className="flex shrink-0 items-center gap-1 rounded bg-[#EFECE3] px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[#73787a] dark:bg-white/10 dark:text-[#8ea5a0]">
                          <Lock className="h-2.5 w-2.5" />
                          Terkunci
                        </span>
                      </div>
                      <p className="pl-5 text-[10px] leading-tight text-[#73787a] dark:text-[#8ea5a0]">
                        {item.lockedReason || "Terbuka otomatis setelah prasyarat diverifikasi."}
                      </p>
                    </div>
                  );
                }

                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-1.5 rounded-xl border border-[#E4DFD5] bg-white p-3 transition-all hover:border-[#496457]/50 dark:border-white/10 dark:bg-[#101c1e]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 items-center gap-1.5 truncate text-[12px] font-bold text-[#1c1c17] dark:text-[#e5ede9]">
                        {item.title}
                      </span>
                      <span className="shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#44403C] bg-[#EFECE3] dark:bg-white/10 dark:text-[#cbd5d1]">
                        {item.badgeLabel || "Modul"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 pl-0.5 text-[10px] text-[#6B625D] dark:text-[#8ea5a0]">
                      <span className="rounded bg-[#EFECE3] px-1.5 py-0.5 font-medium dark:bg-white/10">
                        {item.metaText ? "Teori & Praktik" : "Modul Pendukung"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
});
