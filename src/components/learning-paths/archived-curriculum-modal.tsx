'use client';

import { useState } from 'react';
import {
  Archive,
  RotateCcw,
  Trash2,
  X,
  AlertTriangle,
  Clock,
  Calendar,
} from 'lucide-react';
import type { ArchivedTargetItem } from '@/lib/horizon/types';

interface ArchivedCurriculumModalProps {
  isOpen: boolean;
  onClose: () => void;
  archivedItems: ArchivedTargetItem[];
  onRestore: (id: string) => Promise<void> | void;
  onHardDelete: (id: string) => Promise<void> | void;
}

export function ArchivedCurriculumModal({
  isOpen,
  onClose,
  archivedItems = [],
  onRestore,
  onHardDelete,
}: ArchivedCurriculumModalProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleRestore = async (id: string) => {
    try {
      setLoadingId(id);
      await onRestore(id);
    } finally {
      setLoadingId(null);
    }
  };

  const handleHardDelete = async (id: string) => {
    try {
      setLoadingId(id);
      await onHardDelete(id);
      setConfirmDeleteId(null);
    } finally {
      setLoadingId(null);
    }
  };

  const formatDate = (isoString?: string) => {
    if (!isoString) return 'Baru saja';
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return 'Baru saja';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#16282d]/40 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-2xl bg-[#ffffff] rounded-2xl shadow-xl border border-[#ebe8e1] overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
        aria-labelledby="archive-modal-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#ebe8e1] bg-[#fcf9f2]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#2d6a4f]/10 text-[#2d6a4f] flex items-center justify-center font-bold">
              <Archive className="w-4 h-4" />
            </div>
            <div>
              <h3 id="archive-modal-title" className="text-base font-bold text-[#16282d]">
                Arsip Kurikulum Belajar
              </h3>
              <p className="text-xs text-[#73787a]">
                Topik yang diarsipkan dari backlog. Anda dapat memulihkan atau menghapusnya permanen.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#73787a] hover:text-[#16282d] hover:bg-[#f6f3ec] transition-colors cursor-pointer"
            title="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* List Content */}
        <div className="p-6 overflow-y-auto space-y-3 flex-1">
          {archivedItems.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-[#f6f3ec] flex items-center justify-center text-[#73787a]">
                <Archive className="w-6 h-6 stroke-[1.5]" />
              </div>
              <div className="max-w-sm">
                <h4 className="text-sm font-semibold text-[#16282d]">Belum Ada Arsip Kurikulum</h4>
                <p className="text-xs text-[#73787a] mt-1 leading-relaxed">
                  Semua topik yang Anda arsipkan dari daftar backlog akan tersimpan di sini dan bisa dipulihkan kapan saja.
                </p>
              </div>
            </div>
          ) : (
            archivedItems.map((item) => {
              const isConfirming = confirmDeleteId === item.id;
              const isLoading = loadingId === item.id;

              return (
                <div
                  key={item.id}
                  className="p-4 rounded-xl border border-[#ebe8e1] bg-[#ffffff] hover:border-[#2d6a4f]/30 hover:shadow-xs transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h4 className="text-sm font-semibold text-[#16282d] truncate">
                        {item.title}
                      </h4>
                      <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#f0eee6] text-[#73787a] flex items-center gap-1">
                        <Clock className="w-2.5 h-2.5" />
                        Diarsipkan
                      </span>
                    </div>
                    {item.description && (
                      <p className="text-xs text-[#73787a] line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    )}
                    <div className="mt-2 flex items-center gap-1 text-[11px] text-[#73787a]/70">
                      <Calendar className="w-3 h-3" />
                      <span>{formatDate(item.updatedAt)}</span>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center gap-2 shrink-0">
                    {isConfirming ? (
                      <div className="flex items-center gap-1.5 p-1 rounded-xl bg-red-50 border border-red-200 animate-in fade-in duration-150">
                        <span className="text-[11px] font-medium text-red-700 pl-1.5 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 text-red-600" />
                          Hapus permanen?
                        </span>
                        <button
                          type="button"
                          onClick={() => handleHardDelete(item.id)}
                          disabled={isLoading}
                          className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {isLoading ? '...' : 'Ya, Hapus'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 rounded-lg text-xs font-medium text-[#16282d] hover:bg-white transition-colors cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handleRestore(item.id)}
                          disabled={isLoading}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#2d6a4f]/10 text-[#1b4332] text-xs font-semibold hover:bg-[#2d6a4f]/20 transition-colors cursor-pointer disabled:opacity-50"
                          title="Kembalikan ke antrean Backlog"
                        >
                          <RotateCcw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                          <span>Pulihkan</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          disabled={isLoading}
                          className="p-1.5 rounded-xl text-[#73787a] hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          title="Hapus permanen dari database"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[#ebe8e1] bg-[#fcf9f2] flex items-center justify-between text-xs text-[#73787a]">
          <span>Total {archivedItems.length} kurikulum diarsipkan</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-white border border-[#ebe8e1] text-[#16282d] font-semibold hover:bg-[#f6f3ec] transition-colors cursor-pointer shadow-2xs"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
