'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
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
import { VoiceSocraticModal } from '@/components/horizon/voice-socratic-modal';
import { toast } from 'sonner';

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

  return (
    <div className="flex flex-col w-full gap-6 pb-12 max-w-7xl mx-auto pt-1 sm:pt-2">
      {/* Page Header Clean & Minimal */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleOpenSidebar}
              aria-label="Buka navigasi"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#e5e2db] dark:border-white/10 bg-[#ffffff] dark:bg-[#152327] text-[#424849] dark:text-[#e5ede9] hover:bg-[#f6f3ec] dark:hover:bg-[#1a2d32] active:bg-[#e5e2db] lg:hidden shrink-0 shadow-2xs"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="w-9 h-9 rounded-xl bg-[#cbead9] dark:bg-[#1b4332] flex items-center justify-center text-[#496457] dark:text-[#95d5b2] shadow-2xs shrink-0">
              <BookOpen className="h-5 w-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#16282d] dark:text-[#e5ede9] tracking-tight">
              Kurikulum & Peta Langkah Belajar
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#424849] dark:text-[#8ea5a0] max-w-2xl">
            Atur target belajar mandiri dan biarkan AI memotongnya menjadi modul mikro berbasis aksi nyata (Metode Nglakoni).
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap self-start md:self-auto">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ebe8e1] dark:bg-[#152327] text-[#16282d] dark:text-[#e5ede9] text-xs font-semibold shadow-2xs border border-[#e5e2db] dark:border-white/10">
            <span className="w-2 h-2 rounded-full bg-[#496457] dark:bg-[#52b788]" />
            <span>{data.activeTargetCount} Target Aktif</span>
          </div>

          <Link
            href="/inbox"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#ffffff] dark:bg-[#152327] text-[#16282d] dark:text-[#e5ede9] shadow-2xs hover:bg-[#f6f3ec] dark:hover:bg-[#1a2d32] border border-[#e5e2db] dark:border-white/10 text-xs font-semibold transition-all"
          >
            <MessageSquare className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
            <span>Sync via WA</span>
          </Link>

          <button
            type="button"
            onClick={() => refetch()}
            disabled={loading}
            className="w-8 h-8 rounded-xl bg-[#ffffff] dark:bg-[#152327] flex items-center justify-center text-[#424849] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9] hover:bg-[#f6f3ec] dark:hover:bg-[#1a2d32] shadow-2xs border border-[#e5e2db] dark:border-white/10 transition-colors"
            title="Muat Ulang Target"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            className="w-8 h-8 rounded-xl bg-[#ffffff] dark:bg-[#152327] flex items-center justify-center text-[#424849] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9] hover:bg-[#f6f3ec] dark:hover:bg-[#1a2d32] shadow-2xs border border-[#e5e2db] dark:border-white/10 transition-colors"
            title="Filter & Status"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* SECTION 1: TOP AI BREAKDOWN GENERATOR */}
      <CurriculumBreakdownGenerator
        onGenerate={handleGenerateTarget}
        isGenerating={isGenerating}
        rateLimitUntil={rateLimitUntil}
      />

      {/* SECTION 2: ACTIVE CURRICULUM SPRINT (Sprint #04) */}
      <ActiveSprintCard
        sprint={data.sprint}
        onAudioAnswer={handleOpenVoiceModal}
        onStartSocraticTest={handleOpenVoiceModal}
        onCancelSprint={handleCancelActiveTarget}
      />

      {/* SECTION 3: SAVED BACKLOG CURRICULUM */}
      <BacklogCurriculumGrid
        backlog={data.backlog}
        archived={data.archived}
        onStartTarget={handleStartTarget}
        onDeleteTarget={handleDeleteTarget}
        onRestoreTarget={handleRestoreTarget}
        onHardDeleteTarget={handleHardDeleteTarget}
      />

      {/* SECTION 4: MINDFUL LEARNING CONTEXT FOOTER */}
      <MindfulPrincipleBanner
        quoteText={data.mindfulQuote.text}
        consistencyLabel={data.mindfulQuote.consistencyLabel}
      />

      {/* Voice Socratic Dialogue Modal */}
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
    </div>
  );
}
