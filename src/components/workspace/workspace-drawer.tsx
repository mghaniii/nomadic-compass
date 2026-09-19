'use client';

import React, { useState, useEffect } from 'react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Brain,
  CheckCircle2,
  Sparkles,
  Compass,
  MessageSquare,
  FileCheck,
  ShieldCheck,
  CheckSquare,
  Zap,
} from 'lucide-react';
import { WorkspaceCompletedState } from './workspace-completed-state';
import { WorkspaceActiveState } from './workspace-active-state';
import type { WorkspaceDrawerProps } from './types';

export function WorkspaceDrawer({
  isOpen,
  onClose,
  moduleData,
  topicTitle = 'Topik Pembelajaran',
  topicId,
  onNextModule,
  onAudioAnswer,
}: WorkspaceDrawerProps) {
  // Tabs:
  // For Modul 01: 'dialog' | 'checklist'
  // For Modul 02: 'proof' | 'cross_exam' | 'checklist'
  // For Modul 03: 'completed' | 'review'
  const [activeTab, setActiveTab] = useState<string>('dialog');

  useEffect(() => {
    if (!moduleData) return;
    if (moduleData.moduleNumber === '01') {
      setActiveTab('dialog');
    } else if (moduleData.moduleNumber === '02') {
      setActiveTab('proof');
    } else {
      setActiveTab(moduleData.status === 'completed' ? 'completed' : 'review');
    }
  }, [moduleData]);

  if (!moduleData) return null;

  const isCompleted = moduleData.status === 'completed';
  const modNum = moduleData.moduleNumber;

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-2xl lg:max-w-3xl overflow-y-auto p-5 sm:p-7 bg-[#fcf9f2] dark:bg-[#0c1416] border-l border-[#ebe8e1] dark:border-white/10 shadow-2xl text-[#16282d] dark:text-[#e5ede9]"
      >
        {/* Unified Compact Header */}
        <SheetHeader className="pb-4 border-b border-[#ebe8e1] dark:border-white/10 flex flex-col gap-2.5">
          {/* Row 1: Breadcrumb Category & Stepper Navigation */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#496457] dark:text-[#95d5b2] flex items-center gap-1.5 shrink-0">
              <Compass className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
              Workspace Heutagogy
            </span>

            {/* Stepper Indicator with Highlighted Current Module */}
            <div className="flex items-center gap-1 text-[10px] font-semibold text-[#73787a] dark:text-[#8ea5a0] shrink-0 bg-[#ebe8e1]/70 dark:bg-[#152327] px-2 py-0.5 rounded-lg border border-transparent dark:border-white/5">
              <span
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors ${
                  modNum === '01'
                    ? 'bg-[#cbead9] dark:bg-[#1b4332] text-[#16282d] dark:text-[#e5ede9] font-bold ring-1 ring-[#496457]/30 dark:ring-[#52b788]/30'
                    : 'text-[#496457] dark:text-[#95d5b2]'
                }`}
              >
                <CheckCircle2 className="h-3 w-3" /> M01
              </span>
              <span className="text-[#dcd9d0] dark:text-white/20">—</span>
              <span
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors ${
                  modNum === '02'
                    ? 'bg-[#cbead9] dark:bg-[#1b4332] text-[#16282d] dark:text-[#e5ede9] font-bold ring-1 ring-[#496457]/30 dark:ring-[#52b788]/30'
                    : 'text-[#496457] dark:text-[#95d5b2]'
                }`}
              >
                <CheckCircle2 className="h-3 w-3" /> M02
              </span>
              <span className="text-[#dcd9d0] dark:text-white/20">—</span>
              <span
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors ${
                  modNum === '03'
                    ? 'bg-[#cbead9] dark:bg-[#1b4332] text-[#16282d] dark:text-[#e5ede9] font-bold ring-1 ring-[#496457]/30 dark:ring-[#52b788]/30'
                    : isCompleted
                    ? 'text-[#496457] dark:text-[#95d5b2]'
                    : 'text-[#793019] dark:text-[#ee8b6d]'
                }`}
              >
                {isCompleted ? <CheckCircle2 className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />} M03
              </span>
            </div>
          </div>

          {/* Row 2: Target Topic Context */}
          <div className="flex items-center gap-1.5 text-xs text-[#73787a] dark:text-[#8ea5a0] min-w-0">
            <span className="text-[10px] uppercase font-bold tracking-wider text-[#73787a] dark:text-[#8ea5a0] shrink-0 bg-[#ebe8e1]/50 dark:bg-[#152327] px-1.5 py-0.5 rounded">
              Topik
            </span>
            <span className="font-semibold text-[#16282d] dark:text-[#e5ede9] truncate" title={topicTitle}>
              {topicTitle}
            </span>
          </div>

          {/* Row 3: Module Badges & Status */}
          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
            <span className="text-[11px] font-mono uppercase font-bold text-[#496457] dark:text-[#95d5b2] tracking-wider bg-[#cbead9]/50 dark:bg-[#1b4332]/50 px-2.5 py-0.5 rounded-md">
              {moduleData.typeLabel}
            </span>
            <span className="text-[11px] text-[#73787a] dark:text-[#8ea5a0]">•</span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#496457] dark:text-[#95d5b2]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {modNum === '01'
                ? 'Lulus Evaluasi Sokratis'
                : modNum === '02'
                ? 'Karya Terverifikasi 3-Layer'
                : 'Retensi Terkonsolidasi'}
            </span>
            <span className="text-[11px] text-[#73787a] dark:text-[#8ea5a0]">•</span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#ee8b6d] bg-[#fdf2e9] dark:bg-[#422218]/40 px-2 py-0.5 rounded-md border border-[#ee8b6d]/30 whitespace-nowrap">
              <Sparkles className="h-3 w-3" />
              +{moduleData.xpAwarded || (modNum === '01' ? 100 : 150)} XP
            </span>
          </div>

          {/* Row 4: Main Module Title */}
          <SheetTitle className="text-lg sm:text-xl md:text-2xl font-bold text-[#16282d] dark:text-[#e5ede9] tracking-tight leading-snug">
            {moduleData.title}
          </SheetTitle>

          {/* Contextual Sub-Tabs */}
          <div className="flex items-center gap-1.5 pt-2 flex-wrap">
            {/* Modul 01 Sub-Tabs */}
            {modNum === '01' && (
              <div className="flex items-center bg-[#ebe8e1] dark:bg-[#152327] p-1 rounded-xl border border-transparent dark:border-white/5">
                <button
                  type="button"
                  onClick={() => setActiveTab('dialog')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'dialog'
                      ? 'bg-white dark:bg-[#101c1e] text-[#16282d] dark:text-[#e5ede9] shadow-2xs'
                      : 'text-[#73787a] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9]'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
                  <span>Dialog Nalar Sokratis</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('checklist')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'checklist'
                      ? 'bg-white dark:bg-[#101c1e] text-[#16282d] dark:text-[#e5ede9] shadow-2xs'
                      : 'text-[#73787a] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9]'
                  }`}
                >
                  <CheckSquare className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
                  <span>Checklist Konsep (3/3)</span>
                </button>
              </div>
            )}

            {/* Modul 02 Sub-Tabs */}
            {modNum === '02' && (
              <div className="flex items-center bg-[#ebe8e1] dark:bg-[#152327] p-1 rounded-xl border border-transparent dark:border-white/5">
                <button
                  type="button"
                  onClick={() => setActiveTab('proof')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'proof'
                      ? 'bg-white dark:bg-[#101c1e] text-[#16282d] dark:text-[#e5ede9] shadow-2xs'
                      : 'text-[#73787a] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9]'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
                  <span>Artefak Fisik &amp; OCR</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('cross_exam')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'cross_exam'
                      ? 'bg-white dark:bg-[#101c1e] text-[#16282d] dark:text-[#e5ede9] shadow-2xs'
                      : 'text-[#73787a] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9]'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
                  <span>Uji Silang Karya</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('checklist')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'checklist'
                      ? 'bg-white dark:bg-[#101c1e] text-[#16282d] dark:text-[#e5ede9] shadow-2xs'
                      : 'text-[#73787a] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9]'
                  }`}
                >
                  <CheckSquare className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
                  <span>Checklist Proyek</span>
                </button>
              </div>
            )}

            {/* Modul 03 Sub-Tabs */}
            {modNum === '03' && isCompleted && (
              <div className="flex items-center bg-[#ebe8e1] dark:bg-[#152327] p-1 rounded-xl border border-transparent dark:border-white/5">
                <button
                  type="button"
                  onClick={() => setActiveTab('completed')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'completed'
                      ? 'bg-white dark:bg-[#101c1e] text-[#16282d] dark:text-[#e5ede9] shadow-2xs'
                      : 'text-[#73787a] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9]'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
                  <span>Kebugaran Retensi (100%)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('review')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'review'
                      ? 'bg-white dark:bg-[#101c1e] text-[#16282d] dark:text-[#e5ede9] shadow-2xs'
                      : 'text-[#73787a] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9]'
                  }`}
                >
                  <Brain className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
                  <span>Uji Ulang Recall</span>
                </button>
              </div>
            )}
          </div>
        </SheetHeader>

        {/* Main Content Body */}
        <div className="py-4">
          {modNum === '03' && activeTab === 'review' ? (
            <WorkspaceActiveState
              moduleData={moduleData}
              topicTitle={topicTitle}
              topicId={topicId}
              onAudioAnswer={onAudioAnswer}
              onCompleted={() => {
                setActiveTab('completed');
                if (onNextModule) onNextModule();
              }}
            />
          ) : (
            <WorkspaceCompletedState
              moduleData={moduleData}
              topicTitle={topicTitle}
              topicId={topicId}
              activeTab={activeTab}
              onNextModule={onNextModule}
            />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
