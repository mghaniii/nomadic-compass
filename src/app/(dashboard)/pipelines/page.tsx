import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Compass, RefreshCw } from 'lucide-react';
import { MobileSidebarTrigger } from '@/components/layout/mobile-sidebar-trigger';
import { PipelinesClientView } from '@/components/pipelines/pipelines-client-view';

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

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
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 pt-1 pb-12 text-[#16282d] sm:pt-2 dark:text-[#edf5f3]">
      <header>
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[#28624e] dark:text-[#9ee5c4]">
            <div className="mr-1 lg:hidden dark:[&>button]:border-[#405c58] dark:[&>button]:bg-[#182628] dark:[&>button]:text-[#edf5f3]">
              <MobileSidebarTrigger />
            </div>
            <Compass className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="text-[10px] font-bold tracking-widest uppercase">
              Ruang Eksekusi Nyata
            </span>
            <span className="hidden text-xs text-[#526260] sm:inline dark:text-[#a1b6b2]">
              ·&nbsp; Praktik di atas teori
            </span>
          </div>
          <Link
            href="/dashboard"
            aria-label="Kembali ke Dasbor Horizon"
            className="inline-flex min-h-8 shrink-0 items-center gap-2 rounded-lg border border-[#cbd5d0] bg-white px-3 text-xs font-semibold transition-colors hover:bg-[#edf5f0] dark:border-[#45615e] dark:bg-[#182628] dark:hover:bg-[#223637]"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Kembali ke Dasbor Horizon</span>
            <span className="sm:hidden">Dasbor</span>
          </Link>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold tracking-tight sm:text-[32px] sm:leading-10">
            Papan Aksi Nyata
          </h1>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#b6dace] bg-[#e2f4ed] px-2.5 py-1 text-[11px] font-semibold text-[#28624e] dark:border-[#276658] dark:bg-[#183431] dark:text-[#9ee5c4]">
            <RefreshCw className="size-3" aria-hidden="true" />
            Siklus Tri-Nga
          </span>
        </div>
        <p className="mt-0.5 text-sm leading-5 text-[#526260] dark:text-[#a1b6b2]">
          Ruang praktik Nglakoni untuk mencatat bukti, memvalidasi hasil teknis, dan menyiapkan karya untuk portofolio.
        </p>
      </header>

      {/* Interactive Tabs & Views (Client Component Leaf) */}
      <PipelinesClientView initialTopicId={topicId} />
    </div>
  );
}
