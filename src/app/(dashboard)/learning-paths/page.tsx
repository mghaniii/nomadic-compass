'use client';

import { useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  Route,
  MessageSquare,
  SlidersHorizontal,
  RefreshCw,
  Menu,
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { useLearningPaths } from '@/hooks/use-learning-paths';
import { CurriculumBreakdownGenerator } from '@/components/learning-paths/curriculum-breakdown-generator';
import { ActiveSprintCard } from '@/components/learning-paths/active-sprint-card';
import { BacklogCurriculumGrid } from '@/components/learning-paths/backlog-curriculum-grid';
import { MindfulPrincipleBanner } from '@/components/learning-paths/mindful-principle-banner';
import { toast } from 'sonner';

// Dynamic code-splitting: modal recorder berat (Mic + MediaRecorder) hanya
// dimuat saat user membukanya, bukan masuk bundle awal halaman ini.
const VoiceSocraticModal = dynamic(
  () => import('@/components/horizon/voice-socratic-modal').then((m) => m.VoiceSocraticModal),
  { ssr: false }
);

export default function LearningPathsPage() {
  const { profile } = useAuth();
  const userName = profile?.full_name?.split(' ')[0] || 'Pembelajar';

  const { data, loading, addLearningTarget, activateTarget, deleteTarget, restoreTarget, hardDeleteTarget, cancelActiveTarget, refetch, rateLimitUntil } = useLearningPaths(userName);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);
  const [voiceSubmitting, setVoiceSubmitting] = useState(false);
  const [activeQuestion, setActiveQuestion] = useState<string>('');
  const [activeAttemptId, setActiveAttemptId] = useState<string>('');

  const handleOpenVoiceModal = async () => {
    let topicId = data.sprint.targetGoal?.id;
    if (!topicId || !/^[0-9a-f-]{36}$/i.test(topicId)) {
      const fallbackTopic = data.backlog?.[0]?.id;
      if (fallbackTopic && /^[0-9a-f-]{36}$/i.test(fallbackTopic)) {
        await activateTarget(fallbackTopic);
        topicId = fallbackTopic;
      } else {
        toast.info('Pilih atau buat target kurikulum terlebih dahulu.');
        return;
      }
    }
    setIsVoiceModalOpen(true);
    try {
      const res = await fetch(`/api/horizon/module-evaluation?topicId=${encodeURIComponent(topicId)}`);
      const json = await res.json();
      if (json.success && json.data) {
        setActiveAttemptId(json.data.id);
        if (json.data.question) {
          setActiveQuestion(json.data.question);
        }
      } else {
        const createRes = await fetch('/api/horizon/module-evaluation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ topicId }),
        });
        const createJson = await createRes.json();
        if (createJson.success && createJson.data) {
          setActiveAttemptId(createJson.data.id);
          if (createJson.data.question) {
            setActiveQuestion(createJson.data.question);
          }
        }
      }
    } catch (e) {
      console.warn('[handleOpenVoiceModal] Note:', e);
    }
  };

  const handleVoiceAnswerSubmitted = async (transcript: string) => {
    const topicId = data.sprint.targetGoal?.id;
    setVoiceSubmitting(true);
    try {
      let attemptId = activeAttemptId;
      if (!attemptId && topicId && /^[0-9a-f-]{36}$/i.test(topicId)) {
        const createRes = await fetch('/api/horizon/module-evaluation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ topicId }),
        });
        const createJson = await createRes.json();
        if (createJson.success && createJson.data?.id) {
          attemptId = createJson.data.id;
        }
      }

      if (!attemptId) {
        throw new Error('Sesi evaluasi modul belum siap. Silakan coba sesaat lagi.');
      }

      const res = await fetch('/api/horizon/module-evaluation', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attemptId, answer: transcript }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Gagal memverifikasi jawaban evaluasi.');
      }

      toast.info('Jawaban tersimpan. Hermes sedang menjalankan validasi mendalam sebelum membuka Modul 02.');
      setIsVoiceModalOpen(false);
      await refetch();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setVoiceSubmitting(false);
    }
  };

  const handleGenerateTarget = async (
    prompt: string,
    mode: 'socratic' | 'lecture',
    file?: File | null
  ) => {
    setIsGenerating(true);
    try {
      const result = await addLearningTarget(prompt, mode, file);
      if (result?.warning) {
        toast.warning(result.warning);
      }
      if (result?.syllabusTruncated) {
        toast.warning(
          'Silabus lebih panjang dari 25.000 karakter — hanya bagian awal dokumen yang dipakai untuk merancang modul. Bagi berkas jika ingin seluruh materi tercakup.'
        );
      }
      toast.success('Target kurikulum aktif! Modul Tri-Nga siap dipelajari di sprint belajar Anda.');
    } catch (err) {
      toast.error((err as Error).message || 'Gagal membuat target kurikulum. Silakan coba lagi.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleStartTarget = async (targetId: string) => {
    try {
      await activateTarget(targetId);
      toast.success('Target kurikulum aktif! Uji pemahaman Modul 01 siap dimulai kapan saja Anda siap.');
      // Arahkan user ke kartu sprint aktif, tapi jangan luncurkan modal suara
      // otomatis — evaluasi dimulai oleh user lewat tombol "Uji Pemahaman
      // Modul 01" di kartu tersebut (PRD §7.10.6: evaluasi dibuka via klik user).
      setTimeout(() => {
        const sprintCard = document.getElementById('active-sprint-card');
        sprintCard?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 300);
    } catch (err) {
      toast.error((err as Error).message || 'Gagal mengaktifkan target.');
    }
  };

  const handleDeleteTarget = async (targetId: string) => {
    try {
      await deleteTarget(targetId);
      toast.success('Target kurikulum berhasil diarsipkan dari backlog.');
    } catch (err) {
      toast.error((err as Error).message || 'Gagal mengarsipkan target.');
    }
  };

  const handleRestoreTarget = async (targetId: string) => {
    try {
      await restoreTarget(targetId);
      toast.success('Target kurikulum berhasil dipulihkan ke backlog.');
    } catch (err) {
      toast.error((err as Error).message || 'Gagal memulihkan target.');
    }
  };

  const handleHardDeleteTarget = async (targetId: string) => {
    try {
      await hardDeleteTarget(targetId);
      toast.success('Target kurikulum berhasil dihapus permanen.');
    } catch (err) {
      toast.error((err as Error).message || 'Gagal menghapus target.');
    }
  };

  const handleCancelActiveTarget = async (targetId: string) => {
    try {
      await cancelActiveTarget(targetId);
      toast.success('Misi aktif berhasil dibatalkan. Anda dapat memilih target baru.');
    } catch (err) {
      toast.error((err as Error).message || 'Gagal membatalkan misi.');
    }
  };

  const handleOpenSidebar = () => {
    window.dispatchEvent(new CustomEvent('open-sidebar'));
  };

  const hasActiveRealTopic = /^[0-9a-f-]{36}$/i.test(data.sprint.targetGoal?.id || '');
  const useStackedLayout =
    hasActiveRealTopic || data.sprint.modules.length > 0 || (data.backlog && data.backlog.length > 0);

  return (
    <div className="flex flex-col w-full gap-5 pb-12 max-w-6xl mx-auto pt-1 sm:pt-3">
      {/* Top Breadcrumb + Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleOpenSidebar}
            aria-label="Buka navigasi"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#e5e2db] dark:border-white/10 bg-white dark:bg-[#101c1e] text-[#424849] dark:text-[#e5ede9] hover:bg-[#f6f3ec] dark:hover:bg-[#152327] lg:hidden shrink-0"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#73787a] dark:text-[#8ea5a0]">
            <Route className="h-3.5 w-3.5 text-[#2d6a4f] dark:text-[#52b788]" />
            <span>The Horizon</span>
            <span className="opacity-40">/</span>
            <span className="text-[#2d6a4f] dark:text-[#95d5b2]">Peta Langkah Belajar</span>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
          <Link
            href="/inbox"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-[#101c1e] text-[#16282d] dark:text-[#e5ede9] hover:bg-[#f6f3ec] dark:hover:bg-[#16282d] border border-[#e5e2db] dark:border-white/10 text-xs font-medium transition-colors"
          >
            <MessageSquare className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
            <span>Sync via WA</span>
          </Link>

          <button
            type="button"
            onClick={() => refetch()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-[#101c1e] text-[#16282d] dark:text-[#e5ede9] hover:bg-[#f6f3ec] dark:hover:bg-[#16282d] border border-[#e5e2db] dark:border-white/10 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
            title="Muat Ulang Target"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Muat ulang</span>
          </button>

          <button
            type="button"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-[#101c1e] text-[#16282d] dark:text-[#e5ede9] hover:bg-[#f6f3ec] dark:hover:bg-[#16282d] border border-[#e5e2db] dark:border-white/10 text-xs font-medium transition-colors cursor-pointer"
            title="Filter & Status"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Opsi</span>
          </button>
        </div>
      </div>

      {/* Page Title & Subtitle */}
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl sm:text-[32px] font-bold text-[#16282d] dark:text-[#f2f7f5] tracking-tight leading-tight">
          Kurikulum &amp; peta langkah belajar
        </h1>
        <p className="text-xs sm:text-sm text-[#424849] dark:text-[#8ea5a0] max-w-2xl">
          Ubah target belajarmu menjadi modul singkat dengan langkah nyata lewat Metode Nglakoni.
        </p>
      </div>

      {/* SECTION 1: TOP AI BREAKDOWN GENERATOR */}
      <CurriculumBreakdownGenerator
        onGenerate={handleGenerateTarget}
        isGenerating={isGenerating}
        rateLimitUntil={rateLimitUntil}
      />

      {/* SECTION 2 & 3: ACTIVE SPRINT + BACKLOG */}
      <div
        className={
          useStackedLayout
            ? 'flex flex-col gap-5'
            : 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch'
        }
      >
        <div className={useStackedLayout ? '' : 'lg:col-span-7 flex'}>
          <ActiveSprintCard
            sprint={data.sprint}
            onAudioAnswer={handleOpenVoiceModal}
            onStartSocraticTest={handleOpenVoiceModal}
            onCancelSprint={handleCancelActiveTarget}
          />
        </div>

        <div className={useStackedLayout ? '' : 'lg:col-span-5 flex'}>
          <BacklogCurriculumGrid
            backlog={data.backlog}
            archived={data.archived}
            onStartTarget={handleStartTarget}
            onDeleteTarget={handleDeleteTarget}
            onRestoreTarget={handleRestoreTarget}
            onHardDeleteTarget={handleHardDeleteTarget}
          />
        </div>
      </div>

      {/* SECTION 4: MINDFUL LEARNING CONTEXT FOOTER */}
      <MindfulPrincipleBanner
        quoteText={data.mindfulQuote.text}
        consistencyLabel={data.mindfulQuote.consistencyLabel}
      />

      {/* Voice Socratic Dialogue Modal */}
      {isVoiceModalOpen && (
        <VoiceSocraticModal
          isOpen={isVoiceModalOpen}
          onClose={() => setIsVoiceModalOpen(false)}
          contextQuestion={
            activeQuestion ||
            (data.sprint.modules.find((m) => m.moduleNumber === '01')?.description ||
              `Jelaskan pemahaman nalar Anda terhadap konsep dasar: ${data.sprint.targetGoal.title}`)
          }
          onAnswerSubmitted={handleVoiceAnswerSubmitted}
          isSubmitting={voiceSubmitting}
        />
      )}
    </div>
  );
}
