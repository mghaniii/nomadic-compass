import type { Metadata } from 'next';
import Link from 'next/link';
import { Wrench, Flame, CheckCircle2, ArrowLeft } from 'lucide-react';
import { MobileSidebarTrigger } from '@/components/layout/mobile-sidebar-trigger';
import { PipelinesClientView } from '@/components/pipelines/pipelines-client-view';

export const metadata: Metadata = {
  title: 'Papan Aksi Nyata (Nglakoni Board) | Nomadic Compass',
  description: 'Pusat pembuktian karya fisik, validasi terminal, dan eksekusi materi dunia nyata.',
};

interface PipelinesPageProps {
  searchParams?: Promise<{ topicId?: string }>;
}

export default async function PipelinesPage({ searchParams }: PipelinesPageProps) {
  const params = searchParams ? await searchParams : {};
  const topicId = params?.topicId;

  return (
    <div className="flex flex-col w-full gap-6 pb-12 max-w-7xl mx-auto pt-1 sm:pt-2">
      {/* Top Bar / Executive Summary (Server Rendered) */}
      <section className="w-full flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 pb-1">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <MobileSidebarTrigger />
            <span className="w-2.5 h-2.5 rounded-full bg-[#496457] dark:bg-[#52b788] animate-pulse" />
            <span className="text-xs uppercase tracking-widest text-[#496457] dark:text-[#95d5b2] font-bold">
              Ruang Eksekusi Nyata
            </span>
            <span className="text-[#73787a] dark:text-[#8ea5a0] text-xs">&bull;</span>
            <span className="text-xs text-[#424849] dark:text-[#8ea5a0] font-medium">
              Praktik di Atas Teori
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#16282d] dark:text-[#e5ede9] tracking-tight flex items-center gap-2.5">
            <Wrench className="h-6 w-6 text-[#496457] dark:text-[#95d5b2]" />
            <span>Papan Aksi Nyata (Nglakoni Board)</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#424849] dark:text-[#8ea5a0]">
            Pusat pembuktian karya fisik, validasi terminal, dan eksekusi materi dunia nyata.
          </p>
        </div>

        {/* Right Quick Badges & Horizon Return */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-[#ffdbd0]/80 dark:bg-[#5c2415]/40 border border-[#ee8b6d]/40 dark:border-[#ee8b6d]/30 px-3 py-1.5 rounded-full text-[#793019] dark:text-[#ffb4a2] shadow-2xs">
            <Flame className="h-4 w-4 text-[#69250f] dark:text-[#ffb4a2]" />
            <span className="text-xs font-bold">Siklus Aktif Tri-Nga</span>
          </div>

          <div className="flex items-center gap-1.5 bg-[#cbead9]/80 dark:bg-[#1a382b]/60 border border-[#496457]/20 dark:border-[#496457]/40 px-3 py-1.5 rounded-full text-[#496457] dark:text-[#95d5b2] shadow-2xs">
            <CheckCircle2 className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
            <span className="text-xs font-bold">
              Verifikasi Karya
            </span>
          </div>

          <Link
            href="/dashboard"
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#f0eee6] hover:bg-[#ebe8e1] dark:bg-[#152327] dark:hover:bg-[#1a2d32] text-[#16282d] dark:text-[#e5ede9] border border-transparent dark:border-white/10 transition-colors text-xs font-semibold shadow-2xs"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Horizon Dashboard</span>
          </Link>
        </div>
      </section>

      {/* Interactive Tabs & Views (Client Component Leaf) */}
      <PipelinesClientView initialTopicId={topicId} />
    </div>
  );
}
