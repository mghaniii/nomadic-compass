'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  X,
  Sparkles,
  Brain,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Clock,
  ArrowRight,
  RotateCcw,
  Lightbulb,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  ActiveRecallCardPublic,
  ActiveRecallCounts,
  ActiveRecallEvaluation,
} from '@/lib/horizon/active-recall-types';

interface ActiveRecallModalProps {
  isOpen: boolean;
  onClose: () => void;
  topicId?: string;
  topicTitle?: string;
  onCompleted?: () => void;
}

const MIN_ANSWER_LENGTH = 20;

function formatDue(value: string | null): string {
  if (!value) return 'Belum dijadwalkan';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Belum dijadwalkan';
  return date.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusBadge(card: ActiveRecallCardPublic) {
  if (card.statusCategory === 'preserved') {
    return {
      label: 'Terjaga kuat',
      className:
        'bg-[#dcebe0] text-[#1d543c] dark:bg-[#1d3f35] dark:text-[#95d5b2]',
    };
  }
  if (card.statusCategory === 'memory_fog') {
    return {
      label: 'Memory Fog',
      className:
        'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200',
    };
  }
  return {
    label: 'Memudar',
    className:
      'bg-[#f9efd8] text-[#8f5500] dark:bg-[#3d2c12] dark:text-[#fbbf24]',
  };
}

function computeCounts(cards: ActiveRecallCardPublic[]): ActiveRecallCounts {
  const preserved = cards.filter((card) => card.isPreserved).length;
  const due = cards.filter((card) => card.isDue).length;
  return {
    total: cards.length,
    preserved,
    fading: cards.length - preserved,
    due,
  };
}

export function ActiveRecallModal({
  isOpen,
  onClose,
  topicId,
  topicTitle,
  onCompleted,
}: ActiveRecallModalProps) {
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [resolvedTopicTitle, setResolvedTopicTitle] = useState<string | null>(
    null
  );
  const [cards, setCards] = useState<ActiveRecallCardPublic[]>([]);
  const [counts, setCounts] = useState<ActiveRecallCounts>({
    total: 0,
    preserved: 0,
    fading: 0,
    due: 0,
  });

  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [answer, setAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [evaluation, setEvaluation] = useState<ActiveRecallEvaluation | null>(
    null
  );
  const [reviewedCard, setReviewedCard] =
    useState<ActiveRecallCardPublic | null>(null);
  const [hasReviewed, setHasReviewed] = useState(false);

  const loadCards = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setSubmitError(null);
    setEvaluation(null);
    setReviewedCard(null);
    setAnswer('');
    try {
      const base = topicId
        ? `/api/horizon/recall/active?topicId=${encodeURIComponent(topicId)}`
        : '/api/horizon/recall/active';
      const res = await fetch(base, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setLoadError(
          typeof json?.error === 'string'
            ? json.error
            : 'Gagal memuat kartu Active Recall.'
        );
        setCards([]);
        setCounts({ total: 0, preserved: 0, fading: 0, due: 0 });
        return;
      }
      const nextCards: ActiveRecallCardPublic[] = Array.isArray(json.cards)
        ? json.cards
        : [];
      setCards(nextCards);
      setCounts(
        json.counts && typeof json.counts.total === 'number'
          ? json.counts
          : computeCounts(nextCards)
      );
      setResolvedTopicTitle(
        typeof json.topicTitle === 'string' ? json.topicTitle : null
      );
      setSelectedCardId((prev) =>
        prev && nextCards.some((card) => card.id === prev)
          ? prev
          : nextCards[0]?.id ?? null
      );
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Koneksi terputus saat memuat kartu Active Recall.'
      );
    } finally {
      setLoading(false);
    }
  }, [topicId]);

  useEffect(() => {
    if (!isOpen) return;
    setHasReviewed(false);
    void loadCards();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, topicId]);

  const selectedCard = useMemo(
    () => cards.find((card) => card.id === selectedCardId) ?? null,
    [cards, selectedCardId]
  );

  const handleSelectCard = (card: ActiveRecallCardPublic) => {
    if (submitting) return;
    setSelectedCardId(card.id);
    setAnswer('');
    setEvaluation(null);
    setReviewedCard(null);
    setSubmitError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCard || submitting) return;
    const trimmed = answer.trim();
    if (trimmed.length < MIN_ANSWER_LENGTH) {
      setSubmitError(
        `Jawaban minimal ${MIN_ANSWER_LENGTH} karakter agar bisa dinilai.`
      );
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    setEvaluation(null);
    setReviewedCard(null);
    try {
      const res = await fetch('/api/horizon/recall/active', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardId: selectedCard.id, answer: trimmed }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setSubmitError(
          typeof json?.error === 'string'
            ? json.error
            : 'Gagal menilai jawaban Active Recall.'
        );
        return;
      }

      const updatedCard = json.card as ActiveRecallCardPublic;
      const nextCards = cards
        .map((card) => (card.id === updatedCard.id ? updatedCard : card))
        .sort(
          (a, b) =>
            Number(b.isDue) - Number(a.isDue) ||
            a.retention - b.retention ||
            a.subtopic.localeCompare(b.subtopic)
        );
      const nextCounts = computeCounts(nextCards);
      setCards(nextCards);
      setCounts(nextCounts);
      setReviewedCard(updatedCard);
      setEvaluation(json.evaluation as ActiveRecallEvaluation);
      setHasReviewed(true);
      onCompleted?.();
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Koneksi terputus saat mengirim jawaban.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    if (hasReviewed) onCompleted?.();
    onClose();
  };

  if (!isOpen) return null;

  const displayTitle = topicTitle || resolvedTopicTitle || 'Topik Aktif';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c1416]/60 p-3 sm:p-6 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Active Recall per Subtopik"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#e5e2db] bg-[#fcf9f2] shadow-2xl dark:border-white/10 dark:bg-[#0c1416]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#ebe8e1] bg-white px-5 py-4 dark:border-white/10 dark:bg-[#101c1e]">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#16282d] text-white dark:bg-[#2d6a4f]">
              <Brain className="h-5 w-5 text-[#95d5b2]" />
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#73787a] dark:text-[#8ea5a0]">
                Latihan Memori per Subtopik
              </span>
              <h2 className="text-lg font-bold tracking-tight text-[#16282d] dark:text-[#f2f7f5]">
                Active Recall Subtopik
              </h2>
              <p className="text-xs text-[#64748b] dark:text-[#8ea5a0]">
                {displayTitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Tutup Active Recall"
            className="rounded-lg p-1.5 text-[#73787a] transition-colors hover:bg-[#f6f3ec] hover:text-[#16282d] dark:text-[#8ea5a0] dark:hover:bg-[#152327] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Counts */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#ebe8e1] bg-[#fcf9f2] px-5 py-3 text-[11px] dark:border-white/10 dark:bg-[#0e181a]">
          <span className="rounded-full bg-[#e8efe9] px-2.5 py-1 font-semibold text-[#2d6a4f] dark:bg-[#1d3f35] dark:text-[#95d5b2]">
            {counts.total} kartu subtopik
          </span>
          <span className="rounded-full bg-[#f6f3ec] px-2.5 py-1 font-semibold text-[#424849] dark:bg-[#152327] dark:text-[#c8d6d1]">
            Terjaga kuat: {counts.preserved}
          </span>
          <span className="rounded-full bg-[#f6f3ec] px-2.5 py-1 font-semibold text-[#424849] dark:bg-[#152327] dark:text-[#c8d6d1]">
            Memudar: {counts.fading}
          </span>
          <span className="rounded-full bg-[#fdf2e9] px-2.5 py-1 font-semibold text-[#793019] dark:bg-[#422218]/60 dark:text-[#ee8b6d]">
            Due review: {counts.due}
          </span>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
          {/* Card list */}
          <div className="max-h-48 overflow-y-auto border-b border-[#ebe8e1] bg-white p-3 md:max-h-none md:border-b-0 md:border-r dark:border-white/10 dark:bg-[#101c1e]">
            {loading ? (
              <div className="flex items-center gap-2 p-3 text-xs text-[#73787a] dark:text-[#8ea5a0]">
                <Loader2 className="h-4 w-4 animate-spin" />
                Memuat kartu subtopik…
              </div>
            ) : loadError ? (
              <div className="space-y-2 p-2 text-xs text-rose-700 dark:text-rose-300">
                <p>{loadError}</p>
                <button
                  type="button"
                  onClick={() => void loadCards()}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2 py-1 text-[11px] font-semibold"
                >
                  <RotateCcw className="h-3 w-3" /> Coba lagi
                </button>
              </div>
            ) : cards.length === 0 ? (
              <p className="p-3 text-xs text-[#73787a] dark:text-[#8ea5a0]">
                Belum ada subtopik pada topik ini.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {cards.map((card) => {
                  const badge = statusBadge(card);
                  const active = card.id === selectedCardId;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => handleSelectCard(card)}
                      className={cn(
                        'rounded-xl border p-2.5 text-left transition-colors',
                        active
                          ? 'border-[#2d6a4f] bg-[#f0f7f2] dark:border-[#52b788] dark:bg-[#152c26]'
                          : 'border-[#ebe8e1] bg-[#fcf9f2] hover:bg-[#f6f3ec] dark:border-white/10 dark:bg-[#142327] dark:hover:bg-[#1a2d32]'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold leading-snug text-[#16282d] dark:text-[#e5ede9]">
                          {card.subtopic}
                        </span>
                        <span
                          className={cn(
                            'shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold',
                            badge.className
                          )}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#73787a] dark:text-[#8ea5a0]">
                        <span className="font-semibold tabular-nums">
                          Retensi {card.retentionPercent}%
                        </span>
                        {card.isDue && (
                          <span className="font-semibold text-[#793019] dark:text-[#ee8b6d]">
                            Due
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Review panel */}
          <div className="overflow-y-auto p-5">
            {selectedCard ? (
              <div className="flex flex-col gap-4">
                <div className="rounded-xl border border-[#ebe8e1] bg-white p-4 dark:border-white/10 dark:bg-[#101c1e]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#e8efe9] px-2.5 py-1 text-[10px] font-bold text-[#2d6a4f] dark:bg-[#1d3f35] dark:text-[#95d5b2]">
                      {selectedCard.subtopic}
                    </span>
                    <span className="text-[10px] text-[#73787a] dark:text-[#8ea5a0]">
                      Retensi saat ini {selectedCard.retentionPercent}% ·
                      Stabilitas {Math.round(selectedCard.stabilityHours)} jam
                    </span>
                  </div>
                  <p className="mt-3 text-sm font-semibold leading-relaxed text-[#16282d] dark:text-[#e5ede9]">
                    {selectedCard.prompt}
                  </p>
                  <p className="mt-2 text-[11px] leading-relaxed text-[#64748b] dark:text-[#8ea5a0]">
                    Tuliskan penjelasan dengan bahasamu sendiri tanpa melihat
                    catatan. Hermes menilai pemahaman konseptualmu secara
                    langsung.
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col gap-3">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#73787a] dark:text-[#8ea5a0]">
                      Jawabanmu
                    </span>
                    <textarea
                      value={answer}
                      onChange={(e) => {
                        setAnswer(e.target.value);
                        if (submitError) setSubmitError(null);
                      }}
                      rows={5}
                      maxLength={4000}
                      placeholder="Jelaskan konsep ini dengan kata-katamu sendiri..."
                      disabled={submitting}
                      className="w-full resize-y rounded-xl border border-[#d9d5cc] bg-white px-3.5 py-3 text-xs leading-relaxed text-[#16282d] outline-none transition-colors focus:border-[#2d6a4f] disabled:opacity-60 dark:border-white/10 dark:bg-[#101c1e] dark:text-[#e5ede9]"
                    />
                  </label>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-[#73787a] dark:text-[#8ea5a0]">
                      {answer.trim().length}/{MIN_ANSWER_LENGTH} karakter
                      minimum
                    </span>
                    <button
                      type="submit"
                      disabled={
                        submitting ||
                        answer.trim().length < MIN_ANSWER_LENGTH
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#102629] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#1c3b40] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#2d6a4f] dark:hover:bg-[#1b4332]"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Menilai…
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-3.5 w-3.5 text-[#95d5b2]" />
                          Nilai Jawaban
                        </>
                      )}
                    </button>
                  </div>
                  {submitError && (
                    <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[11px] text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{submitError}</span>
                    </div>
                  )}
                </form>

                {evaluation && reviewedCard && (
                  <div className="flex flex-col gap-3 rounded-2xl border border-[#2d6a4f]/25 bg-white p-4 dark:border-[#52b788]/25 dark:bg-[#101c1e]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#2d6a4f] dark:text-[#95d5b2]">
                        <CheckCircle2 className="h-4 w-4" />
                        Hasil Active Recall
                      </div>
                      <span
                        className={cn(
                          'rounded-full px-2.5 py-1 text-xs font-bold',
                          reviewedCard.isPreserved
                            ? 'bg-[#dcebe0] text-[#1d543c] dark:bg-[#1d3f35] dark:text-[#95d5b2]'
                            : 'bg-[#f9efd8] text-[#8f5500] dark:bg-[#3d2c12] dark:text-[#fbbf24]'
                        )}
                      >
                        Skor {Math.round(evaluation.score * 100)}%
                      </span>
                    </div>

                    <p className="text-xs leading-relaxed text-[#16282d] dark:text-[#e5ede9]">
                      {evaluation.feedback}
                    </p>

                    {evaluation.keyStrengths.length > 0 && (
                      <div>
                        <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-[#73787a] dark:text-[#8ea5a0]">
                          Kekuatan
                        </span>
                        <ul className="list-inside list-disc space-y-0.5 text-[11px] text-[#16282d]/85 dark:text-[#c8d6d1]">
                          {evaluation.keyStrengths.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {evaluation.suggestions && (
                      <div className="flex items-start gap-1.5 text-[11px] leading-relaxed text-[#16282d]/85 dark:text-[#c8d6d1]">
                        <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8f5500] dark:text-[#fbbf24]" />
                        <span>{evaluation.suggestions}</span>
                      </div>
                    )}

                    {evaluation.keyPoints.length > 0 && (
                      <div>
                        <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-[#73787a] dark:text-[#8ea5a0]">
                          Poin Kunci
                        </span>
                        <ul className="list-inside list-disc space-y-0.5 text-[11px] text-[#16282d]/85 dark:text-[#c8d6d1]">
                          {evaluation.keyPoints.map((point, idx) => (
                            <li key={idx}>{point}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 border-t border-[#ebe8e1] pt-3 text-[10px] text-[#64748b] dark:border-white/10 dark:text-[#8ea5a0]">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Clock className="h-3 w-3" />
                        Retensi subtopik {reviewedCard.retentionPercent}% ·
                        Stabilitas {Math.round(reviewedCard.stabilityHours)}{' '}
                        jam
                      </span>
                      <span>
                        Tinjau berikutnya: {formatDue(reviewedCard.nextReviewAt)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {cards.find(
                        (card) => card.isDue && card.id !== reviewedCard.id
                      ) && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextDue = cards.find(
                              (card) =>
                                card.isDue && card.id !== reviewedCard.id
                            );
                            if (nextDue) handleSelectCard(nextDue);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#2d6a4f]/30 px-3 py-1.5 text-[11px] font-semibold text-[#2d6a4f] transition-colors hover:bg-[#f0f7f2] dark:border-[#52b788]/30 dark:text-[#95d5b2] dark:hover:bg-[#152c26]"
                        >
                          Subtopik due berikutnya
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSelectCard(selectedCard)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#16282d]/15 px-3 py-1.5 text-[11px] font-semibold text-[#16282d] transition-colors hover:bg-[#f6f3ec] dark:border-white/10 dark:text-[#e5ede9] dark:hover:bg-[#152327]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Uji ulang kartu ini
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex h-full min-h-40 flex-col items-center justify-center gap-2 text-center text-xs text-[#73787a] dark:text-[#8ea5a0]">
                <Brain className="h-8 w-8 opacity-40" />
                {loading ? 'Memuat subtopik…' : 'Pilih kartu subtopik untuk mulai.'}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
