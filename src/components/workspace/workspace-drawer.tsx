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
        className="w-full sm:max-w-2xl lg:max-w-3xl overflow-y-auto p-5 sm:p-7 bg-[#fcf9f2] border-l border-[#ebe8e1] shadow-2xl"
      >
        {/* Unified Compact Header */}
        <SheetHeader className="pb-4 border-b border-[#ebe8e1] flex flex-col gap-2.5">
          {/* Row 1: Breadcrumb Category & Stepper Navigation */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#496457] flex items-center gap-1.5 shrink-0">
              <Compass className="h-3.5 w-3.5 text-[#496457]" />
              Workspace Heutagogy
            </span>

            {/* Stepper Indicator with Highlighted Current Module */}
            <div className="flex items-center gap-1 text-[10px] font-semibold text-[#73787a] shrink-0 bg-[#ebe8e1]/70 px-2 py-0.5 rounded-lg">
              <span
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors ${
                  modNum === '01'
                    ? 'bg-[#cbead9] text-[#16282d] font-bold ring-1 ring-[#496457]/30'
                    : 'text-[#496457]'
                }`}
              >
                <CheckCircle2 className="h-3 w-3" /> M01
              </span>
              <span className="text-[#dcd9d0]">—</span>
              <span
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors ${
                  modNum === '02'
                    ? 'bg-[#cbead9] text-[#16282d] font-bold ring-1 ring-[#496457]/30'
                    : 'text-[#496457]'
                }`}
              >
                <CheckCircle2 className="h-3 w-3" /> M02
              </span>
              <span className="text-[#dcd9d0]">—</span>
              <span
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors ${
                  modNum === '03'
                    ? 'bg-[#cbead9] text-[#16282d] font-bold ring-1 ring-[#496457]/30'
                    : isCompleted
                    ? 'text-[#496457]'
                    : 'text-[#793019]'
                }`}
              >
                {isCompleted ? <CheckCircle2 className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />} M03
              </span>
            </div>
          </div>

          {/* Row 2: Target Topic Context */}
          <div className="flex items-center gap-1.5 text-xs text-[#73787a] min-w-0">
            <span className="text-[10px] uppercase font-bold tracking-wider text-[#73787a] shrink-0 bg-[#ebe8e1]/50 px-1.5 py-0.5 rounded">
              Topik
            </span>
            <span className="font-semibold text-[#16282d] truncate" title={topicTitle}>
              {topicTitle}
            </span>
          </div>

          {/* Row 3: Module Badges & Status */}
          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
            <span className="text-[11px] font-mono uppercase font-bold text-[#496457] tracking-wider bg-[#cbead9]/50 px-2.5 py-0.5 rounded-md">
              {moduleData.typeLabel}
            </span>
            <span className="text-[11px] text-[#73787a]">•</span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#496457]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {modNum === '01'
                ? 'Lulus Evaluasi Sokratis'
                : modNum === '02'
                ? 'Karya Terverifikasi 3-Layer'
                : 'Retensi Terkonsolidasi'}
            </span>
            <span className="text-[11px] text-[#73787a]">•</span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#ee8b6d] bg-[#fdf2e9] px-2 py-0.5 rounded-md border border-[#ee8b6d]/30 whitespace-nowrap">
              <Sparkles className="h-3 w-3" />
              +{moduleData.xpAwarded || (modNum === '01' ? 100 : 150)} XP
            </span>
          </div>

          {/* Row 4: Main Module Title */}
          <SheetTitle className="text-lg sm:text-xl md:text-2xl font-bold text-[#16282d] tracking-tight leading-snug">
            {moduleData.title}
          </SheetTitle>

          {/* Contextual Sub-Tabs */}
          <div className="flex items-center gap-1.5 pt-2 flex-wrap">
            {/* Modul 01 Sub-Tabs */}
            {modNum === '01' && (
              <div className="flex items-center bg-[#ebe8e1] p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setActiveTab('dialog')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'dialog'
                      ? 'bg-white text-[#16282d] shadow-2xs'
                      : 'text-[#73787a] hover:text-[#16282d]'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5 text-[#496457]" />
                  <span>Dialog Nalar Sokratis</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('checklist')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'checklist'
                      ? 'bg-white text-[#16282d] shadow-2xs'
                      : 'text-[#73787a] hover:text-[#16282d]'
                  }`}
                >
                  <CheckSquare className="h-3.5 w-3.5 text-[#496457]" />
                  <span>Checklist Konsep (3/3)</span>
                </button>
              </div>
            )}

            {/* Modul 02 Sub-Tabs */}
            {modNum === '02' && (
              <div className="flex items-center bg-[#ebe8e1] p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setActiveTab('proof')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'proof'
                      ? 'bg-white text-[#16282d] shadow-2xs'
                      : 'text-[#73787a] hover:text-[#16282d]'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-[#496457]" />
                  <span>Artefak Fisik &amp; OCR</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('cross_exam')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'cross_exam'
                      ? 'bg-white text-[#16282d] shadow-2xs'
                      : 'text-[#73787a] hover:text-[#16282d]'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5 text-[#496457]" />
                  <span>Uji Silang Karya</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('checklist')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'checklist'
                      ? 'bg-white text-[#16282d] shadow-2xs'
                      : 'text-[#73787a] hover:text-[#16282d]'
                  }`}
                >
                  <CheckSquare className="h-3.5 w-3.5 text-[#496457]" />
                  <span>Checklist Proyek</span>
                </button>
              </div>
            )}

            {/* Modul 03 Sub-Tabs */}
            {modNum === '03' && isCompleted && (
              <div className="flex items-center bg-[#ebe8e1] p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setActiveTab('completed')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'completed'
                      ? 'bg-white text-[#16282d] shadow-2xs'
                      : 'text-[#73787a] hover:text-[#16282d]'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5 text-[#496457]" />
                  <span>Kebugaran Retensi (100%)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('review')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'review'
                      ? 'bg-white text-[#16282d] shadow-2xs'
                      : 'text-[#73787a] hover:text-[#16282d]'
                  }`}
                >
                  <Brain className="h-3.5 w-3.5 text-[#496457]" />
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
