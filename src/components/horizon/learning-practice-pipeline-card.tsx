"use client";

import {
  CheckCircle2,
  Camera,
  Printer,
  Mic,
  CloudFog,
  Zap,
  Lock,
  GitBranch,
  MessageSquare,
} from "lucide-react";

interface PipelineCardProps {
  onAskSocraticWA?: () => void;
  onUploadProof?: () => void;
  onPrint?: () => void;
  onAudioAnswer?: () => void;
  onStartRecall?: () => void;
}

export function LearningPracticePipelineCard({
  onAskSocraticWA,
  onUploadProof,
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
        "Halo Socrates, saya siap diskusi webhook Next.js dan verifikasi arsitektur VPS."
      )}`;
      window.open(waUrl, "_blank");
    }
  };

  return (
    <div className="flex flex-col gap-3 h-full justify-between">
      {/* Pipeline Header */}
      <div className="flex items-center justify-between pb-1">
        <span className="text-[11px] uppercase tracking-wider text-[#496457] font-bold flex items-center gap-1.5">
          <GitBranch className="h-3.5 w-3.5 text-[#496457]" />
          <span>Alur Belajar &amp; Praktik Nyata</span>
        </span>
        <span className="text-[10px] text-[#424849] bg-[#f0eee6] px-2 py-0.5 rounded-full font-medium">
          Siklus Aktif 4-Modul
        </span>
      </div>

      {/* Item 1: Kursus Selesai */}
      <div className="rounded-xl bg-white p-3 border border-[#496457]/30 shadow-xs flex flex-col gap-1.5 transition-all hover:border-[#496457]/50">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <CheckCircle2 className="h-4 w-4 text-[#496457] shrink-0" />
            <span className="text-[12px] font-bold text-[#1c1c17] truncate">
              KURSUS: Konsep Webhook &amp; API Gateway
            </span>
          </div>
          <span className="text-[9px] uppercase font-bold text-[#496457] bg-[#cbead9]/60 px-1.5 py-0.5 rounded shrink-0">
            Selesai 100%
          </span>
        </div>
        <div className="flex items-center gap-2 text-[10px] text-[#424849] pl-5.5">
          <span className="bg-[#f0eee6] px-1.5 py-0.5 rounded font-medium">
            Teori &amp; Analogi (10 Menit)
          </span>
          <span className="text-[#496457] font-semibold flex items-center gap-1">
            Ingatan: 95%
            <span className="h-1.5 w-1.5 rounded-full bg-[#496457]" />
          </span>
        </div>
      </div>

      {/* Item 2: Proyek VPS Aktif (Hero Card) */}
      <div className="rounded-xl bg-white p-3 border-2 border-[#ffb59f] shadow-xs flex flex-col gap-2 relative overflow-hidden">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#69250f] animate-pulse shrink-0" />
              <span className="text-[13px] font-bold text-[#1c1c17] truncate">
                PROYEK: Deploy Webhook Next.js ke VPS 4GB
              </span>
            </div>
            <p className="text-[11px] text-[#424849] mt-1 leading-snug">
              Gunakan FastAPI dan Docker untuk menghubungkan Webhook Meta WA secara gratis.
            </p>
          </div>
          <span className="text-[9px] font-bold uppercase text-[#793019] bg-[#ffdbd0] px-2 py-0.5 rounded shrink-0">
            Sedang Dikerjakan
          </span>
        </div>

        {/* Implementation Progress Bar */}
        <div className="bg-[#f6f3ec] p-2 rounded-lg flex flex-col gap-1">
          <div className="flex justify-between items-baseline">
            <span className="text-[11px] text-[#1c1c17] font-medium">
              Progres Implementasi
            </span>
            <span className="text-[11px] font-bold text-[#69250f]">60%</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#e5e2db] overflow-hidden">
            <div
              className="h-full bg-[#69250f] rounded-full transition-all duration-500"
              style={{ width: "60%" }}
            />
          </div>
        </div>

        {/* 4 Action Buttons Grid (Strictly Zero Emoji Icons) */}
        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={handleWA}
            className="inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#16282d] text-white text-[10.5px] font-semibold hover:bg-[#2c3e43] active:bg-[#16282d] transition-all shadow-xs"
          >
            <MessageSquare className="h-3.5 w-3.5 text-[#cbead9] shrink-0" />
            <span>Chat WA Socratic</span>
          </button>

          <button
            type="button"
            onClick={onUploadProof}
            className="inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#496457] text-white text-[10.5px] font-semibold hover:bg-[#496457]/90 active:bg-[#324c40] transition-all shadow-xs"
          >
            <Camera className="h-3.5 w-3.5 text-white shrink-0" />
            <span>Unggah Bukti Nglakoni</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#f0eee6] text-[#1c1c17] text-[10px] font-medium hover:bg-[#ebe8e1] active:bg-[#e5e2db] transition-colors"
          >
            <Printer className="h-3.5 w-3.5 text-[#424849] shrink-0" />
            <span>Cetak Kartu Diskusi</span>
          </button>

          <button
            type="button"
            onClick={onAudioAnswer}
            className="inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#f0eee6] text-[#1c1c17] text-[10px] font-medium hover:bg-[#ebe8e1] active:bg-[#e5e2db] transition-colors"
          >
            <Mic className="h-3.5 w-3.5 text-[#424849] shrink-0" />
            <span>Jawab Suara (Groq)</span>
          </button>
        </div>
      </div>

      {/* Item 3: Review / Memory Fog Alert */}
      <div className="rounded-xl bg-[#ffdbd0]/25 p-2.5 border border-[#ffb59f]/60 shadow-xs flex flex-col gap-1.5">
        <div className="flex items-start justify-between gap-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <CloudFog className="h-4 w-4 text-[#793019] shrink-0" />
            <span className="text-[12px] font-bold text-[#1c1c17] truncate">
              REVIEW: Prisma Schema &amp; Vector RAG
            </span>
          </div>
          <span className="text-[9px] font-bold text-[#793019] bg-[#ffdbd0] px-1.5 py-0.5 rounded shrink-0">
            Retensi 45%
          </span>
        </div>
        <p className="text-[10.5px] text-[#424849] leading-tight pl-5.5">
          Grafik Ebbinghaus mendeteksi penurunan ingatan. Lakukan ulasan singkat sebelum sinapsis memudar.
        </p>
        <div className="flex justify-end pl-5.5 pt-0.5">
          <button
            type="button"
            onClick={onStartRecall}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#69250f] text-white text-[10.5px] font-semibold hover:opacity-90 active:opacity-100 transition-opacity shadow-xs"
          >
            <Zap className="h-3 w-3 text-[#ffb59f] shrink-0" />
            <span>Active Recall WA</span>
          </button>
        </div>
      </div>

      {/* Item 4: Kursus Terkunci */}
      <div className="rounded-xl bg-[#f6f3ec] p-2.5 border border-[#f0eee6] flex flex-col gap-1 opacity-75">
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-[#73787a] shrink-0" />
            <span className="text-[12px] font-semibold text-[#73787a]">
              KURSUS: Optimasi Vector RAG Supabase
            </span>
          </div>
          <span className="text-[9px] uppercase font-semibold text-[#73787a] bg-[#f0eee6] px-1.5 py-0.5 rounded">
            Terkunci
          </span>
        </div>
        <p className="text-[10px] text-[#73787a] leading-tight pl-5">
          Terbuka otomatis setelah Proyek Item 2 diverifikasi melalui bukti foto aksi.
        </p>
      </div>
    </div>
  );
}
