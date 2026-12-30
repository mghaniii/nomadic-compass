'use client';

import React from 'react';
import type { Deal, PipelineStage } from '@/types';
import {
  Calendar,
  Clock,
  Layers,
  ShieldCheck,
  Zap,
  BookOpen,
  BellRing,
  Sparkles,
  MessageSquare,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { isEditableKanbanDeal } from '@/lib/nglakoni/domain';

interface DealCardProps {
  deal: Deal;
  stage: PipelineStage | null;
  onEdit: (deal: Deal) => void;
  onVerifyProof?: (deal: Deal) => void;
  isOverlay?: boolean;
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString('id-ID', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function initials(name?: string, fallback?: string) {
  const source = (name || fallback || '?').trim();
  if (!source) return '?';
  return source.charAt(0).toUpperCase();
}

export function DealCard({
  deal,
  stage,
  onEdit,
  onVerifyProof,
  isOverlay,
}: DealCardProps) {
  const contactLabel = deal.contact?.name || deal.contact?.phone || 'Pembelajar Mandiri';
  const canEdit = !isOverlay && isEditableKanbanDeal(deal);

  const isStageAksi =
    stage?.name?.toLowerCase().includes('aksi') ||
    stage?.name?.toLowerCase().includes('nglakoni') ||
    stage?.position === 2;

  const isStageKarya =
    stage?.name?.toLowerCase().includes('karya') ||
    stage?.name?.toLowerCase().includes('terverifikasi') ||
    stage?.position === 3 ||
    deal.status === 'won';

  const isStageRenung =
    stage?.name?.toLowerCase().includes('renung') ||
    stage?.name?.toLowerCase().includes('ngroso') ||
    stage?.position === 1;

  // Detect Heutagogic Category
  const rawNotes = deal.notes || '';
  const isCategoryReminder = rawNotes.includes('[Kategori: reminder]');
  const isCategoryAction = rawNotes.includes('[Kategori: action]') || isStageAksi;
  const isCategoryStudy = rawNotes.includes('[Kategori: study]') || (!isCategoryReminder && !isCategoryAction);

  // Extract Motivation Quote from Hermes
  const motMatch = rawNotes.match(/\[Motivasi Hermes:\s*([^\]]+)\]/);
  const motivationQuote = motMatch ? motMatch[1] : null;

  // Format focus minutes
  const focusTimeLabel =
    deal.value && deal.value > 0
      ? `${deal.value} Menit Fokus`
      : '45 Menit Fokus';

  return (
    <div
      onClick={(e) => {
        if (!canEdit) return;
        e.stopPropagation();
        onEdit(deal);
      }}
      title={canEdit ? undefined : 'Misi topik belajar hanya bisa dilihat, tidak dapat diedit'}
      className={cn(
        'group relative w-full rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] pl-4 pr-3.5 py-3.5 text-left shadow-2xs transition-all space-y-2.5',
        isOverlay
          ? 'shadow-xl border-[#2d6a4f]'
          : canEdit
            ? 'cursor-pointer hover:-translate-y-0.5 hover:border-[#cbead9] dark:hover:border-[#2d6a4f] hover:shadow-md'
            : 'cursor-default'
      )}
    >
      {/* 4px Left Accent Bar */}
      <span
        aria-hidden
        className="absolute left-0 top-0 h-full w-1 rounded-l-2xl"
        style={{
          backgroundColor: isCategoryReminder
            ? '#4338ca'
            : isCategoryAction
            ? '#d97706'
            : stage?.color ?? '#2d6a4f',
        }}
      />

      {/* Category & Status Header Badges */}
      <div className="flex items-center justify-between gap-1.5 flex-wrap">
        {/* Category Pill */}
        {isCategoryReminder ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#4338ca]/10 dark:bg-[#4338ca]/20 px-2 py-0.5 text-[9px] font-bold text-[#4338ca] dark:text-indigo-400 border border-[#4338ca]/20">
            <BellRing className="w-2.5 h-2.5" />
            <span>Pengingat Agenda</span>
          </span>
        ) : isCategoryAction ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#d97706]/10 dark:bg-[#d97706]/20 px-2 py-0.5 text-[9px] font-bold text-[#d97706] dark:text-amber-400 border border-[#d97706]/20">
            <Zap className="w-2.5 h-2.5" />
            <span>Aksi Nyata</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#2d6a4f]/10 dark:bg-[#2d6a4f]/20 px-2 py-0.5 text-[9px] font-bold text-[#2d6a4f] dark:text-[#95d5b2] border border-[#2d6a4f]/20">
            <BookOpen className="w-2.5 h-2.5" />
            <span>Misi Belajar</span>
          </span>
        )}

        {/* Stage Status Pill */}
        {isStageKarya ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#cbead9] dark:bg-[#1b4332] px-2 py-0.5 text-[9px] font-bold text-[#2d6a4f] dark:text-[#95d5b2] border border-[#afcdbd] dark:border-white/10">
            <ShieldCheck className="h-3 w-3 text-[#2d6a4f] dark:text-[#95d5b2]" />
            Terverifikasi
          </span>
        ) : isStageAksi ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#d97706]/15 dark:bg-[#d97706]/20 px-2 py-0.5 text-[9px] font-bold text-[#d97706] dark:text-amber-400">
            <span className="h-1.5 w-1.5 rounded-full bg-[#d97706] dark:bg-amber-400 animate-pulse" />
            Nglakoni
          </span>
        ) : isStageRenung ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#ebe8e1] dark:bg-[#152327] px-2 py-0.5 text-[9px] font-medium text-[#424849] dark:text-[#8ea5a0]">
            Refleksi
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#f0eee6] dark:bg-[#152327] px-2 py-0.5 text-[9px] font-medium text-[#73787a] dark:text-[#8ea5a0]">
            Paham
          </span>
        )}
      </div>

      {/* Mission Title */}
      <h4
        className={cn(
          'text-xs sm:text-[13px] font-bold leading-snug text-[#16282d] dark:text-[#e5ede9] break-words transition-colors',
          canEdit && 'group-hover:text-[#2d6a4f] dark:group-hover:text-[#95d5b2]',
        )}
      >
        {deal.title}
      </h4>

      {/* Motivation Snippet (if generated by Hermes) */}
      {motivationQuote && (
        <div className="rounded-xl bg-[#cbead9]/25 dark:bg-[#1b4332]/25 border border-[#2d6a4f]/15 dark:border-white/10 p-2 text-[10px] text-[#16282d]/80 dark:text-[#e5ede9]/80 leading-relaxed italic line-clamp-2">
          <span className="font-bold text-[#2d6a4f] dark:text-[#95d5b2] not-italic mr-1">Hermes:</span>
          &ldquo;{motivationQuote}&rdquo;
        </div>
      )}

      {/* Learner & Schedule Footer */}
      <div className="pt-2 border-t border-[#f0eee6] dark:border-white/10 flex items-center justify-between text-xs">
        {isCategoryReminder ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#4338ca] dark:text-indigo-400">
            <BellRing className="h-3 w-3 text-[#4338ca] dark:text-indigo-400" />
            <span>Pengingat Agenda</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-[#2d6a4f] dark:text-[#95d5b2]">
            <Clock className="h-3 w-3" />
            {focusTimeLabel}
          </span>
        )}

        {deal.expected_close_date && (
          <span className="flex items-center gap-1 text-[10px] font-mono text-[#73787a] dark:text-[#8ea5a0]">
            <Calendar className="h-3 w-3" />
            {formatDate(deal.expected_close_date)}
          </span>
        )}
      </div>

      {/* Action Trigger for 3-Layer Proof on Stage 03 */}
      {isStageAksi && onVerifyProof && (
        <div className="pt-1.5 border-t border-[#f0eee6] dark:border-white/10">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onVerifyProof(deal);
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#16282d] dark:bg-[#2d6a4f] text-white hover:bg-[#2c3e43] dark:hover:bg-[#1b4332] text-[10px] font-bold shadow-2xs transition-all cursor-pointer"
          >
            <Layers className="h-3 w-3 text-[#cbead9]" />
            <span>Uji Bukti (3-Layer Proof)</span>
          </button>
        </div>
      )}
    </div>
  );
}
