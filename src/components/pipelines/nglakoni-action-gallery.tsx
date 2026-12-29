'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import {
  Award,
  Sparkles,
  CheckCircle2,
  Calendar,
  Layers,
  Terminal,
  FileText,
  Image as ImageIcon,
  Link2,
  ExternalLink,
} from 'lucide-react';
import type { VerifiedActionEntry } from './nglakoni-proof-uploader';

export interface ProofGalleryPayload {
  gallery: VerifiedActionEntry[];
  legacyCount: number;
}

export function NglakoniActionGallery({
  topicId,
  initialData,
  refreshToken,
}: {
  topicId?: string;
  /** Data awal dari Server Component agar galeri tampil tanpa menunggu fetch. */
  initialData?: ProofGalleryPayload | null;
  /** Berubah saat status bukti berubah; memicu muat ulang tanpa reset filter. */
  refreshToken?: string;
}) {
  const [items, setItems] = useState<VerifiedActionEntry[]>(
    initialData?.gallery ?? []
  );
  const [legacyCount, setLegacyCount] = useState(initialData?.legacyCount ?? 0);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'sketch' | 'terminal' | 'essay'>('all');
  const [loading, setLoading] = useState(!initialData);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function load() {
      try {
        const response = await fetch(
          `/api/horizon/proof${topicId ? `?topicId=${encodeURIComponent(topicId)}` : ''}`,
          { signal: controller.signal, cache: 'no-store' }
        );
        const json = await response.json();
        if (!response.ok || !json.success) {
          throw new Error(json.error || 'Galeri karya gagal dimuat.');
        }
        if (!controller.signal.aborted) {
          setItems(json.data.gallery || []);
          setLegacyCount(json.data.legacyCount || 0);
          setError('');
          setLoading(false);
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          setError((e as Error).message);
          setLoading(false);
        }
      }
      if (!controller.signal.aborted) {
        timer = setTimeout(() => void load(), 60000);
      }
    }

    const refresh = () => {
      clearTimeout(timer);
      void load();
    };

    void load();
    window.addEventListener('horizon-proof-verified', refresh);
    window.addEventListener('focus', refresh);

    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener('horizon-proof-verified', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [topicId, refreshToken]);

  const filtered = items.filter(item => filter === 'all' || item.category === filter);

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-5 sm:p-6 shadow-xs">
      {/* Header & Filter Controls */}
      <div className="flex flex-col gap-3 border-b border-[#ebe8e1] dark:border-white/10 pb-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-[#496457] dark:text-[#95d5b2]" />
            <h2 className="text-base sm:text-lg font-bold text-[#16282d] dark:text-[#e5ede9] tracking-tight">
              Galeri Portofolio Terverifikasi
            </h2>
          </div>
          <span className="rounded-full bg-[#cbead9]/70 dark:bg-[#1a382b]/60 px-2.5 py-0.5 text-xs font-bold text-[#496457] dark:text-[#95d5b2] border border-[#496457]/20 dark:border-[#496457]/40">
            {filtered.length} Karya
          </span>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer ${
              filter === 'all'
                ? 'bg-[#16282d] dark:bg-[#2d6a4f] text-white shadow-2xs'
                : 'bg-[#f6f3ec] dark:bg-[#152327] text-[#73787a] dark:text-[#8ea5a0] hover:bg-[#e5e2db] dark:hover:bg-[#1f353b]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Semua ({items.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setFilter('sketch')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer ${
              filter === 'sketch'
                ? 'bg-[#16282d] dark:bg-[#2d6a4f] text-white shadow-2xs'
                : 'bg-[#f6f3ec] dark:bg-[#152327] text-[#73787a] dark:text-[#8ea5a0] hover:bg-[#e5e2db] dark:hover:bg-[#1f353b]'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>Bukti Visual</span>
          </button>

          <button
            type="button"
            onClick={() => setFilter('terminal')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer ${
              filter === 'terminal'
                ? 'bg-[#16282d] dark:bg-[#2d6a4f] text-white shadow-2xs'
                : 'bg-[#f6f3ec] dark:bg-[#152327] text-[#73787a] dark:text-[#8ea5a0] hover:bg-[#e5e2db] dark:hover:bg-[#1f353b]'
            }`}
          >
            <Terminal className="h-3.5 w-3.5" />
            <span>Terminal</span>
          </button>

          <button
            type="button"
            onClick={() => setFilter('essay')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer ${
              filter === 'essay'
                ? 'bg-[#16282d] dark:bg-[#2d6a4f] text-white shadow-2xs'
                : 'bg-[#f6f3ec] dark:bg-[#152327] text-[#73787a] dark:text-[#8ea5a0] hover:bg-[#e5e2db] dark:hover:bg-[#1f353b]'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Esai</span>
          </button>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <p role="alert" className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-800 dark:text-red-300">
          {error}
        </p>
      )}

      {/* Legacy provenance note if any */}
      {!!legacyCount && (
        <div className="rounded-xl bg-[#f6f3ec] dark:bg-[#152327] p-3 text-[11px] text-[#73787a] dark:text-[#8ea5a0] leading-relaxed">
          <strong className="text-[#16282d] dark:text-[#e5ede9]">Catatan:</strong> {legacyCount} bukti lama belum memiliki metadata provenance verifikasi server. Hanya karya terverifikasi penuh yang ditampilkan di portofolio ini.
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !items.length && (
        <div className="flex flex-col gap-3 py-2">
          <div className="h-32 animate-pulse rounded-xl bg-[#e5e2db]/50 dark:bg-white/10" />
          <div className="h-32 animate-pulse rounded-xl bg-[#e5e2db]/50 dark:bg-white/10" />
        </div>
      )}

      {/* Empty State */}
      {!loading && !filtered.length && !error && (
        <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec]/30 dark:bg-[#152327]/30 py-10 px-4 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white dark:bg-[#101c1e] text-[#73787a] dark:text-[#8ea5a0] shadow-2xs">
            <Sparkles className="h-5 w-5 text-[#496457] dark:text-[#95d5b2]" />
          </div>
          <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
            Belum Ada Karya Terverifikasi
          </span>
          <p className="max-w-xs text-[11px] text-[#73787a] dark:text-[#8ea5a0] leading-relaxed">
            Unggah bukti karya nyata berupa berkas PDF, gambar, atau tautan proyek untuk diverifikasi dan ditampilkan di sini.
          </p>
        </div>
      )}

      {/* Gallery Cards Grid */}
      <div className="flex flex-col gap-4">
        {filtered.map(item => (
          <article
            key={item.id}
            className="flex flex-col gap-3 rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-4 transition-all hover:border-[#496457]/40 dark:hover:border-[#52b788]/40 hover:shadow-2xs"
          >
            {/* Image Preview */}
            {item.imageUrl && (
              <div className="relative overflow-hidden rounded-lg border border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec]/30 dark:bg-[#152327]/30 aspect-video w-full">
                <Image
                  src={item.imageUrl}
                  alt={item.title}
                  fill
                  sizes="(max-width: 768px) 100vw, 400px"
                  className="rounded-lg object-contain bg-white dark:bg-[#0c1416]"
                  loading="lazy"
                />
              </div>
            )}

            {/* PDF Evidence Link */}
            {!item.imageUrl && item.fileUrl && (
              <a
                href={item.fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 rounded-lg border border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec] dark:bg-[#152327] p-3.5 text-xs font-semibold text-[#16282d] dark:text-[#e5ede9] transition-colors hover:border-[#496457]/50"
              >
                <span className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
                  Dokumen PDF
                </span>
                <ExternalLink className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
              </a>
            )}

            {/* Project Link Evidence */}
            {!item.imageUrl && !item.fileUrl && item.sourceUrl && (
              <a
                href={item.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 rounded-lg border border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec] dark:bg-[#152327] p-3.5 text-xs font-semibold text-[#16282d] dark:text-[#e5ede9] transition-colors hover:border-[#496457]/50"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Link2 className="h-4 w-4 shrink-0 text-[#496457] dark:text-[#95d5b2]" />
                  <span className="truncate">{item.sourceUrl}</span>
                </span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#496457] dark:text-[#95d5b2]" />
              </a>
            )}

            {/* Title & Metadata */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9] line-clamp-1">
                  {item.title}
                </span>
              </div>

              <div className="flex items-center gap-2 text-[11px] text-[#496457] dark:text-[#95d5b2] font-medium">
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3" />
                  {item.verifiedLabel || 'Terverifikasi'}
                </span>
                <span className="text-[#ebe8e1] dark:text-white/20">•</span>
                <span className="inline-flex items-center gap-1 text-[#73787a] dark:text-[#8ea5a0]">
                  <Calendar className="h-3 w-3" />
                  {item.date}
                </span>
              </div>
            </div>

            {/* Insight / Rubric Observations */}
            {item.insightText && (
              <div className="rounded-lg border border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec]/50 dark:bg-[#152327]/60 p-2.5 text-[11px] text-[#424849] dark:text-[#8ea5a0] leading-relaxed">
                <span className="font-semibold text-[#16282d] dark:text-[#e5ede9] block mb-0.5">
                  Observasi Evaluasi Rubrik:
                </span>
                &ldquo;{item.insightText}&rdquo;
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
