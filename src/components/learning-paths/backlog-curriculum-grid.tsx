'use client';

import { useState } from 'react';
import {
  Clock,
  Sparkles,
  Brain,
  Network,
  FileEdit,
  ArrowRight,
  Trash2,
  Loader2,
  Layers,
} from 'lucide-react';
import type { LearningTargetBacklog, ArchivedTargetItem } from '@/lib/horizon/types';
import { cn } from '@/lib/utils';
import { ArchivedCurriculumModal } from './archived-curriculum-modal';

interface BacklogCurriculumGridProps {
  backlog: LearningTargetBacklog[];
  archived?: ArchivedTargetItem[];
  onStartTarget?: (targetId: string) => Promise<void> | void;
  onDeleteTarget?: (targetId: string) => void;
  onRestoreTarget?: (targetId: string) => void;
  onHardDeleteTarget?: (targetId: string) => void;
}

export function BacklogCurriculumGrid({
  backlog,
  archived = [],
  onStartTarget,
  onDeleteTarget,
  onRestoreTarget,
  onHardDeleteTarget,
}: BacklogCurriculumGridProps) {
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isArchiveModalOpen, setIsArchiveModalOpen] = useState(false);

  const handleStart = async (id: string) => {
    if (activatingId) return;
    setActivatingId(id);
    try {
      await onStartTarget?.(id);
    } finally {
      setActivatingId(null);
    }
  };

  const renderIcon = (iconType: string) => {
    switch (iconType) {
      case 'brain':
        return <Brain className="h-3.5 w-3.5 text-[#496457]" />;
      case 'network':
        return <Network className="h-3.5 w-3.5 text-[#496457]" />;
      case 'file-edit':
      default:
        return <FileEdit className="h-3.5 w-3.5 text-[#793019]" />;
    }
  };

  if (!backlog || backlog.length === 0) {
    return (
      <section className="w-full rounded-2xl bg-white dark:bg-[#101c1e] border border-[#e5e2db] dark:border-white/10 p-5 sm:p-6 flex flex-col justify-between gap-5">
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#cbead9] dark:bg-[#17352c] border border-[#2d6a4f]/20 dark:border-[#52b788]/30 flex items-center justify-center text-[#2d6a4f] dark:text-[#95d5b2] shrink-0">
              <Layers className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold text-[#2d6a4f] dark:text-[#95d5b2]">
              Target berikutnya
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <h2 className="text-xl font-bold text-[#16282d] dark:text-[#f2f7f5] tracking-tight">
              Antrean belajar kosong
            </h2>
            <p className="text-xs sm:text-[13px] text-[#73787a] dark:text-[#8ea5a0] leading-relaxed">
              Target yang kamu antrekan atau susun bersama AI Sokratis akan tampil di sini.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsArchiveModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-[#142326] border border-[#e5e2db] dark:border-white/15 text-[#16282d] dark:text-[#d8e3e0] text-xs font-semibold hover:bg-[#f6f3ec] dark:hover:bg-[#1c2f34] transition-colors self-start cursor-pointer"
        >
          <span>Lihat semua arsip</span>
          {archived.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-[#2d6a4f]/10 dark:bg-[#2d6a4f]/30 text-[#1b4332] dark:text-[#95d5b2] text-[10px] font-bold">
              {archived.length}
            </span>
          )}
          <ArrowRight className="h-3.5 w-3.5" />
        </button>

        <ArchivedCurriculumModal
          isOpen={isArchiveModalOpen}
          onClose={() => setIsArchiveModalOpen(false)}
          archivedItems={archived}
          onRestore={async (id) => {
            await onRestoreTarget?.(id);
          }}
          onHardDelete={async (id) => {
            await onHardDeleteTarget?.(id);
          }}
        />
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4 pt-2">
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
        <div className="flex flex-col">
          <h2 className="text-[16px] font-semibold text-[#16282d] dark:text-[#e5ede9] tracking-tight uppercase">
            Target Belajar Berikutnya (Backlog)
          </h2>
          <p className="text-[13px] text-[#424849] dark:text-[#8ea5a0]">
            Daftar kurikulum yang diantrekan olehmu atau dipecah otomatis oleh AI Sokratis saat eksplorasi mandiri.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsArchiveModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#142327] border border-[#ebe8e1] dark:border-white/10 text-[#496457] dark:text-[#95d5b2] text-xs font-semibold hover:bg-[#f6f3ec] dark:hover:bg-[#1a2e34] hover:text-[#16282d] dark:hover:text-white transition-all self-start sm:self-auto shadow-2xs cursor-pointer"
        >
          <span>Lihat Semua Arsip</span>
          {archived.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-[#2d6a4f]/10 dark:bg-[#2d6a4f]/30 text-[#1b4332] dark:text-[#95d5b2] text-[10px] font-bold">
              {archived.length}
            </span>
          )}
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Backlog Card Mosaic / Grid */}
      {!backlog || backlog.length === 0 ? (
        <div className="rounded-xl bg-white dark:bg-[#101c1e] text-[#16282d] dark:text-[#e5ede9] p-8 sm:p-10 shadow-xs border border-[#ebe8e1] dark:border-white/10 flex flex-col items-center justify-center text-center gap-3 transition-colors">
          <div className="w-12 h-12 rounded-xl bg-[#cbead9]/30 dark:bg-[#2d6a4f]/30 flex items-center justify-center text-[#496457] dark:text-[#95d5b2]">
            <Brain className="h-6 w-6" />
          </div>
          <div className="max-w-md">
            <h3 className="text-[15px] font-semibold text-[#16282d] dark:text-[#e5ede9]">
              Antrean Kurikulum Backlog Belum Terisi
            </h3>
            <p className="text-[12px] text-[#73787a] dark:text-[#8ea5a0] mt-1.5 leading-relaxed">
              Belum ada target pembelajaran yang diantrekan. Gunakan formulir di atas untuk merancang topik baru bersama AI Sokratis, atau diskusikan topik belajarmu langsung via bot WhatsApp.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {backlog.map((item) => {
            return (
              <div
                key={item.id}
                className="rounded-xl bg-[#ffffff] dark:bg-[#101c1e] text-[#1c1c17] dark:text-[#e5ede9] p-5 shadow-xs border border-[#ebe8e1] dark:border-white/10 flex flex-col justify-between gap-4 hover:shadow-md transition-all group"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1',
                        item.statusTag === 'queue'
                          ? 'bg-[#f0eee6] dark:bg-[#18282c] text-[#424849] dark:text-[#8ea5a0]'
                          : 'bg-[#ffdbd0]/60 dark:bg-[#422218]/50 text-[#793019] dark:text-[#fca5a5]'
                      )}
                    >
                      {item.statusTag === 'queue' ? (
                        <Clock className="h-3 w-3 text-[#496457] dark:text-[#95d5b2]" />
                      ) : (
                        <Sparkles className="h-3 w-3 text-[#793019] dark:text-[#fca5a5]" />
                      )}
                      <span>{item.statusLabel}</span>
                    </span>

                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-[#73787a] dark:text-[#8ea5a0]">
                        {item.moduleCountLabel}
                      </span>
                      {confirmDeleteId === item.id ? (
                        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 animate-in fade-in duration-150">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteTarget?.(item.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-0.5 rounded-md bg-red-600 text-white text-[10px] font-bold hover:bg-red-700 transition-colors cursor-pointer"
                          >
                            Arsipkan
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1.5 py-0.5 rounded-md text-[#424849] dark:text-[#8ea5a0] hover:bg-white dark:hover:bg-white/10 text-[10px] font-medium transition-colors cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        onDeleteTarget && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            title="Arsipkan kurikulum ini dari backlog"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium text-[#73787a] dark:text-[#8ea5a0] hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 border border-[#ebe8e1] dark:border-white/10 hover:border-red-200 transition-all cursor-pointer shadow-2xs"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Arsip</span>
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <h4 className="text-[15px] font-semibold text-[#16282d] dark:text-[#e5ede9] group-hover:text-[#496457] dark:group-hover:text-[#95d5b2] transition-colors leading-snug">
                    {item.title}
                  </h4>

                  <p className="text-[12px] text-[#424849] dark:text-[#8ea5a0] line-clamp-2 leading-relaxed">
                    {item.description}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#f0eee6] dark:border-white/10">
                  <span className="text-[11px] text-[#73787a] dark:text-[#8ea5a0] flex items-center gap-1.5">
                    {renderIcon(item.categoryIcon)}
                    <span>{item.categoryTag}</span>
                  </span>

<button
                      type="button"
                      onClick={() => handleStart(item.id)}
                      disabled={!!activatingId}
                      title="Jadikan target ini sprint aktif & mulai uji pemahaman Modul 01"
                      className={cn(
                        'px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer shadow-2xs',
                        activatingId === item.id
                          ? 'bg-[#f0eee6] dark:bg-[#18282c] text-[#16282d] dark:text-[#e5ede9] flex items-center gap-1.5'
                          : 'bg-[#16282d] dark:bg-[#1d4735] hover:bg-[#2d6a4f] dark:hover:bg-[#265e47] text-white hover:shadow-xs'
                      )}
                    >
                    {activatingId === item.id ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#16282d] dark:text-[#e5ede9]" />
                        <span>Mengaktifkan...</span>
                      </>
                    ) : (
                      item.ctaLabel || 'Mulai Sekarang'
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ArchivedCurriculumModal
        isOpen={isArchiveModalOpen}
        onClose={() => setIsArchiveModalOpen(false)}
        archivedItems={archived}
        onRestore={async (id) => {
          await onRestoreTarget?.(id);
        }}
        onHardDelete={async (id) => {
          await onHardDeleteTarget?.(id);
        }}
      />
    </section>
  );
}
