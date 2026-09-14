'use client';

import { useState } from 'react';
import {
  Clock,
  Sparkles,
  Brain,
  Network,
  FileEdit,
  ArrowRight,
  CheckCircle,
} from 'lucide-react';
import type { LearningTargetBacklog } from '@/lib/horizon/types';
import { cn } from '@/lib/utils';

interface BacklogCurriculumGridProps {
  backlog: LearningTargetBacklog[];
  onStartTarget?: (targetId: string) => void;
}

export function BacklogCurriculumGrid({
  backlog,
  onStartTarget,
}: BacklogCurriculumGridProps) {
  const [startedTargets, setStartedTargets] = useState<Record<string, boolean>>({});

  const handleStart = (id: string) => {
    setStartedTargets((prev) => ({ ...prev, [id]: true }));
    onStartTarget?.(id);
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
            Daftar kurikulum yang diantrekan olehmu atau dipecah otomatis oleh Hermes AI saat eksplorasi mandiri.
          </p>
        </div>

        <button
          type="button"
          className="inline-flex items-center gap-1 text-[#496457] text-xs font-semibold hover:text-[#16282d] transition-colors self-start sm:self-auto"
        >
          <span>Lihat Semua Arsip</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Backlog Card Mosaic / Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {backlog.map((item) => {
          const isStarted = startedTargets[item.id];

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
                  <span className="text-[11px] text-[#73787a]">
                    {item.moduleCountLabel}
                  </span>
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
                  className={cn(
                    'px-3 py-1 rounded-lg text-xs font-semibold transition-colors',
                    isStarted
                      ? 'bg-[#cbead9] text-[#496457] flex items-center gap-1'
                      : 'bg-[#f0eee6] hover:bg-[#ebe8e1] text-[#16282d]'
                  )}
                >
                  {isStarted ? (
                    <>
                      <CheckCircle className="h-3 w-3" />
                      <span>Aktif</span>
                    </>
                  ) : (
                    item.ctaLabel
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
