'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import {
  Compass,
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  BookOpen,
  ArrowRight,
  Loader2,
  Send,
  Sparkles,
  RefreshCw,
  PenTool,
  XCircle,
  ChevronDown,
  Target,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { NglakoniExecutionFlow } from './nglakoni-execution-flow';
import { NglakoniPrincipleWidget } from './nglakoni-principle-widget';
import { NglakoniProofUploader } from './nglakoni-proof-uploader';
import {
  NglakoniActionGallery,
  type ProofGalleryPayload,
} from './nglakoni-action-gallery';
import { deriveEvidenceProgress, type BoardContext } from '@/lib/nglakoni/domain';

export async function learningRequest<T>(
  url: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal
): Promise<T> {
  const response = await fetch(url, {
    method,
    signal,
    cache: 'no-store',
    ...(body
      ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {}),
  });
  const json = await response.json();
  if (!response.ok || !json.success) {
    throw new Error(json.error || 'Permintaan gagal diproses. Silakan coba lagi.');
  }
  return json.data as T;
}

export function NglakoniWorkspace({
  topicId,
  compact = false,
  emptyState,
  initialContext = null,
  initialGallery = null,
  mode = 'socratic',
}: {
  topicId?: string;
  compact?: boolean;
  emptyState?: ReactNode;
  /** Snapshot dari Server Component: konten tampil seketika saat hydration. */
  initialContext?: BoardContext | null;
  /** Snapshot galeri dari Server Component untuk menghindari fetch awal. */
  initialGallery?: ProofGalleryPayload | null;
  /** `evidence` = /pipelines (tanpa Sokratis/refleksi); `socratic` = alur lama. */
  mode?: 'socratic' | 'evidence';
}) {
  const isEvidence = mode === 'evidence';
  const [context, setContext] = useState<BoardContext | null>(initialContext);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState('');
  const [reflection, setReflection] = useState('');
  const [revision, setRevision] = useState(0);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);

  const refresh = useCallback(() => setRevision(n => n + 1), []);
  const url = `/api/horizon/nglakoni${topicId === undefined ? '' : `?topicId=${encodeURIComponent(topicId)}`}`;

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function load() {
      if (typeof document !== 'undefined' && document.hidden) {
        timer = setTimeout(() => {
          void load();
        }, 5000);
        return;
      }

      try {
        const data = await learningRequest<BoardContext>(url, 'GET', undefined, controller.signal);
        if (!controller.signal.aborted) {
          setContext(data);
          setError('');
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          setError((e as Error).message);
        }
      }
      if (!controller.signal.aborted) {
        timer = setTimeout(() => {
          void load();
        }, 8000);
      }
    }

    void load();
    const onFocus = () => refresh();
    const onVisibilityChange = () => {
      if (!document.hidden) refresh();
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [url, revision, refresh]);

  async function act(endpoint: string, method: string, body: unknown) {
    setBusy(true);
    setError('');
    try {
      await learningRequest(endpoint, method, body);
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // Loading State Skeleton
  if (!context && !error) {
    return (
      <div className="flex flex-col gap-6 w-full">
        <div className="h-36 w-full animate-pulse rounded-2xl bg-[#e5e2db]/50 dark:bg-white/10" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 flex flex-col gap-6">
            <div className="h-64 animate-pulse rounded-2xl bg-[#e5e2db]/40 dark:bg-white/10" />
            <div className="h-80 animate-pulse rounded-2xl bg-[#e5e2db]/40 dark:bg-white/10" />
          </div>
          <div className="lg:col-span-5 flex flex-col gap-6">
            <div className="h-44 animate-pulse rounded-2xl bg-[#e5e2db]/40 dark:bg-white/10" />
            <div className="h-96 animate-pulse rounded-2xl bg-[#e5e2db]/40 dark:bg-white/10" />
          </div>
        </div>
      </div>
    );
  }

  // Error State
  if (!context && error) {
    return (
      <section className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-red-200 dark:border-red-900/40 bg-white dark:bg-[#101c1e] p-8 text-center shadow-xs">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400">
          <AlertCircle className="h-6 w-6" />
        </div>
        <div className="flex flex-col gap-1 max-w-md">
          <h3 className="text-base font-bold text-[#16282d] dark:text-[#e5ede9]">Gagal Memuat Konteks Belajar</h3>
          <p className="text-xs text-[#73787a] dark:text-[#8ea5a0] leading-relaxed">{error}</p>
        </div>
        <Button
          onClick={refresh}
          className="bg-[#16282d] dark:bg-[#2d6a4f] hover:bg-[#2c3e43] dark:hover:bg-[#3b8564] text-white text-xs font-semibold rounded-xl h-9 px-4 flex items-center gap-2"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Coba Muat Ulang</span>
        </Button>
      </section>
    );
  }

  // Empty State: No Active Learning Topic
  if (!context?.topic) {
    if (emptyState) return emptyState;
    return (
      <section className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-8 sm:p-12 text-center shadow-xs">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#cbead9]/40 dark:bg-[#1a382b]/60 text-[#496457] dark:text-[#95d5b2]">
          <Compass className="h-7 w-7" />
        </div>
        <div className="flex flex-col gap-1.5 max-w-md">
          <h2 className="text-lg sm:text-xl font-bold text-[#16282d] dark:text-[#e5ede9] tracking-tight">
            Belum Ada Target Belajar Aktif
          </h2>
          <p className="text-xs sm:text-sm text-[#73787a] dark:text-[#8ea5a0] leading-relaxed">
            Papan Aksi Nyata (Nglakoni) mengeksekusi materi fisik dan validasi portofolio berdasarkan topik belajar yang sedang Anda tekuni.
          </p>
        </div>
        <Link
          href="/learning-paths"
          className="inline-flex items-center gap-2 rounded-xl bg-[#16282d] dark:bg-[#2d6a4f] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#2c3e43] dark:hover:bg-[#3b8564] transition-all shadow-2xs"
        >
          <BookOpen className="h-4 w-4 text-[#cbead9]" />
          <span>Pilih Topik di Peta Langkah Belajar</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </section>
    );
  }

  const { topic, moduleAttempt: attempt } = context;
  const hasModule = topic.ai_modules?.some(m => m.moduleNumber === '01');
  const waiting = attempt && ['queued', 'evaluating'].includes(attempt.status);
  const flowProgress = isEvidence
    ? (context.evidenceProgress ?? deriveEvidenceProgress({
        hasTopic: !!context.topic,
        missionId: context.mission?.id ?? null,
        proof: context.proof,
      }))
    : {
        currentStep: context.currentStep,
        completedSteps: context.completedSteps,
        canUpload: context.canUpload,
        progressPercent: context.progressPercent,
      };

  return (
    <div className="flex flex-col gap-6 w-full">
      {/* Alert if any error during active session */}
      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-3.5 text-xs text-red-800 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Active Mission Action Header & Options */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#101c1e] border border-[#ebe8e1] dark:border-white/10 rounded-2xl p-4 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#cbead9] dark:bg-[#1a382b] text-[#496457] dark:text-[#95d5b2] font-bold text-xs shrink-0">
            <Target className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
          </div>
          <div className="flex flex-col">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#496457] dark:text-[#95d5b2]">
              Misi Belajar Aktif
            </span>
            <span className="text-sm font-bold text-[#16282d] dark:text-[#e5ede9] line-clamp-1">
              {topic.title}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center">
          <Link
            href="/learning-paths"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec] dark:bg-[#152327] text-[#16282d] dark:text-[#e5ede9] hover:bg-[#e5e2db] dark:hover:bg-[#1f353b] text-xs font-semibold transition-colors shadow-2xs"
          >
            <Compass className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
            <span>Ganti Topik</span>
          </Link>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setCancelDialogOpen(true)}
            className="border-red-200 dark:border-red-900/50 bg-red-50/50 dark:bg-red-950/30 text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 hover:text-red-800 dark:hover:text-red-300 text-xs font-semibold rounded-xl h-8 px-3 transition-colors shadow-2xs"
          >
            <XCircle className="h-3.5 w-3.5 mr-1" />
            <span>Batalkan Misi</span>
          </Button>
        </div>
      </div>

      {/* Cancel Confirmation Dialog */}
      <Dialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-[#101c1e] border border-[#ebe8e1] dark:border-white/10 rounded-2xl p-6 shadow-xl text-[#16282d] dark:text-[#e5ede9]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-[#16282d] dark:text-[#e5ede9] flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
              <span>Batalkan Misi Ini?</span>
            </DialogTitle>
          </DialogHeader>
          <div className="py-2 text-xs text-[#424849] dark:text-[#8ea5a0] leading-relaxed">
            Apakah Anda salah memilih topik atau ingin membatalkan misi <strong className="text-[#16282d] dark:text-[#e5ede9]">{topic.title}</strong>? Papan Aksi Nyata akan dikosongkan dan Anda dapat memilih topik lain dari Peta Langkah Belajar.
          </div>
          <div className="flex items-center justify-end gap-2 pt-3">
            <Button
              variant="outline"
              onClick={() => setCancelDialogOpen(false)}
              className="border-[#ebe8e1] dark:border-white/10 bg-transparent dark:bg-transparent text-xs font-medium text-[#73787a] dark:text-[#8ea5a0] hover:bg-[#f6f3ec] dark:hover:bg-[#152327] rounded-xl"
            >
              Kembali
            </Button>
            <Button
              disabled={busy}
              onClick={async () => {
                await act('/api/horizon/nglakoni', 'POST', { action: 'cancel', topicId: topic.id });
                setCancelDialogOpen(false);
              }}
              className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl shadow-2xs"
            >
              {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
              Ya, Batalkan Misi
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Top Banner: Heutagogical Step Progress */}
      <NglakoniExecutionFlow
        currentStep={flowProgress.currentStep}
        completedSteps={flowProgress.completedSteps}
        missionTitle={topic.title}
        mode={mode}
      />

      {/* Main 2-Column Responsive Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: 60% (~7 cols) — Execution Steps & Proof Uploader */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          {/* STEP 01: Socratic Understanding Test (shown if module not yet passed) */}
          {!isEvidence && !context.modulePassed && (
            <section className="flex flex-col gap-4 rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-5 sm:p-6 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#ebe8e1] dark:border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#496457] dark:bg-[#2d6a4f] text-white text-xs font-bold">
                    01
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-[#16282d] dark:text-[#e5ede9]">
                      Uji Pemahaman Konsep (Sokratis)
                    </h2>
                    <p className="text-[11px] text-[#73787a] dark:text-[#8ea5a0]">
                      Evaluasi dialektika Modul 01 • Syarat membuka aksi fisik
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-[#f6f3ec] dark:bg-[#152327] px-2.5 py-0.5 text-[11px] font-semibold text-[#73787a] dark:text-[#8ea5a0]">
                  Tahap 1
                </span>
              </div>

              {!hasModule ? (
                <div className="flex flex-col gap-3 rounded-xl bg-[#f6f3ec] dark:bg-[#152327] p-4 text-xs">
                  <p className="text-[#424849] dark:text-[#8ea5a0]">
                    Modul pembelajaran untuk topik <strong className="text-[#16282d] dark:text-[#e5ede9]">{topic.title}</strong> belum terdistribusi ke papan aksi.
                  </p>
                  <Button
                    disabled={busy}
                    onClick={() =>
                      act('/api/horizon/nglakoni', 'POST', { action: 'initialize', topicId: topic.id })
                    }
                    className="self-start bg-[#16282d] dark:bg-[#2d6a4f] hover:bg-[#2c3e43] dark:hover:bg-[#3b8564] text-white text-xs font-semibold rounded-xl h-9"
                  >
                    {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5 text-[#cbead9]" />}
                    Siapkan Modul Dasar
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-3.5">
                  <p className="text-xs text-[#424849] dark:text-[#8ea5a0] leading-relaxed">
                    Uji pemahaman mandiri dinilai oleh evaluator sokratis Hermes. Jawaban Anda harus mencerminkan sintesis pribadi, bukan sekadar hafalan.
                  </p>

                  {/* Socratic Question */}
                  {attempt?.question && (
                    <div className="flex flex-col gap-1.5 rounded-xl border border-[#496457]/30 dark:border-[#52b788]/30 bg-[#f6f3ec] dark:bg-[#152327] p-4 text-xs">
                      <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-[#496457] dark:text-[#95d5b2] text-[10px]">
                        <HelpCircle className="h-3.5 w-3.5" />
                        Pertanyaan Evaluasi Pemahaman Hermes
                      </span>
                      <p className="text-[#16282d] dark:text-[#e5ede9] font-medium leading-relaxed italic">
                        &ldquo;{attempt.question}&rdquo;
                      </p>
                    </div>
                  )}

                  {/* Feedback on previous attempt */}
                  {attempt?.feedback && (
                    <div className="rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec]/60 dark:bg-[#152327] p-3 text-xs text-[#424849] dark:text-[#8ea5a0]">
                      <span className="font-semibold text-[#16282d] dark:text-[#e5ede9] block mb-0.5">Umpan Balik:</span>
                      {attempt.feedback}
                    </div>
                  )}

                  {/* Status / Evaluation Form */}
                  {waiting ? (
                    <div className="flex items-center gap-2.5 rounded-xl bg-[#cbead9]/30 dark:bg-[#1a382b]/50 p-3.5 text-xs text-[#496457] dark:text-[#95d5b2] font-medium">
                      <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                      <span>
                        {attempt.status === 'queued'
                          ? 'Hermes sedang merumuskan pertanyaan sokratis...'
                          : 'Hermes sedang mengevaluasi jawaban Anda...'}
                      </span>
                    </div>
                  ) : attempt?.status === 'awaiting_answer' ? (
                    <form
                      className="flex flex-col gap-3"
                      onSubmit={e => {
                        e.preventDefault();
                        void act('/api/horizon/module-evaluation', 'PATCH', {
                          attemptId: attempt.id,
                          answer,
                        });
                      }}
                    >
                      <label htmlFor="module-answer" className="text-xs font-semibold text-[#16282d] dark:text-[#e5ede9]">
                        Jelaskan konsep dan penalaran Anda:
                      </label>
                      <textarea
                        id="module-answer"
                        minLength={10}
                        maxLength={8000}
                        required
                        value={answer}
                        onChange={e => setAnswer(e.target.value)}
                        placeholder="Uraikan pemahaman mendasar Anda terhadap materi ini..."
                        className="min-h-28 w-full rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#152327] p-3 text-xs text-[#16282d] dark:text-[#e5ede9] placeholder:text-[#73787a] dark:placeholder:text-[#8ea5a0] focus:border-[#496457] dark:focus:border-[#52b788] focus:outline-none focus:ring-1 focus:ring-[#496457] dark:focus:ring-[#52b788]"
                      />
                      <Button
                        disabled={busy || !answer.trim()}
                        type="submit"
                        className="self-end bg-[#16282d] dark:bg-[#2d6a4f] hover:bg-[#2c3e43] dark:hover:bg-[#3b8564] text-white text-xs font-bold rounded-xl h-9 px-4 shadow-2xs"
                      >
                        {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Send className="mr-1.5 h-3.5 w-3.5 text-[#cbead9]" />}
                        Kirim Jawaban
                      </Button>
                    </form>
                  ) : (
                    <Button
                      disabled={busy}
                      onClick={() =>
                        act('/api/horizon/module-evaluation', 'POST', { topicId: topic.id })
                      }
                      className="self-start bg-[#16282d] dark:bg-[#2d6a4f] hover:bg-[#2c3e43] dark:hover:bg-[#3b8564] text-white text-xs font-bold rounded-xl h-9 px-4 shadow-2xs"
                    >
                      {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5 text-[#cbead9]" />}
                      {attempt ? 'Uji Pemahaman Ulang' : 'Mulai Uji Pemahaman Sokratis'}
                    </Button>
                  )}
                </div>
              )}
            </section>
          )}

          {/* STEP 01 COMPLETED: Socratic Feedback Summary Card */}
          {!isEvidence && context.modulePassed && (
            <section className="flex flex-col gap-4 rounded-2xl border border-[#cbead9] dark:border-[#2d6a4f]/50 bg-[#fbfdfc] dark:bg-[#101c1e] p-5 sm:p-6 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#cbead9]/60 dark:border-white/10 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#496457] dark:bg-[#2d6a4f] text-white text-xs font-bold">
                    <CheckCircle2 className="h-4 w-4 text-[#cbead9]" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm sm:text-base font-bold text-[#16282d] dark:text-[#e5ede9]">
                        Uji Pemahaman Konsep (Sokratis)
                      </h2>
                      <span className="rounded-md bg-[#cbead9] dark:bg-[#1a382b] px-2 py-0.5 text-[10px] font-bold text-[#274035] dark:text-[#95d5b2]">
                        Lulus ({Math.round(Number(attempt?.result?.score ?? 0.85) * 100)}%)
                      </span>
                    </div>
                    <p className="text-[11px] text-[#496457] dark:text-[#95d5b2]">
                      Evaluasi dialektika Modul 01 • Terverifikasi oleh Hermes AI
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-[#cbead9]/50 dark:bg-[#1a382b]/70 px-2.5 py-0.5 text-[11px] font-bold text-[#274035] dark:text-[#95d5b2]">
                  Tahap 1 Selesai
                </span>
              </div>

              {/* Socratic Question & Feedback */}
              <div className="flex flex-col gap-3">
                {attempt?.feedback && (
                  <div className="rounded-xl border border-[#cbead9] dark:border-white/10 bg-white dark:bg-[#152327] p-4 text-xs shadow-2xs">
                    <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-[#274035] dark:text-[#95d5b2] text-[10px] mb-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
                      Umpan Balik Evaluator Hermes AI
                    </span>
                    <p className="text-[#16282d] dark:text-[#e5ede9] leading-relaxed font-medium">
                      {attempt.feedback}
                    </p>
                  </div>
                )}

                {attempt?.question && (
                  <details className="rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec]/60 dark:bg-[#152327] p-3 text-xs group">
                    <summary className="font-semibold text-[#424849] dark:text-[#8ea5a0] cursor-pointer hover:text-[#16282d] dark:hover:text-[#e5ede9] flex items-center justify-between">
                      <span>Lihat Pertanyaan &amp; Jawaban Terverifikasi</span>
                      <ChevronDown className="h-3.5 w-3.5 text-[#73787a] dark:text-[#8ea5a0] transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="mt-3 pt-3 border-t border-[#ebe8e1] dark:border-white/10 flex flex-col gap-2">
                      <div>
                        <span className="text-[10px] font-bold uppercase text-[#73787a] dark:text-[#8ea5a0] block mb-0.5">Pertanyaan Hermes:</span>
                        <p className="italic text-[#16282d] dark:text-[#e5ede9]">&ldquo;{attempt.question}&rdquo;</p>
                      </div>
                      {attempt.answer && (
                        <div>
                          <span className="text-[10px] font-bold uppercase text-[#73787a] dark:text-[#8ea5a0] block mb-0.5">Jawaban Anda:</span>
                          <p className="text-[#424849] dark:text-[#8ea5a0] whitespace-pre-line">{attempt.answer}</p>
                        </div>
                      )}
                    </div>
                  </details>
                )}
              </div>
            </section>
          )}

          {/* STEP 02: Topic Reflection (shown if module 01 passed but reflection not yet saved) */}
          {!isEvidence && context.modulePassed && !context.reflection && (
            <form
              className="flex flex-col gap-4 rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-5 sm:p-6 shadow-xs"
              onSubmit={e => {
                e.preventDefault();
                void act('/api/horizon/reflect', 'POST', {
                  topicId: topic.id,
                  reflectionNotes: reflection,
                });
              }}
            >
              <div className="flex items-center justify-between border-b border-[#ebe8e1] dark:border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#496457] dark:bg-[#2d6a4f] text-white text-xs font-bold">
                    02
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-[#16282d] dark:text-[#e5ede9]">
                      Refleksi Topik • {topic.title}
                    </h2>
                    <p className="text-[11px] text-[#73787a] dark:text-[#8ea5a0]">
                      Endapkan intisari sebelum melangkah ke pembuktian fisik
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-[#cbead9] dark:bg-[#1a382b] px-2.5 py-0.5 text-[11px] font-bold text-[#496457] dark:text-[#95d5b2]">
                  Modul 01 Lolos
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="topic-reflection" className="text-xs font-semibold text-[#16282d] dark:text-[#e5ede9]">
                  Apa yang Anda pahami, rasakan sulit, dan ingin terapkan ke materi fisik?
                </label>
                <textarea
                  id="topic-reflection"
                  required
                  minLength={10}
                  maxLength={8000}
                  value={reflection}
                  onChange={e => setReflection(e.target.value)}
                  placeholder="Tuliskan refleksi kritis Anda untuk mempersiapkan eksekusi nyata..."
                  className="min-h-24 w-full rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#152327] p-3 text-xs text-[#16282d] dark:text-[#e5ede9] placeholder:text-[#73787a] dark:placeholder:text-[#8ea5a0] focus:border-[#496457] dark:focus:border-[#52b788] focus:outline-none focus:ring-1 focus:ring-[#496457] dark:focus:ring-[#52b788]"
                />
              </div>

              <Button
                type="submit"
                disabled={busy || !reflection.trim()}
                className="self-end bg-[#16282d] dark:bg-[#2d6a4f] hover:bg-[#2c3e43] dark:hover:bg-[#3b8564] text-white text-xs font-bold rounded-xl h-9 px-4 shadow-2xs"
              >
                {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="mr-1.5 h-3.5 w-3.5 text-[#cbead9]" />}
                Simpan Refleksi & Buka Aksi Fisik
              </Button>
            </form>
          )}

          {/* STEP 03 & 04: Mission Initiation or 3-Layer Proof Uploader */}
          {!context.mission ? (
            <section className="flex flex-col items-center justify-center gap-3.5 rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-6 sm:p-8 text-center shadow-xs">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#f6f3ec] dark:bg-[#152327] text-[#496457] dark:text-[#95d5b2]">
                <PenTool className="h-6 w-6" />
              </div>
              <div className="flex flex-col gap-1 max-w-sm">
                <h3 className="text-base font-bold text-[#16282d] dark:text-[#e5ede9]">
                  {isEvidence ? 'Mulai Misi Karya Nyata' : 'Mulai Misi Praktik Nyata'}
                </h3>
                <p className="text-xs text-[#73787a] dark:text-[#8ea5a0] leading-relaxed">
                  {isEvidence ? (
                    <>
                      Siapkan misi untuk topik <strong className="text-[#16282d] dark:text-[#e5ede9]">{topic.title}</strong>, lalu unggah bukti karya nyata berupa berkas atau tautan proyek.
                    </>
                  ) : (
                    <>
                      Hubungkan topik <strong className="text-[#16282d] dark:text-[#e5ede9]">{topic.title}</strong> ke alur pembuktian fisik untuk mulai mengunggah karya.
                    </>
                  )}
                </p>
              </div>
              <Button
                disabled={busy}
                onClick={() =>
                  act('/api/horizon/nglakoni', 'POST', { topicId: topic.id, action: 'start' })
                }
                className="bg-[#16282d] dark:bg-[#2d6a4f] hover:bg-[#2c3e43] dark:hover:bg-[#3b8564] text-white text-xs font-bold rounded-xl h-10 px-5 shadow-2xs"
              >
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4 text-[#cbead9]" />}
                {isEvidence ? 'Mulai Misi & Siapkan Unggah Karya' : 'Mulai Misi Pembuktian'}
              </Button>
            </section>
          ) : (
            <NglakoniProofUploader
              key={context.mission.id}
              missionId={context.mission.id}
              missionTitle={topic.title}
              canUpload={flowProgress.canUpload}
              proof={context.proof}
              onChanged={refresh}
              mode={mode}
            />
          )}
        </div>

        {/* Right Column: 40% (~5 cols) — Principle Widget & Verified Action Gallery */}
        {!compact && (
          <div className="lg:col-span-5 flex flex-col gap-6">
            <NglakoniPrincipleWidget activeMissionTitle={topic.title} />

            <NglakoniActionGallery
              topicId={topic.id}
              initialData={initialGallery}
              refreshToken={`${context.proof?.status ?? 'none'}:${context.proof?.id ?? 'none'}`}
            />
          </div>
        )}
      </div>

      {compact && context.modulePassed && (
        <div className="flex items-center justify-between rounded-xl bg-[#cbead9]/40 dark:bg-[#1a382b]/60 border border-[#496457]/30 dark:border-[#496457]/40 p-4 text-xs text-[#16282d] dark:text-[#e5ede9]">
          <span>Modul 01 berhasil diselesaikan.</span>
          <Link
            href={`/pipelines?topicId=${topic.id}&mission=${encodeURIComponent(topic.title)}`}
            className="font-bold text-[#496457] dark:text-[#95d5b2] hover:underline flex items-center gap-1"
          >
            <span>Buka Papan Lengkap</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}
    </div>
  );
}
