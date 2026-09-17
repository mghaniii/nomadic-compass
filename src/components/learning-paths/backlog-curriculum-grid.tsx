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

  return (
    <section className="flex flex-col gap-4 pt-2">
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
        <div className="flex flex-col">
          <h2 className="text-[16px] font-semibold text-[#16282d] tracking-tight uppercase">
            Target Belajar Berikutnya (Backlog)
          </h2>
          <p className="text-[13px] text-[#424849]">
            Daftar kurikulum yang diantrekan olehmu atau dipecah otomatis oleh AI Sokratis saat eksplorasi mandiri.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsArchiveModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#ebe8e1] text-[#496457] text-xs font-semibold hover:bg-[#f6f3ec] hover:text-[#16282d] transition-all self-start sm:self-auto shadow-2xs cursor-pointer"
        >
          <span>Lihat Semua Arsip</span>
          {archived.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-[#2d6a4f]/10 text-[#1b4332] text-[10px] font-bold">
              {archived.length}
            </span>
          )}
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Backlog Card Mosaic / Grid */}
      {!backlog || backlog.length === 0 ? (
        <div className="rounded-xl bg-white p-8 sm:p-10 shadow-xs border border-[#ebe8e1] flex flex-col items-center justify-center text-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-[#cbead9]/30 flex items-center justify-center text-[#496457]">
            <Brain className="h-6 w-6" />
          </div>
          <div className="max-w-md">
            <h3 className="text-[15px] font-semibold text-[#16282d]">
              Antrean Kurikulum Backlog Belum Terisi
            </h3>
            <p className="text-[12px] text-[#73787a] mt-1.5 leading-relaxed">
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
                className="rounded-xl bg-[#ffffff] p-5 shadow-xs border border-[#ebe8e1] flex flex-col justify-between gap-4 hover:shadow-md transition-all group"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1',
                        item.statusTag === 'queue'
                          ? 'bg-[#f0eee6] text-[#424849]'
                          : 'bg-[#ffdbd0]/60 text-[#793019]'
                      )}
                    >
                      {item.statusTag === 'queue' ? (
                        <Clock className="h-3 w-3 text-[#496457]" />
                      ) : (
                        <Sparkles className="h-3 w-3 text-[#793019]" />
                      )}
                      <span>{item.statusLabel}</span>
                    </span>

                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-[#73787a]">
                        {item.moduleCountLabel}
                      </span>
                      {confirmDeleteId === item.id ? (
                        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-red-50 border border-red-200 animate-in fade-in duration-150">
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
                            className="px-1.5 py-0.5 rounded-md text-[#424849] hover:bg-white text-[10px] font-medium transition-colors cursor-pointer"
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
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium text-[#73787a] hover:text-red-700 hover:bg-red-50 border border-[#ebe8e1] hover:border-red-200 transition-all cursor-pointer shadow-2xs"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Arsip</span>
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <h4 className="text-[15px] font-semibold text-[#16282d] group-hover:text-[#496457] transition-colors leading-snug">
                    {item.title}
                  </h4>

                  <p className="text-[12px] text-[#424849] line-clamp-2 leading-relaxed">
                    {item.description}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#f0eee6]">
                  <span className="text-[11px] text-[#73787a] flex items-center gap-1.5">
                    {renderIcon(item.categoryIcon)}
                    <span>{item.categoryTag}</span>
                  </span>

                  <button
                    type="button"
                    onClick={() => handleStart(item.id)}
                    disabled={!!activatingId}
                    className={cn(
                      'px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer shadow-2xs',
                      activatingId === item.id
                        ? 'bg-[#f0eee6] text-[#16282d] flex items-center gap-1.5'
                        : 'bg-[#16282d] hover:bg-[#2d6a4f] text-white hover:shadow-xs'
                    )}
                  >
                    {activatingId === item.id ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#16282d]" />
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
