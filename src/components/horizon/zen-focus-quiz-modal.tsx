"use client";

import { useState } from "react";
import { X, Zap, CheckCircle2, Sparkles, Brain, ArrowRight } from "lucide-react";

interface QuizModalProps {
  isOpen: boolean;
  onClose: () => void;
  topicTitle?: string;
  onCompleted?: (score: number, answer?: string) => void;
}

export function ZenFocusQuizModal({
  isOpen,
  onClose,
  topicTitle = "Hukum Hebbian & Konsolidasi Sinapsis",
  onCompleted,
}: QuizModalProps) {
  const [answer, setAnswer] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [evaluating, setEvaluating] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const userTypedText = answer.trim();
    if (!userTypedText) return;

    // Kirimkan teks nalar riil pengguna seketika ke handler
    if (onCompleted) {
      onCompleted(0.9, userTypedText);
    }

    setEvaluating(true);
    setTimeout(() => {
      setEvaluating(false);
      setSubmitted(true);
    }, 600);
  };

  const handleReset = () => {
    setAnswer("");
    setSubmitted(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Dim / Blur Calm Backdrop (PRD §7.3) */}
      <div
        className="fixed inset-0 bg-stone-900/60 backdrop-blur-md transition-opacity duration-200"
        onClick={handleReset}
      />

      {/* Modal Card */}
      <div className="relative z-10 w-full max-w-xl rounded-3xl border border-stone-200 bg-white p-6 sm:p-8 shadow-2xl animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-100 pb-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600 border border-amber-200/60">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <span className="text-[11px] font-bold tracking-wider text-amber-700 uppercase">
                Zen Focus Active Recall
              </span>
              <h3 className="text-sm font-semibold text-stone-900">{topicTitle}</h3>
            </div>
          </div>

          <button
            type="button"
            onClick={handleReset}
            className="rounded-full p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!submitted ? (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {/* Prompt Question */}
            <div className="rounded-2xl border border-stone-200/80 bg-stone-50/70 p-4">
              <span className="block text-xs font-semibold text-stone-500 mb-1">
                Pertanyaan Pemantik Hermes:
              </span>
              <p className="text-sm font-medium text-stone-800 leading-relaxed">
                &ldquo;Bagaimana prinsip &lsquo;neurons that fire together wire together&rsquo; menjelaskan pentingnya melakukan spaced retrieval saat memori mulai memudar?&rdquo;
              </p>
            </div>

            {/* Answer Text Area */}
            <div>
              <label htmlFor="answer-input" className="block text-xs font-medium text-stone-700 mb-1.5">
                Konstruksi Jawaban Anda (Eksplorasi Mandiri):
              </label>
              <textarea
                id="answer-input"
                rows={4}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="Tuliskan pemahaman Anda dengan kata-kata sendiri tanpa membuka catatan..."
                className="w-full rounded-xl border border-stone-200 p-3.5 text-sm text-stone-800 placeholder-stone-400 focus:border-stone-800 focus:outline-none focus:ring-1 focus:ring-stone-800 transition-colors"
                required
              />
            </div>

            {/* Memory Fog Indicator */}
            <div className="flex items-center justify-between text-xs text-stone-500 pt-1">
              <span className="flex items-center gap-1.5 text-rose-600 font-medium">
                <span className="h-2 w-2 rounded-full bg-rose-500" />
                Status: Memudar (R: 38% &lt; 60%)
              </span>
              <span>Target Stabilitas: +2.2x jam</span>
            </div>

            {/* Submit Button */}
            <div className="pt-2 flex justify-end gap-3">
              <button
                type="button"
                onClick={handleReset}
                className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-50 transition-colors"
              >
                Tunda Sesi
              </button>
              <button
                type="submit"
                disabled={evaluating || !answer.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1E293B] hover:bg-stone-900 active:bg-black px-5 py-2 text-xs font-semibold text-white shadow-sm transition-colors duration-150 disabled:opacity-50"
              >
                {evaluating ? (
                  <span>Mengevaluasi Retensi...</span>
                ) : (
                  <>
                    <span>Uji Pemahaman</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          /* Result Feedback View */
          <div className="mt-6 text-center space-y-4 animate-in fade-in duration-300">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600">
              <CheckCircle2 className="h-7 w-7" />
            </div>

            <div>
              <h4 className="text-base font-bold text-stone-900">
                Stabilitas Memori Berhasil Ditingkatkan!
              </h4>
              <p className="mt-1 text-xs text-stone-600 max-w-md mx-auto leading-relaxed">
                Jawaban Anda menunjukkan pemahaman kuat atas penguatan sinapsis. Retensi konsep kini kembali ke status <strong className="text-emerald-700">Terjaga (92%)</strong>.
              </p>
            </div>

            <div className="rounded-xl border border-stone-100 bg-stone-50 p-3.5 max-w-sm mx-auto text-xs text-stone-700 text-left">
              <span className="font-semibold text-stone-900 block mb-1">
                Catatan Reflektif Hermes:
              </span>
              <p className="text-[11px] text-stone-600">
                Pengulangan aktif memaksa otak mengaktifkan jalur sinaps yang sama, mempertebal myelin pada sirkuit memori.
              </p>
            </div>

            <div className="pt-3">
              <button
                type="button"
                onClick={handleReset}
                className="rounded-xl bg-[#1E293B] hover:bg-stone-900 px-6 py-2 text-xs font-semibold text-white shadow-sm transition-colors"
              >
                Kembali ke Dashboard
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
