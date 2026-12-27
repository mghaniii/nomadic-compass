'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Sparkles,
  Brain,
  ArrowRight,
  ArrowLeft,
  Loader2,
  AlertCircle,
  HelpCircle,
  Check,
  Flame,
  Award,
  RotateCcw,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  PublicZenQuiz,
  PublicMcqReview,
  PublicEssayReview,
} from '@/lib/horizon/zen-quiz-types';
import type { SubtopicQuizUpdate } from '@/lib/horizon/active-recall-types';

interface QuizModalProps {
  isOpen: boolean;
  onClose: () => void;
  topicId?: string;
  topicTitle?: string;
  /** Soal yang sudah dibuat lewat tool chat — langsung dipakai tanpa GET ulang. */
  initialQuiz?: PublicZenQuiz | null;
  onCompleted?: (score: number, answer?: string, passed?: boolean) => void;
}

type QuizData = PublicZenQuiz;

interface SubmissionResult {
  passed: boolean;
  finalScore: number;
  mcqScore: number;
  mcqCorrectCount: number;
  totalMcqs: number;
  essayResult?: {
    score: number;
    feedback: string;
    keyStrengths: string[];
    suggestions: string;
    evaluationUnavailable?: boolean;
  };
  feedback: string;
  retentionEstimate: number;
  practiceOnly?: boolean;
  nglakoniVerified?: boolean;
  evaluationUnavailable?: boolean;
  persisted?: boolean;
  mcqReview?: PublicMcqReview[];
  essayReview?: PublicEssayReview;
  /** Update kartu Active Recall per subtopik hasil attempt ini (opsional). */
  subtopicUpdates?: SubtopicQuizUpdate[];
}

