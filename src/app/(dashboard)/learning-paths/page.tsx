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
import { toast } from 'sonner';

export default function LearningPathsPage() {
  const { profile } = useAuth();
  const userName = profile?.full_name?.split(' ')[0] || 'Alif';

  const { data, loading, addLearningTarget, refetch } = useLearningPaths(userName);
  const [isGenerating, setIsGenerating] = useState(false);

  const handleGenerateTarget = async (prompt: string, mode: 'socratic' | 'lecture') => {
    setIsGenerating(true);
    try {
      await addLearningTarget(prompt, mode);
      toast.success('Target kurikulum berhasil dibuat dan diantrekan!');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleStartTarget = async (targetId: string) => {
    try {
      const res = await fetch('/api/horizon/learning-paths', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetId }),
      });
      if (res.ok) {
        toast.success('Target kurikulum aktif! Misi aksi telah disinkronkan ke Papan Aksi Nyata.');
      }
    } catch (err) {
      console.warn('[handleStartTarget] Note:', err);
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
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#e5e2db] bg-[#ffffff] text-[#424849] hover:bg-[#f6f3ec] active:bg-[#e5e2db] lg:hidden shrink-0 shadow-2xs"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="w-9 h-9 rounded-xl bg-[#cbead9] flex items-center justify-center text-[#496457] shadow-2xs shrink-0">
              <BookOpen className="h-5 w-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#16282d] tracking-tight">
              Kurikulum & Peta Langkah Belajar
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#424849] max-w-2xl">
            Atur target belajar mandiri dan biarkan AI memotongnya menjadi modul mikro berbasis aksi nyata (Metode Nglakoni).
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap self-start md:self-auto">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ebe8e1] text-[#16282d] text-xs font-semibold shadow-2xs border border-[#e5e2db]">
            <span className="w-2 h-2 rounded-full bg-[#496457]" />
            <span>{data.activeTargetCount} Target Aktif</span>
          </div>

          <Link
            href="/inbox"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#ffffff] text-[#16282d] shadow-2xs hover:bg-[#f6f3ec] border border-[#e5e2db] text-xs font-semibold transition-all"
          >
            <MessageSquare className="h-3.5 w-3.5 text-[#496457]" />
            <span>Sync via WA</span>
          </Link>

          <button
            type="button"
            onClick={() => refetch()}
            disabled={loading}
            className="w-8 h-8 rounded-xl bg-[#ffffff] flex items-center justify-center text-[#424849] hover:text-[#16282d] hover:bg-[#f6f3ec] shadow-2xs border border-[#e5e2db] transition-colors"
            title="Muat Ulang Target"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            className="w-8 h-8 rounded-xl bg-[#ffffff] flex items-center justify-center text-[#424849] hover:text-[#16282d] hover:bg-[#f6f3ec] shadow-2xs border border-[#e5e2db] transition-colors"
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
      />

      {/* SECTION 2: ACTIVE CURRICULUM SPRINT (Sprint #04) */}
      <ActiveSprintCard sprint={data.sprint} />

      {/* SECTION 3: SAVED BACKLOG CURRICULUM */}
      <BacklogCurriculumGrid
        backlog={data.backlog}
        onStartTarget={handleStartTarget}
      />

      {/* SECTION 4: MINDFUL LEARNING CONTEXT FOOTER */}
      <MindfulPrincipleBanner
        quoteText={data.mindfulQuote.text}
        consistencyLabel={data.mindfulQuote.consistencyLabel}
      />
    </div>
  );
}
