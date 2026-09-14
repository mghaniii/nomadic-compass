"use client";

import { useState } from "react";
import { X, CheckCircle2, Sparkles, Upload, ArrowRight, Layers, MessageSquare } from "lucide-react";

interface ProofModalProps {
  isOpen: boolean;
  onClose: () => void;
  missionTitle?: string;
  onVerified?: () => void;
}

export function NglakoniProofModal({
  isOpen,
  onClose,
  missionTitle = "Mindmap Daur Ulang Dopamin & Kebiasaan Mikroskopis",
  onVerified,
}: ProofModalProps) {
  const [step, setStep] = useState<"upload" | "socratic" | "success">("upload");
  const [mediaUrl, setMediaUrl] = useState("https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c");
  const [learnerAnswer, setLearnerAnswer] = useState("");
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleUploadSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    // Simulates Layer 1 Vision Pre-Filter & Layer 2 Rubric Evaluation
    setTimeout(() => {
      setLoading(false);
      setStep("socratic");
    }, 600);
  };

  const handleSocraticSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!learnerAnswer.trim()) return;

    setLoading(true);
    // Simulates Layer 3 Socratic Cross-Examination verification
    setTimeout(() => {
      setLoading(false);
      setStep("success");
      if (onVerified) onVerified();
    }, 600);
  };

  const handleClose = () => {
    setStep("upload");
    setLearnerAnswer("");
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-stone-900/60 backdrop-blur-sm transition-opacity duration-200"
        onClick={handleClose}
      />

      {/* Modal Box */}
      <div className="relative z-10 w-full max-w-lg rounded-3xl border border-stone-200 bg-white p-6 sm:p-8 shadow-2xl animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between border-b border-stone-100 pb-3.5">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <span className="text-[11px] font-bold tracking-wider text-emerald-800 uppercase">
                Verifikasi 3-Layer Proof (Nglakoni)
              </span>
              <h3 className="text-xs font-semibold text-stone-900 truncate max-w-xs">{missionTitle}</h3>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="rounded-full p-1.5 text-stone-400 hover:bg-stone-100 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Step 1: Upload Proof Photo / Sketch */}
        {step === "upload" && (
          <form onSubmit={handleUploadSubmit} className="mt-5 space-y-4">
            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 text-xs text-stone-600 leading-relaxed">
              <span className="font-semibold text-stone-900 block mb-1">
                Instruksi Bukti Karya Nyata:
              </span>
              Unggah foto sketsa tangan, diagram alur, mindmap, atau bukti tindakan nyata Anda. AI akan memindai artefak visual menggunakan Layer 1 (Vision) & Layer 2 (Rubrik Semantik).
            </div>

            <div>
              <label htmlFor="media-url-input" className="block text-xs font-medium text-stone-700 mb-1">
                URL Gambar / Artefak Bukti Fisik:
              </label>
              <input
                id="media-url-input"
                type="text"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                placeholder="https://... (URL foto sketsa karya Anda)"
                className="w-full rounded-xl border border-stone-200 p-2.5 text-xs text-stone-800 focus:outline-none focus:ring-1 focus:ring-stone-800"
                required
              />
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={handleClose}
                className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-medium text-stone-600 hover:bg-stone-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E293B] hover:bg-stone-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors"
              >
                {loading ? "Memproses Vision..." : "Unggah & Pindai Bukti"}
              </button>
            </div>
          </form>
        )}

        {/* Step 2: Socratic Cross-Examination (Layer 3) */}
        {step === "socratic" && (
          <form onSubmit={handleSocraticSubmit} className="mt-5 space-y-4">
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4">
              <span className="text-[10px] font-bold text-sky-800 uppercase tracking-wider block mb-1">
                Layer 3: Uji Silang Sokratis Hermes
              </span>
              <p className="text-xs font-medium text-stone-800 leading-relaxed">
                &ldquo;Saya melihat diagram sirkuit dan nodus baseline reseptor pada sketsa Anda. Mengapa Anda menghubungkan cabang friksi belajar langsung ke pembentukan fokus tanpa melalui stimulasi instan?&rdquo;
              </p>
            </div>

            <div>
              <label htmlFor="socratic-answer-input" className="block text-xs font-medium text-stone-700 mb-1">
                Jawaban Konfirmasi Pemahaman Anda:
              </label>
              <textarea
                id="socratic-answer-input"
                rows={3}
                value={learnerAnswer}
                onChange={(e) => setLearnerAnswer(e.target.value)}
                placeholder="Jelaskan alasan di balik rancangan karya Anda untuk membuktikan pemahaman..."
                className="w-full rounded-xl border border-stone-200 p-3 text-xs text-stone-800 focus:outline-none focus:ring-1 focus:ring-stone-800"
                required
              />
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="submit"
                disabled={loading || !learnerAnswer.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E293B] hover:bg-stone-900 px-5 py-2 text-xs font-semibold text-white shadow-sm transition-colors disabled:opacity-50"
              >
                {loading ? "Memverifikasi..." : "Kirim Konfirmasi Sokratis"}
              </button>
            </div>
          </form>
        )}

        {/* Step 3: Success View */}
        {step === "success" && (
          <div className="mt-6 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600">
              <CheckCircle2 className="h-6 w-6" />
            </div>

            <div>
              <h4 className="text-base font-bold text-stone-900">
                Bukti Karya Nyata Terverifikasi! (3-Layer Proof)
              </h4>
              <p className="mt-1 text-xs text-stone-600 leading-relaxed">
                Karya fisik dan pemahaman Sokratis Anda telah lolos verifikasi komprehensif. Misi ini resmi dinyatakan tuntas di pipeline Nglakoni!
              </p>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="rounded-xl bg-[#1E293B] hover:bg-stone-900 px-6 py-2 text-xs font-semibold text-white shadow-sm transition-colors"
              >
                Selesai
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
