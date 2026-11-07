"use client";

import { useState } from "react";
import { BookOpen, X, Sparkles, Check, ChevronRight, Brain, Activity, Clock } from "lucide-react";

interface NeuroscienceArchiveModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface JournalArticle {
  id: string;
  category: string;
  readTime: string;
  title: string;
  summary: string;
  cognitiveMechanism: string;
  actionStep: string;
}

const ARTICLES: JournalArticle[] = [
  {
    id: "art-1",
    category: "Restorasi Otak",
    readTime: "4 mnt",
    title: "Kelelahan Kognitif & Gerakan Fisik Tanpa Layar",
    summary:
      "Aktivitas fisik intensitas rendah tanpa gawai selama 10-15 menit memulihkan sensitivitas reseptor dopamin dan menurunkan kelelahan korteks prefrontal.",
    cognitiveMechanism:
      "Default Mode Network (DMN) teraktivasi saat pikiran mengembara bebas di ruang terbuka, mempercepat sintesis dan konsolidasi memori bawah sadar.",
    actionStep:
      "Lakukan jeda jalan kaki 10 menit tanpa membuka ponsel di antara siklus fokus belajar berat.",
  },
  {
    id: "art-2",
    category: "Konsolidasi Sinapsis",
    readTime: "5 mnt",
    title: "Osilasi Gelombang Lambat & Sleep Spindles",
    summary:
      "Memori kerja jangka pendek di hipokampus ditransfer ke neokorteks jangka panjang terutama saat fase tidur non-REM (NREM tahap 3).",
    cognitiveMechanism:
      "Kopling gelombang lambat (<1 Hz) dengan sleep spindles (11-16 Hz) dan sharp-wave ripples menghasilkan replay informasi saraf berulang secara otomatis.",
    actionStep:
      "Pertahankan jam tidur konsisten minimal 7 jam untuk mengunci konsep kompleks yang dipelajari siang hari.",
  },
  {
    id: "art-3",
    category: "Ritme Biologis",
    readTime: "3 mnt",
    title: "Siklus Ultradia (Kapasitas Fokus 90 Menit)",
    summary:
      "Otak manusia tidak dirancang untuk konsentrasi linear tanpa henti. Energi kognitif berosilasi dalam gelombang 90-120 menit sepanjang hari.",
    cognitiveMechanism:
      "Setelah 90 menit fokus intensif, neurotransmiter asetilkolin dan norepinefrin menurun drastis, memicu fenomena 'brain fog'.",
    actionStep:
      "Terapkan ritme kerja Pomodoro 50/10 atau batas maksimal 90 menit sebelum beralih ke aktivitas relaksasi.",
  },
  {
    id: "art-4",
    category: "Plastisitas Saraf",
    readTime: "6 mnt",
    title: "Hukum Hebbian & Uji Ingat Spaced Retrieval",
    summary:
      "Prinsip 'neurons that fire together wire together' membuktikan bahwa proses memanggil kembali ingatan (retrieval) jauh lebih ampuh daripada membaca ulang catatan pasif.",
    cognitiveMechanism:
      "Friksi mental saat berusaha mengingat menginduksi pelepasan faktor neurotropik BDNF yang mempertebal selubung mielin akson.",
    actionStep:
      "Gunakan Zen Focus Active Recall pada konsep yang retensinya terdeteksi memudar di bawah 60%.",
  },
];

export function NeuroscienceArchiveModal({
  isOpen,
  onClose,
}: NeuroscienceArchiveModalProps) {
  const [selectedId, setSelectedId] = useState<string>("art-1");

  if (!isOpen) return null;

  const activeArticle = ARTICLES.find((a) => a.id === selectedId) || ARTICLES[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-stone-900/60 backdrop-blur-md transition-opacity duration-200"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-3xl rounded-2xl border border-[#e5e2db] bg-white shadow-2xl animate-in zoom-in-95 duration-200 flex flex-col max-h-[85vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#f0eee6] p-5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#cbead9] text-[#496457]">
              <Brain className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-[#16282d]">
                Arsip Eksplorasi Neurosains
              </h3>
              <p className="text-[11px] text-[#73787a]">
                Landasan Sains Kognitif untuk Kemandirian Belajar Bebas Distraksi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#73787a] hover:bg-[#f6f3ec] hover:text-[#16282d] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content Split: List on left, Detail on right */}
        <div className="grid grid-cols-1 md:grid-cols-12 flex-1 overflow-hidden">
          {/* Article List Sidebar */}
          <div className="md:col-span-5 border-r border-[#f0eee6] p-3 overflow-y-auto space-y-2 bg-[#fcf9f2]">
            <span className="text-[10px] font-bold text-[#73787a] uppercase tracking-wider px-2 block">
              Daftar Jurnal Pembelajaran
            </span>
            {ARTICLES.map((art) => {
              const isSelected = art.id === selectedId;
              return (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => setSelectedId(art.id)}
                  className={`w-full text-left p-3 rounded-xl transition-all cursor-pointer flex flex-col gap-1 border ${
                    isSelected
                      ? "bg-white border-[#496457]/40 shadow-xs"
                      : "bg-transparent border-transparent hover:bg-white/60 text-[#424849]"
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-semibold text-[#69250f] uppercase">
                      {art.category}
                    </span>
                    <span className="text-[#73787a] flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {art.readTime}
                    </span>
                  </div>
                  <h4 className="text-xs font-bold text-[#16282d] leading-snug">
                    {art.title}
                  </h4>
                </button>
              );
            })}
          </div>

          {/* Article Detail View */}
          <div className="md:col-span-7 p-6 overflow-y-auto flex flex-col gap-4 bg-white">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#ffdbd0] text-[#793019] text-[10px] font-bold uppercase">
                {activeArticle.category}
              </span>
              <span className="text-[11px] text-[#73787a]">
                Waktu Baca: {activeArticle.readTime}
              </span>
            </div>

            <h2 className="text-lg font-bold text-[#16282d] tracking-tight">
              {activeArticle.title}
            </h2>

            {/* Pillar 1: Core Finding */}
            <div className="rounded-xl border border-[#e5e2db] bg-[#f6f3ec]/50 p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#16282d]">
                <Activity className="h-3.5 w-3.5 text-[#496457]" />
                <span>1. Intisari Utama (Core Finding)</span>
              </div>
              <p className="text-xs text-[#424849] leading-relaxed">
                {activeArticle.summary}
              </p>
            </div>

            {/* Pillar 2: Cognitive Mechanism */}
            <div className="rounded-xl border border-[#e5e2db] bg-[#f6f3ec]/50 p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#16282d]">
                <Sparkles className="h-3.5 w-3.5 text-[#69250f]" />
                <span>2. Mekanisme Kognitif &amp; Saraf</span>
              </div>
              <p className="text-xs text-[#424849] leading-relaxed">
                {activeArticle.cognitiveMechanism}
              </p>
            </div>

            {/* Pillar 3: Nglakoni Action */}
            <div className="rounded-xl border border-[#afcdbd] bg-[#cbead9]/40 p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#496457]">
                <Check className="h-3.5 w-3.5" />
                <span>3. Aksi Nyata Hari Ini (Nglakoni)</span>
              </div>
              <p className="text-xs text-[#496457] leading-relaxed font-medium">
                {activeArticle.actionStep}
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end p-4 border-t border-[#f0eee6] bg-[#fcf9f2]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#16282d] text-white hover:bg-[#2c3e43] text-xs font-semibold shadow-xs transition-colors cursor-pointer"
          >
            Selesai Membaca
          </button>
        </div>
      </div>
    </div>
  );
}