export function ZenFocusQuizModal({
  isOpen,
  onClose,
  topicId,
  topicTitle = 'Hukum Hebbian & Konsolidasi Sinapsis',
  initialQuiz,
  onCompleted,
}: QuizModalProps) {
  const [loading, setLoading] = useState(false);
  const [quizData, setQuizData] = useState<QuizData | null>(null);
  const [step, setStep] = useState<number>(0); // 0, 1, 2 = MCQ; 3 = Essay; 4 = Result
  const [selectedAnswers, setSelectedAnswers] = useState<number[]>([]);
  const [essayAnswer, setEssayAnswer] = useState('');
  const [evaluating, setEvaluating] = useState(false);
  const [result, setResult] = useState<SubmissionResult | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const applyQuizData = (data: QuizData) => {
    setQuizData(data);
    setSelectedAnswers(new Array(data.questions.mcqs.length).fill(-1));
    setEssayAnswer('');
    setResult(null);
    setStep(0);
    setFetchError(null);
    setLoading(false);
  };

  const loadQuiz = (force = false) => {
    setLoading(true);
    setFetchError(null);
    setResult(null);
    setStep(0);
    setSelectedAnswers([]);
    setEssayAnswer('');

    const effectiveTopicId = topicId || quizData?.topicId;
    const base = effectiveTopicId
      ? `/api/horizon/recall?topicId=${encodeURIComponent(effectiveTopicId)}`
      : '/api/horizon/recall';
    const sep = base.includes('?') ? '&' : '?';
    const url = force ? `${base}${sep}regenerate=true` : base;

    fetch(url)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.questions) {
          setQuizData(data);
          setSelectedAnswers(new Array(data.questions.mcqs.length).fill(-1));
        } else {
          setFetchError(data.error || 'Gagal memuat soal kuis');
        }
      })
      .catch((err) => {
        setFetchError(err.message || 'Koneksi terputus saat memuat kuis');
      })
      .finally(() => {
        setLoading(false);
      });
  };

  // Buka modal: pakai quiz dari chat bila ada (tanpa GET), atau fetch biasa.
  useEffect(() => {
    if (!isOpen) return;
    if (initialQuiz) {
      applyQuizData(initialQuiz);
      return;
    }
    loadQuiz(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialQuiz, topicId]);

  // Reset posisi scroll area konten setiap pindah soal / muat ulang kuis.
  useEffect(() => {
    if (contentRef.current) {
      contentRef.current.scrollTop = 0;
    }
  }, [step, quizData, loading, fetchError]);

  if (!isOpen) return null;

  const handleSelectOption = (optionIndex: number) => {
    const updated = [...selectedAnswers];
    updated[step] = optionIndex;
    setSelectedAnswers(updated);
  };

  const handleNext = () => {
    if (step < 3) {
      setStep((prev) => prev + 1);
    }
  };

  const handlePrev = () => {
    if (step > 0) {
      setStep((prev) => prev - 1);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!quizData) return;
    setEvaluating(true);

    try {
      const payload = {
        attemptToken: quizData.attemptToken,
        mcqAnswers: selectedAnswers,
        essayAnswer,
      };

      const res = await fetch('/api/horizon/recall', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (data.success) {
        setResult(data);
        setStep(4); // Move to Result screen
        if (onCompleted) {
          onCompleted(data.finalScore, essayAnswer, Boolean(data.passed));
        }
      } else {
        alert(data.error || 'Gagal mengevaluasi kuis. Silakan coba lagi.');
      }
    } catch (err: unknown) {
      alert(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat mengevaluasi jawaban.'
      );
    } finally {
      setEvaluating(false);
    }
  };

  const handleResetAndClose = () => {
    setQuizData(null);
    setSelectedAnswers([]);
    setEssayAnswer('');
    setResult(null);
    setStep(0);
    setFetchError(null);
    setLoading(false);
    onClose();
  };

  const currentMcq = quizData?.questions?.mcqs?.[step];
  const isMcqStep = step >= 0 && step < 3;
  const isEssayStep = step === 3;
  const isResultStep = step === 4;

  const canProceedCurrentStep = isMcqStep
    ? selectedAnswers[step] !== undefined && selectedAnswers[step] >= 0
    : isEssayStep
    ? essayAnswer.trim().length >= 15
    : true;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      {/* Calm Dim/Blur Backdrop (PRD §7.3) */}
      <div
        className="fixed inset-0 bg-[#16282d]/85 backdrop-blur-md transition-opacity duration-300"
        onClick={handleResetAndClose}
      />

      {/* Modal Dialog Card */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Kuis Zen Focus Active Recall"
        className="relative z-10 flex w-full max-w-2xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[85vh] flex-col overflow-hidden rounded-3xl border border-[#2d6a4f]/20 dark:border-white/10 bg-white dark:bg-[#101c1e] shadow-2xl animate-in zoom-in-95 duration-200 text-[#16282d] dark:text-[#e5ede9]"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#16282d]/08 dark:border-white/10 px-5 py-4 sm:px-7 sm:py-5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#2d6a4f]/10 dark:bg-[#2d6a4f]/20 text-[#2d6a4f] dark:text-[#95d5b2] border border-[#2d6a4f]/20 dark:border-[#2d6a4f]/40">
              <Brain className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-[10px] font-bold tracking-widest text-[#2d6a4f] dark:text-[#95d5b2] uppercase">
                  Modul 03 • Zen Focus Recall
                </span>
                <span className="inline-flex items-center px-1.5 py-0.2 rounded-full text-[9px] font-mono font-semibold bg-[#2d6a4f]/10 dark:bg-[#2d6a4f]/20 text-[#2d6a4f] dark:text-[#95d5b2]">
                  AI Evaluator
                </span>
              </div>
              <h3 className="truncate text-sm sm:text-base font-bold text-[#16282d] dark:text-[#e5ede9]">
                {quizData?.topicTitle || topicTitle}
              </h3>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => loadQuiz(true)}
              disabled={loading || evaluating}
              title="Acak / Buat Ulang Soal Baru (Bahasa Indonesia)"
              aria-label="Acak soal baru"
              className="flex items-center gap-1 px-2 py-1.5 sm:px-2.5 rounded-xl text-[11px] font-semibold text-[#2d6a4f] dark:text-[#95d5b2] bg-[#2d6a4f]/08 dark:bg-[#2d6a4f]/20 hover:bg-[#2d6a4f]/15 dark:hover:bg-[#2d6a4f]/30 disabled:opacity-40 transition-colors"
            >
              <RotateCcw className={cn('w-3 h-3', loading && 'animate-spin')} />
              <span className="hidden sm:inline">Acak Soal Baru</span>
            </button>
            <button
              type="button"
              onClick={handleResetAndClose}
              aria-label="Tutup kuis"
              className="shrink-0 rounded-full p-2 text-[#16282d]/40 dark:text-[#8ea5a0] hover:bg-[#16282d]/05 dark:hover:bg-[#152327] hover:text-[#16282d] dark:hover:text-[#e5ede9] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="flex-1 overflow-y-auto px-6 py-14 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#2d6a4f]/10 dark:bg-[#2d6a4f]/20 text-[#2d6a4f] dark:text-[#95d5b2] animate-spin">
              <Loader2 className="h-6 w-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-[#16282d] dark:text-[#e5ede9]">
                Sistem Meracik Soal Zen Focus...
              </h4>
              <p className="text-xs text-[#16282d]/60 dark:text-[#8ea5a0] mt-0.5">
                Memformulasikan 3 Soal Nalar Pilihan Ganda &amp; 1 Esai Reflektif dari Peta Belajar.
              </p>
            </div>
          </div>
        )}

        {/* Error State */}
        {!loading && fetchError && (
          <div className="flex-1 overflow-y-auto px-6 py-10 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/40">
              <AlertCircle className="h-6 w-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-rose-900 dark:text-rose-300">Gagal Mempersiapkan Kuis</h4>
              <p className="text-xs text-rose-700/80 dark:text-rose-400 mt-1 max-w-sm mx-auto">{fetchError}</p>
            </div>
            <button
              type="button"
              onClick={handleResetAndClose}
              className="px-4 py-2 rounded-xl bg-[#16282d] dark:bg-[#2d6a4f] text-white text-xs font-semibold cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Active Quiz Content */}
        {!loading && !fetchError && quizData && (
          <>
            <div
              ref={contentRef}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 space-y-5 sm:px-7 sm:py-6 sm:space-y-6"
            >
            {/* Step Navigation Pill Indicator */}
            {!isResultStep && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  {[0, 1, 2, 3].map((idx) => {
                    const isCurrent = idx === step;
                    const isAnswered =
                      idx < 3
                        ? selectedAnswers[idx] !== undefined && selectedAnswers[idx] >= 0
                        : essayAnswer.trim().length >= 15;

                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setStep(idx)}
                        className={cn(
                          'flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer',
                          isCurrent
                            ? 'bg-[#2d6a4f] text-white shadow-xs'
                            : isAnswered
                            ? 'bg-[#2d6a4f]/15 dark:bg-[#2d6a4f]/25 text-[#2d6a4f] dark:text-[#95d5b2] hover:bg-[#2d6a4f]/25'
                            : 'bg-[#16282d]/05 dark:bg-[#152327] text-[#16282d]/50 dark:text-[#8ea5a0] hover:bg-[#16282d]/10 dark:hover:bg-[#1a2d32]'
                        )}
                      >
                        {isAnswered && !isCurrent ? (
                          <Check className="w-3 h-3 text-[#2d6a4f] dark:text-[#95d5b2]" />
                        ) : (
                          <span>{idx + 1}</span>
                        )}
                        <span className="hidden sm:inline">
                          {idx < 3 ? 'MCQ' : 'Esai'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1 text-[11px] font-mono text-[#16282d]/60 dark:text-[#8ea5a0] font-semibold">
                  <Flame className="w-3.5 h-3.5 text-amber-500" />
                  <span>Target Lulus: &ge; 70%</span>
                </div>
              </div>
            )}

            {/* MCQ View (Step 0, 1, 2) */}
            {isMcqStep && currentMcq && (
              <div className="space-y-4 animate-in fade-in duration-200">
                {/* Question Box */}
                <div className="rounded-2xl border border-[#2d6a4f]/20 dark:border-white/10 bg-[#2d6a4f]/04 dark:bg-[#152327] p-4 sm:p-5">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#2d6a4f]/15 dark:bg-[#2d6a4f]/30 text-[#2d6a4f] dark:text-[#95d5b2]">
                      Soal 0{step + 1} dari 04 • Nalar Konseptual
                    </span>
                  </div>
                  <h4 className="text-sm sm:text-base font-semibold text-[#16282d] dark:text-[#e5ede9] leading-relaxed">
                    {currentMcq.question}
                  </h4>
                </div>

                {/* Options List */}
                <div className="space-y-2.5">
                  {currentMcq.options.map((option, optIdx) => {
                    const isSelected = selectedAnswers[step] === optIdx;
                    const letter = String.fromCharCode(65 + optIdx); // A, B, C, D

                    return (
                      <button
                        key={optIdx}
                        type="button"
                        onClick={() => handleSelectOption(optIdx)}
                        className={cn(
                          'w-full text-left p-3.5 rounded-2xl border transition-all duration-150 flex items-start gap-3 group cursor-pointer',
                          isSelected
                            ? 'bg-[#2d6a4f]/10 dark:bg-[#1b4332] border-[#2d6a4f] dark:border-[#52b788] shadow-xs ring-1 ring-[#2d6a4f]/30'
                            : 'bg-white dark:bg-[#142327] border-[#16282d]/10 dark:border-white/10 hover:border-[#2d6a4f]/40 dark:hover:border-[#52b788]/40 hover:bg-[#fcf9f2] dark:hover:bg-[#16282d]'
                        )}
                      >
                        <div
                          className={cn(
                            'w-7 h-7 rounded-xl flex items-center justify-center shrink-0 font-mono text-xs font-bold transition-colors',
                            isSelected
                              ? 'bg-[#2d6a4f] text-white'
                              : 'bg-[#16282d]/05 dark:bg-[#101c1e] text-[#16282d]/70 dark:text-[#8ea5a0] group-hover:bg-[#2d6a4f]/15 group-hover:text-[#2d6a4f] dark:group-hover:text-[#95d5b2]'
                          )}
                        >
                          {letter}
                        </div>
                        <span
                          className={cn(
                            'text-xs sm:text-sm font-medium leading-relaxed mt-0.5',
                            isSelected ? 'text-[#16282d] dark:text-[#e5ede9] font-semibold' : 'text-[#16282d]/80 dark:text-[#8ea5a0]'
                          )}
                        >
                          {option}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Scenario Essay View (Step 3) */}
            {isEssayStep && quizData?.questions?.essay && (
              <div className="space-y-4 animate-in fade-in duration-200">
                {/* Question Box */}
                <div className="rounded-2xl border border-[#2d6a4f]/20 dark:border-white/10 bg-[#2d6a4f]/04 dark:bg-[#152327] p-4 sm:p-5">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#2d6a4f]/15 dark:bg-[#2d6a4f]/30 text-[#2d6a4f] dark:text-[#95d5b2]">
                      Soal 04 dari 04 • Refleksi Skenario Sokratis
                    </span>
                  </div>
                  <h4 className="text-sm sm:text-base font-semibold text-[#16282d] dark:text-[#e5ede9] leading-relaxed">
                    {quizData.questions.essay.question}
                  </h4>
                  <div className="mt-2.5 pt-2.5 border-t border-[#2d6a4f]/15 dark:border-white/10 text-[11px] text-[#16282d]/70 dark:text-[#8ea5a0]">
                    <span className="font-semibold text-[#2d6a4f] dark:text-[#95d5b2]">Rubrik: </span>
                    {quizData.questions.essay.rubric}
                  </div>
                </div>

                {/* Text Area */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="essay-input"
                      className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]"
                    >
                      Uraikan Penalaran Mandiri Anda:
                    </label>
                    <span
                      className={cn(
                        'text-[10px] font-mono',
                        essayAnswer.trim().length >= 15
                          ? 'text-[#2d6a4f] dark:text-[#95d5b2] font-semibold'
                          : 'text-[#16282d]/40 dark:text-[#8ea5a0]/50'
                      )}
                    >
                      {essayAnswer.trim().length} karakter (min. 15)
                    </span>
                  </div>
                  <textarea
                    id="essay-input"
                    rows={5}
                    value={essayAnswer}
                    onChange={(e) => setEssayAnswer(e.target.value)}
                    placeholder="Tuliskan sintesis nalar Anda secara runut dengan kata-kata sendiri tanpa membuka catatan..."
                    className="w-full rounded-2xl border border-[#16282d]/15 dark:border-white/10 p-4 text-xs sm:text-sm text-[#16282d] dark:text-[#e5ede9] placeholder-[#16282d]/35 dark:placeholder-[#8ea5a0]/40 focus:border-[#2d6a4f] dark:focus:border-[#52b788] focus:outline-none focus:ring-1 focus:ring-[#2d6a4f] transition-all bg-white dark:bg-[#142327]"
                  />
                </div>
              </div>
            )}

            {/* Result View (Step 4) */}
            {isResultStep && result && (
              <div className="py-2 text-center space-y-5 animate-in zoom-in-95 duration-300">
                <div
                  className={cn(
                    'mx-auto flex h-16 w-16 items-center justify-center rounded-3xl border shadow-sm',
                    result.passed
                      ? 'bg-[#cbead9]/30 dark:bg-[#1b4332]/30 border-[#2d6a4f]/30 text-[#2d6a4f] dark:text-[#95d5b2]'
                      : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/40 text-amber-700 dark:text-amber-400'
                  )}
                >
                  {result.passed ? (
                    <Award className="h-8 w-8" />
                  ) : (
                    <HelpCircle className="h-8 w-8" />
                  )}
                </div>

                <div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-bold mb-2 bg-[#16282d]/05 dark:bg-[#152327] text-[#16282d] dark:text-[#e5ede9]">
                    Skor Akhir: {Math.round(result.finalScore * 100)}% •{' '}
                    {result.passed ? 'LULUS (>=70%)' : 'BELUM MEMENUHI KELULUSAN'}
                  </div>
                  <h4 className="text-lg font-bold text-[#16282d] dark:text-[#e5ede9]">
                    {result.passed
                      ? 'Retensi Terjaga & Memory Fog Dibersihkan!'
                      : 'Perlu Penguatan Nalar Tambahan'}
                  </h4>
                  <p className="mt-1 text-xs text-[#16282d]/70 dark:text-[#8ea5a0] max-w-md mx-auto leading-relaxed">
                    {result.passed
                      ? 'Penalaran Anda solid dan terintegrasi. Modul 03 (Ngroso) kini resmi selesai dan tercatat di Memory Vault.'
                      : result.practiceOnly && result.nglakoniVerified === false
                      ? 'Kuis tersimpan sebagai latihan. Selesaikan dulu Modul 02 (Nglakoni — karya fisik terverifikasi) sebelum Modul 03 (Ngroso) dapat disahkan.'
                      : result.practiceOnly
                      ? 'Ini kuis latihan saat layanan AI belum stabil. Hasil belum dihitung untuk kelulusan Modul 03; coba lagi saat AI tersedia.'
                      : result.evaluationUnavailable
                      ? 'Evaluasi esai belum dapat dilakukan karena layanan AI tidak tersedia. Skor esai dihitung 0 agar tidak memberi kelulusan palsu; silakan coba lagi.'
                      : 'Pemahaman konseptual atau elaborasi esai masih dapat ditingkatkan. Anda dapat meninjau kembali materi Sokratis dan mencoba lagi.'}
                  </p>
                </div>

                {/* Score Breakdown Cards */}
                <div className="grid grid-cols-2 gap-3 max-w-md mx-auto text-left">
                  <div className="p-3.5 rounded-2xl bg-[#fcf9f2] dark:bg-[#142327] border border-[#16282d]/08 dark:border-white/10 space-y-1">
                    <span className="text-[10px] font-bold text-[#16282d]/50 dark:text-[#8ea5a0] uppercase tracking-wider block">
                      Pilihan Ganda (60%)
                    </span>
                    <div className="text-base font-bold text-[#16282d] dark:text-[#e5ede9]">
                      {result.mcqCorrectCount} / {result.totalMcqs || 3} Soal Tepat
                    </div>
                    <span className="text-[11px] font-mono text-[#2d6a4f] dark:text-[#95d5b2] font-semibold">
                      Nilai: {Math.round(result.mcqScore * 100)}%
                    </span>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-[#fcf9f2] dark:bg-[#142327] border border-[#16282d]/08 dark:border-white/10 space-y-1">
                    <span className="text-[10px] font-bold text-[#16282d]/50 dark:text-[#8ea5a0] uppercase tracking-wider block">
                      Esai (40%)
                    </span>
                    <div className="text-base font-bold text-[#16282d] dark:text-[#e5ede9]">
                      {Math.round((result.essayResult?.score ?? 0) * 100)}% Evaluasi
                    </div>
                    <span className="text-[11px] font-mono text-[#2d6a4f] dark:text-[#95d5b2] font-semibold">
                      {result.passed ? 'Sintesis Kuat' : 'Perlu Detail'}
                    </span>
                  </div>
                </div>

                {/* Feedback Box */}
                <div className="rounded-2xl border border-[#2d6a4f]/20 dark:border-white/10 bg-[#2d6a4f]/05 dark:bg-[#152327] p-4 max-w-lg mx-auto text-left space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#2d6a4f] dark:text-[#95d5b2]">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Catatan Reflektif Pamong:</span>
                  </div>
                  <p className="text-xs text-[#16282d]/80 dark:text-[#e5ede9] leading-relaxed italic">
                    &ldquo;{result.feedback || result.essayResult?.feedback}&rdquo;
                  </p>
                  {result.essayResult?.keyStrengths && result.essayResult.keyStrengths.length > 0 && (
                    <div className="pt-2 border-t border-[#2d6a4f]/15 dark:border-white/10">
                      <span className="text-[10px] font-bold text-[#16282d]/60 dark:text-[#8ea5a0] uppercase tracking-wider block mb-1">
                        Kekuatan Nalar:
                      </span>
                      <ul className="text-[11px] text-[#16282d]/80 dark:text-[#e5ede9] space-y-0.5 list-disc list-inside">
                        {result.essayResult.keyStrengths.map((st, sIdx) => (
                          <li key={sIdx}>{st}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Review Jawaban Pilihan Ganda */}
                {result.mcqReview && result.mcqReview.length > 0 && (
                  <div className="max-w-lg mx-auto text-left space-y-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#2d6a4f] dark:text-[#95d5b2]">
                      <Brain className="w-3.5 h-3.5" />
                      <span>Review Jawaban Pilihan Ganda:</span>
                    </div>
                    {result.mcqReview.map((item, idx) => {
                      const statusLabel =
                        item.chosenIndex < 0
                          ? 'Kosong'
                          : item.isCorrect
                            ? 'Benar'
                            : 'Salah';
                      const statusClass =
                        item.chosenIndex < 0
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                          : item.isCorrect
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300';
                      return (
                        <div
                          key={item.itemId || idx}
                          className="rounded-2xl border border-[#16282d]/10 dark:border-white/10 bg-[#fcf9f2] dark:bg-[#142327] p-3.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-[11px] font-bold text-[#16282d] dark:text-[#e5ede9]">
                              Soal {idx + 1}: {item.question}
                            </span>
                            <span
                              className={cn(
                                'shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold',
                                statusClass
                              )}
                            >
                              {statusLabel}
                            </span>
                          </div>
                          <div className="space-y-1">
                            {item.options.map((opt, optIdx) => {
                              const isCorrectOpt = optIdx === item.correctIndex;
                              const isChosenOpt = optIdx === item.chosenIndex;
                              const letter = String.fromCharCode(65 + optIdx);
                              return (
                                <div
                                  key={optIdx}
                                  className={cn(
                                    'flex items-start gap-2 rounded-xl px-2.5 py-1.5 text-[11px] border',
                                    isCorrectOpt
                                      ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 font-semibold'
                                      : isChosenOpt
                                        ? 'border-rose-300 bg-rose-50/70 dark:border-rose-800 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
                                        : 'border-transparent bg-transparent text-[#16282d]/70 dark:text-[#8ea5a0]'
                                  )}
                                >
                                  <span className="font-mono font-bold shrink-0">
                                    {letter}.
                                  </span>
                                  <span className="flex-1">{opt}</span>
                                  {isCorrectOpt && (
                                    <span className="shrink-0 text-[9px] font-bold uppercase">
                                      Kunci
                                    </span>
                                  )}
                                  {isChosenOpt && !isCorrectOpt && (
                                    <span className="shrink-0 text-[9px] font-bold uppercase">
                                      Pilihanmu
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                          {item.chosenIndex < 0 && (
                            <p className="text-[10px] text-amber-700 dark:text-amber-300">
                              Tidak dijawab. Kunci: {String.fromCharCode(65 + item.correctIndex)}.
                            </p>
                          )}
                          {item.explanation && (
                            <p className="text-[11px] text-[#16282d]/75 dark:text-[#c8d6d1] leading-relaxed border-t border-[#16282d]/08 dark:border-white/10 pt-1.5">
                              <span className="font-semibold text-[#2d6a4f] dark:text-[#95d5b2]">
                                Penjelasan:{' '}
                              </span>
                              {item.explanation}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Review Esai */}
                {(result.essayReview || result.essayResult) && (
                  <div className="max-w-lg mx-auto text-left space-y-2.5 rounded-2xl border border-[#2d6a4f]/20 dark:border-white/10 bg-[#fcf9f2] dark:bg-[#142327] p-4">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#2d6a4f] dark:text-[#95d5b2]">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Review Jawaban Esai:</span>
                    </div>
                    {result.essayReview?.question && (
                      <p className="text-[11px] text-[#16282d]/70 dark:text-[#8ea5a0]">
                        <span className="font-semibold">Soal: </span>
                        {result.essayReview.question}
                      </p>
                    )}
                    {essayAnswer.trim().length > 0 && (
                      <div>
                        <span className="text-[10px] font-bold text-[#16282d]/60 dark:text-[#8ea5a0] uppercase tracking-wider block mb-1">
                          Jawabanmu:
                        </span>
                        <p className="text-[11px] text-[#16282d]/80 dark:text-[#e5ede9] leading-relaxed whitespace-pre-wrap">
                          {essayAnswer}
                        </p>
                      </div>
                    )}
                    <div>
                      <span className="text-[10px] font-bold text-[#16282d]/60 dark:text-[#8ea5a0] uppercase tracking-wider block mb-1">
                        Feedback:
                      </span>
                      <p className="text-[11px] text-[#16282d]/80 dark:text-[#e5ede9] leading-relaxed">
                        {result.essayReview?.feedback ||
                          result.essayResult?.feedback ||
                          result.feedback}
                      </p>
                    </div>
                    {((result.essayReview?.keyStrengths &&
                      result.essayReview.keyStrengths.length > 0) ||
                      (result.essayResult?.keyStrengths &&
                        result.essayResult.keyStrengths.length > 0)) && (
                      <div>
                        <span className="text-[10px] font-bold text-[#16282d]/60 dark:text-[#8ea5a0] uppercase tracking-wider block mb-1">
                          Kekuatan:
                        </span>
                        <ul className="text-[11px] text-[#16282d]/80 dark:text-[#e5ede9] space-y-0.5 list-disc list-inside">
                          {(result.essayReview?.keyStrengths &&
                          result.essayReview.keyStrengths.length > 0
                            ? result.essayReview.keyStrengths
                            : result.essayResult?.keyStrengths || []
                          ).map((st, sIdx) => (
                            <li key={sIdx}>{st}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {(result.essayReview?.suggestions ||
                      result.essayResult?.suggestions) && (
                      <div>
                        <span className="text-[10px] font-bold text-[#16282d]/60 dark:text-[#8ea5a0] uppercase tracking-wider block mb-1">
                          Saran Perbaikan:
                        </span>
                        <p className="text-[11px] text-[#16282d]/80 dark:text-[#e5ede9] leading-relaxed">
                          {result.essayReview?.suggestions ||
                            result.essayResult?.suggestions}
                        </p>
                      </div>
                    )}
                    {result.essayReview?.keyPoints &&
                      result.essayReview.keyPoints.length > 0 && (
                        <div>
                          <span className="text-[10px] font-bold text-[#16282d]/60 dark:text-[#8ea5a0] uppercase tracking-wider block mb-1">
                            Poin Kunci yang Seharusnya Muncul:
                          </span>
                          <ul className="text-[11px] text-[#16282d]/80 dark:text-[#e5ede9] space-y-0.5 list-disc list-inside">
                            {result.essayReview.keyPoints.map((kp, kIdx) => (
                              <li key={kIdx}>{kp}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                  </div>
                )}

                {/* Ringkasan update kartu Active Recall per subtopik */}
                {result.subtopicUpdates &&
                  result.subtopicUpdates.length > 0 && (
                    <div className="max-w-lg mx-auto text-left space-y-2 rounded-2xl border border-[#496457]/25 dark:border-white/10 bg-white dark:bg-[#101c1e] p-4">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#496457] dark:text-[#95d5b2]">
                        <Flame className="w-3.5 h-3.5" />
                        <span>Retensi Subtopik Terbarui:</span>
                      </div>
                      <p className="text-[10px] text-[#73787a] dark:text-[#8ea5a0]">
                        Hasil soal kuis ini memperbarui kartu Active Recall
                        subtopik terkait.
                      </p>
                      <div className="space-y-1.5">
                        {result.subtopicUpdates.map((sub, subIdx) => (
                          <div
                            key={`${sub.subtopic}-${subIdx}`}
                            className="flex items-center justify-between gap-2 rounded-xl border border-[#ebe8e1] dark:border-white/10 px-2.5 py-2 text-[11px]"
                          >
                            <span className="min-w-0 flex-1 truncate font-semibold text-[#16282d] dark:text-[#e5ede9]">
                              {sub.subtopic}
                            </span>
                            <span
                              className={cn(
                                'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold',
                                sub.statusCategory === 'preserved'
                                  ? 'bg-[#dcebe0] text-[#1d543c] dark:bg-[#1d3f35] dark:text-[#95d5b2]'
                                  : sub.statusCategory === 'memory_fog'
                                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
                                    : 'bg-[#f9efd8] text-[#8f5500] dark:bg-[#3d2c12] dark:text-[#fbbf24]'
                              )}
                            >
                              {sub.retentionPercent}%
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

              </div>
            )}
            </div>

            {/* Footer Navigation: MCQ & Essay */}
            {!isResultStep && (
              <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[#16282d]/08 dark:border-white/10 bg-white dark:bg-[#101c1e] px-5 py-3.5 sm:px-7">
                <button
                  type="button"
                  onClick={handlePrev}
                  disabled={step === 0 || evaluating}
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-[#16282d]/70 dark:text-[#8ea5a0] hover:bg-[#16282d]/05 dark:hover:bg-[#152327] disabled:opacity-30 transition-colors cursor-pointer sm:px-3.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Sebelumnya</span>
                </button>

                <div className="flex items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={handleResetAndClose}
                    className="hidden px-3.5 py-2 rounded-xl text-xs font-semibold text-[#16282d]/60 dark:text-[#8ea5a0] hover:bg-[#16282d]/05 dark:hover:bg-[#152327] transition-colors cursor-pointer sm:inline-flex"
                  >
                    Tunda
                  </button>

                  {isMcqStep ? (
                    <button
                      type="button"
                      onClick={handleNext}
                      disabled={!canProceedCurrentStep}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2d6a4f] hover:bg-[#1b4332] text-white text-xs font-semibold shadow-xs disabled:opacity-40 transition-all cursor-pointer sm:px-5"
                    >
                      <span>Lanjut</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSubmitQuiz}
                      disabled={!canProceedCurrentStep || evaluating}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#16282d] dark:bg-[#2d6a4f] hover:bg-[#233f47] dark:hover:bg-[#1b4332] text-[#fcf9f2] text-xs font-bold shadow-sm disabled:opacity-40 transition-all cursor-pointer sm:px-6"
                    >
                      {evaluating ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-[#95d5b2]" />
                          <span>AI Menilai Retensi...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4 text-[#95d5b2]" />
                          <span>Kirim &amp; Evaluasi Retensi</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Footer Actions: Result */}
            {isResultStep && result && (
              <div className="flex shrink-0 flex-wrap items-center justify-center gap-3 border-t border-[#16282d]/08 dark:border-white/10 bg-white dark:bg-[#101c1e] px-5 py-4 sm:px-7">
                {!result.passed && (
                  <button
                    type="button"
                    onClick={() => loadQuiz(false)}
                    className="px-5 py-2.5 rounded-xl border border-[#16282d]/20 dark:border-white/10 text-xs font-semibold text-[#16282d] dark:text-[#e5ede9] hover:bg-[#16282d]/05 dark:hover:bg-[#152327] transition-colors cursor-pointer"
                  >
                    Ulangi Kuis
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="px-7 py-2.5 rounded-xl bg-[#16282d] dark:bg-[#2d6a4f] hover:bg-[#233f47] dark:hover:bg-[#1b4332] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                >
                  Selesai &amp; Tutup Kuis
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
