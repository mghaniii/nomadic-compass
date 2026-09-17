'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  BookOpen,
  ShieldCheck,
  Zap,
  CheckCircle2,
  Compass,
  Layers,
  HelpCircle,
  ArrowUpRight,
  PanelRightClose,
  ChevronDown,
  Check,
  Lock,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export interface TopicSummary {
  id: string;
  title: string;
  description?: string;
  status: string;
}

export interface PedagogicalFlowData {
  ngerti: {
    isPassed: boolean;
    score: number;
    coveredCount: number;
    totalCount: number;
  };
  nglakoni: {
    isUnlocked: boolean;
    isVerified: boolean;
    status: 'locked' | 'ready' | 'pending' | 'verified';
    missionTitle?: string;
    proofId?: string;
    observations?: string;
  };
  ngroso: {
    isUnlocked: boolean;
    hasReflection: boolean;
    confidenceRating?: number | null;
    retentionRate: number; // 0 - 100%
    activeRecallCount: number;
    dueReviewCount: number;
  };
}

export interface HermesStatusData {
  enabled: boolean;
  apiStatus: 'online' | 'offline';
  workerStatus: 'healthy' | 'stale' | 'unknown' | 'disabled';
  evaluationStatus: string;
  pendingJobs: number;
  processingJobs: number;
}

interface LearningContextSidebarProps {
  activeTopic?: string;
  topicId?: string;
  topicDescription?: string;
  availableTopics?: TopicSummary[];
  pedagogicalFlow?: PedagogicalFlowData;
  isSwitchingTopic?: boolean;
  onSwitchTopic?: (topicId: string) => void;
  subtopics?: string[];
  coveredSubtopics?: string[];
  modules?: Array<{ moduleNumber: string; title: string; status: string; typeLabel?: string }>;
  isCompleted?: boolean;
  score?: number;
  hermesStatus?: HermesStatusData | null;
  onSelectPrompt?: (promptText: string) => void;
  onCollapse?: () => void;
  onOpenQuiz?: () => void;
  className?: string;
}

export function LearningContextSidebar({
  activeTopic = 'Pilih atau Buat Target Belajar Baru',
  topicId,
  topicDescription = 'Mulai sprint belajar mandiri dari kurikulum Peta Langkah Belajar.',
  availableTopics = [],
  pedagogicalFlow,
  isSwitchingTopic = false,
  onSwitchTopic,
  subtopics = [],
  coveredSubtopics = [],
  modules = [],
  isCompleted = false,
  score = 0,
  hermesStatus,
  onSelectPrompt,
  onCollapse,
  onOpenQuiz,
  className,
}: LearningContextSidebarProps) {
  const [isTopicDropdownOpen, setIsTopicDropdownOpen] = useState(false);
  const totalSubtopics = subtopics.length;
  const coveredCount = coveredSubtopics.length;
  const progressPercent = totalSubtopics > 0 ? Math.round((coveredCount / totalSubtopics) * 100) : 0;
  const minToPass = Math.ceil(totalSubtopics * 0.7);

  const mod01 = modules.find((m) => m.moduleNumber === '01');
  const mod02 = modules.find((m) => m.moduleNumber === '02');
  const mod03 = modules.find((m) => m.moduleNumber === '03');

  const mod01Done = isCompleted || mod01?.status === 'completed';
  const mod02Active = mod02?.status === 'active' || mod01Done;

  // Real Supabase-backed pedagogical flow metrics
  const ngertiPassed = pedagogicalFlow?.ngerti?.isPassed ?? mod01Done;
  const ngertiScore =
    pedagogicalFlow?.ngerti?.score !== undefined
      ? Math.round(pedagogicalFlow.ngerti.score * 100)
      : score
      ? Math.round(score * 100)
      : ngertiPassed
      ? 100
      : 0;
  const ngertiCovered = pedagogicalFlow?.ngerti?.coveredCount ?? coveredCount;
  const ngertiTotal = pedagogicalFlow?.ngerti?.totalCount ?? (totalSubtopics || 5);

  const nglakoniUnlocked = pedagogicalFlow?.nglakoni?.isUnlocked ?? (mod02Active || ngertiPassed);
  const nglakoniVerified = pedagogicalFlow?.nglakoni?.isVerified ?? (mod02?.status === 'completed');
  const nglakoniStatus =
    pedagogicalFlow?.nglakoni?.status ??
    (nglakoniVerified ? 'verified' : nglakoniUnlocked ? 'ready' : 'locked');
  const missionTitle = pedagogicalFlow?.nglakoni?.missionTitle || activeTopic;

  const ngrosoUnlocked = pedagogicalFlow?.ngroso?.isUnlocked ?? (nglakoniVerified || mod03?.status === 'active');
  const hasReflection = pedagogicalFlow?.ngroso?.hasReflection ?? false;
  const retentionRate = pedagogicalFlow?.ngroso?.retentionRate ?? 85;
  const activeRecallCount = pedagogicalFlow?.ngroso?.activeRecallCount ?? 0;

  const completedStages = (ngertiPassed ? 1 : 0) + (nglakoniVerified ? 1 : 0) + (hasReflection ? 1 : 0);
  const hermesIndicator = !hermesStatus
    ? { label: 'Memeriksa', className: 'bg-[#f4efe4] text-[#16282d]/60 border-[#16282d]/10' }
    : !hermesStatus.enabled
      ? { label: 'Dinonaktifkan', className: 'bg-[#f4efe4] text-[#16282d]/60 border-[#16282d]/10' }
      : hermesStatus.evaluationStatus === 'queued' ||
          hermesStatus.evaluationStatus === 'processing' ||
          hermesStatus.pendingJobs > 0 ||
          hermesStatus.processingJobs > 0
        ? { label: 'Validasi mendalam', className: 'bg-amber-50 text-amber-700 border-amber-200' }
        : hermesStatus.workerStatus !== 'healthy' || hermesStatus.apiStatus !== 'online'
          ? { label: 'Validasi tertunda', className: 'bg-red-50 text-red-700 border-red-200' }
          : { label: 'Siap', className: 'bg-[#cbead9]/35 text-[#2d6a4f] border-[#2d6a4f]/15' };

  const quickPrompts = [
    {
      icon: HelpCircle,
      label: 'Uji Pemahaman Sokratis',
      prompt: `Tolong uji pemahaman saya tentang ${activeTopic} dengan pertanyaan reflektif bertahap.`,
      subtext: 'Bimbingan dialektika /sokratis',
      tag: 'Reflektif',
    },
    {
      icon: Sparkles,
      label: 'Jelaskan Analogi Sehari-hari',
      prompt: `Berikan analogi sederhana dari kehidupan sehari-hari untuk menjelaskan konsep ${activeTopic}.`,
      subtext: 'Gaya santai & mudah dicerna',
      tag: 'Analogi',
    },
    {
      icon: Layers,
      label: 'Tantang Kasus Nyata',
      prompt: `Berikan saya satu skenario masalah nyata di mana konsep ${activeTopic} harus diterapkan.`,
      subtext: 'Persiapan aksi nyata (Nglakoni)',
      tag: 'Praktik',
    },
    {
      icon: BookOpen,
      label: 'Mode Kuliah (Langsung Tuntas)',
      prompt: `Tolong jelaskan konsep ${activeTopic} secara komprehensif dari dasar sampai tuntas tanpa tanya balik.`,
      subtext: 'Penjelasan langsung tanpa jeda',
      tag: 'Direct',
    },
  ];

  return (
    <aside
      className={cn(
        'w-full bg-white flex flex-col h-full overflow-y-auto dialectic-scrollbar p-5 gap-5 select-none shrink-0',
        className
      )}
    >
      {/* Executive Header */}
      <div className="flex items-center justify-between pb-3.5 border-b border-[#16282d]/08">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#16282d] text-[#fcf9f2] flex items-center justify-center shadow-xs">
            <Compass className="w-4 h-4 text-[#95d5b2]" />
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#16282d]">
              Konteks Dialektika
            </h3>
            <p className="text-[10px] text-[#16282d]/50 font-mono">Pamong Belajar Mandiri</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={cn(
              'text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md border',
              hermesIndicator.className
            )}
            title="Status validasi mendalam Hermes"
          >
            {hermesIndicator.label}
          </span>
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              title="Ciutkan ke Bilah Ikon (Layar Luas)"
              className="p-1.5 rounded-lg text-[#16282d]/50 hover:text-[#16282d] hover:bg-[#16282d]/06 transition-colors"
            >
              <PanelRightClose className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Card 1: Fokus Materi Sprint Aktif (Bento Style) */}
      <div className="p-4 rounded-2xl bg-[#fcf9f2] border border-[#16282d]/08 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#2d6a4f] uppercase tracking-wider">
            <span className="w-1.5 h-1.5 rounded-full bg-[#2d6a4f] animate-pulse" />
            {isCompleted ? 'Modul 01 Tuntas' : 'Sprint Belajar Aktif'}
          </div>
          {score > 0 && (
            <span className="text-[10px] font-mono font-bold text-[#2d6a4f] bg-[#2d6a4f]/10 px-2 py-0.5 rounded-md">
              Skor: {Math.round(score * 100)}%
            </span>
          )}
        </div>

        {/* Interactive Topic Selector Dropdown */}
        {availableTopics.length > 0 && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsTopicDropdownOpen((prev) => !prev)}
              disabled={isSwitchingTopic}
              className="w-full flex items-center justify-between p-2 rounded-xl bg-white border border-[#16282d]/10 hover:border-[#2d6a4f]/40 hover:bg-[#faf8f5] transition-all text-left shadow-2xs group"
            >
              <div className="flex items-center gap-2 overflow-hidden flex-1 mr-1">
                <Compass className="w-3.5 h-3.5 text-[#2d6a4f] shrink-0 group-hover:rotate-45 transition-transform" />
                <span className="text-[11px] font-bold text-[#16282d] truncate">
                  {isSwitchingTopic ? 'Beralih kurikulum...' : activeTopic}
                </span>
              </div>
              <ChevronDown
                className={cn(
                  'w-3.5 h-3.5 text-[#16282d]/50 transition-transform shrink-0',
                  isTopicDropdownOpen && 'rotate-180'
                )}
              />
            </button>

            {isTopicDropdownOpen && (
              <div className="absolute z-30 top-full mt-1.5 left-0 right-0 bg-white border border-[#16282d]/12 rounded-xl shadow-lg p-1.5 space-y-1 max-h-56 overflow-y-auto dialectic-scrollbar animate-in fade-in slide-in-from-top-1 duration-150">
                <div className="px-2 py-1 text-[9px] font-mono uppercase tracking-wider text-[#16282d]/45 font-bold border-b border-[#16282d]/06 flex items-center justify-between">
                  <span>Pilih Kurikulum Belajar</span>
                  <span className="text-[#2d6a4f] font-mono">{availableTopics.length} Topik</span>
                </div>
                {availableTopics.map((topic) => {
                  const isCurrent = topic.id === topicId || topic.title === activeTopic;
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      onClick={() => {
                        setIsTopicDropdownOpen(false);
                        if (!isCurrent && onSwitchTopic) {
                          onSwitchTopic(topic.id);
                        }
                      }}
                      className={cn(
                        'w-full text-left p-2 rounded-lg text-xs flex items-center justify-between transition-colors',
                        isCurrent
                          ? 'bg-[#cbead9]/35 text-[#1b4332] font-bold'
                          : 'hover:bg-[#f6f3ec] text-[#16282d]/80'
                      )}
                    >
                      <span className="truncate pr-2">{topic.title}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {topic.status === 'active' && (
                          <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-[#2d6a4f]/10 text-[#2d6a4f] font-semibold">
                            Aktif
                          </span>
                        )}
                        {isCurrent && <Check className="w-3.5 h-3.5 text-[#2d6a4f]" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div>
          <h4 className="text-xs font-bold text-[#16282d] leading-snug">
            {activeTopic}
          </h4>
          <p className="text-[11px] text-[#16282d]/65 mt-1 leading-relaxed line-clamp-3">
            {topicDescription}
          </p>
        </div>

        {/* Mini progress bar */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-[10px] font-mono text-[#16282d]/60">
            <span>Cakupan Sub-Topik</span>
            <span className="font-bold text-[#2d6a4f]">
              {coveredCount}/{totalSubtopics} ({progressPercent}%)
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#16282d]/10 overflow-hidden">
            <div
              className="h-full bg-[#2d6a4f] rounded-full transition-all duration-500"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <div className="text-[9px] text-[#16282d]/45">
            Syarat lulus: minimal {minToPass} sub-topik teruji (70%)
          </div>
        </div>
      </div>

      {/* Card 2: Sub-Topik yang Diuji Hermes */}
      {subtopics.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#16282d]/50">
              Area Materi yang Diuji
            </h4>
            <span className="text-[10px] font-mono text-[#2d6a4f]">
              {coveredCount}/{totalSubtopics}
            </span>
          </div>

          <div className="space-y-1.5 max-h-56 overflow-y-auto dialectic-scrollbar pr-1">
            {subtopics.map((st, i) => {
              const isCovered = coveredSubtopics.includes(st);
              return (
                <div
                  key={i}
                  onClick={() => {
                    if (!isCovered && onSelectPrompt) {
                      onSelectPrompt(`Mari kita dalami sub-topik ini: ${st}`);
                    }
                  }}
                  className={cn(
                    'p-2 rounded-xl text-[11px] leading-relaxed flex items-start gap-2 border transition-all cursor-pointer',
                    isCovered
                      ? 'bg-[#cbead9]/30 border-[#2d6a4f]/25 text-[#1b4332]'
                      : 'bg-white border-[#16282d]/08 text-[#16282d]/80 hover:bg-[#f6f3ec] hover:border-[#2d6a4f]/30'
                  )}
                  title={isCovered ? 'Sub-topik sudah terbukti dikuasai' : 'Klik untuk mengajukan pertanyaan tentang sub-topik ini'}
                >
                  {isCovered ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#2d6a4f] shrink-0 mt-0.5" />
                  ) : (
                    <span className="w-3.5 h-3.5 rounded-full border border-[#16282d]/30 shrink-0 mt-0.5" />
                  )}
                  <span className={cn('flex-1', isCovered ? 'line-through text-[#1b4332]/70' : 'font-medium')}>
                    {st}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Card 3: Peta Alur Tri-Nga (Ki Hadjar Dewantara) */}
      <div className="p-4 rounded-2xl bg-[#fcf9f2] border border-[#16282d]/10 shadow-2xs space-y-3.5">
        {/* Header & Milestone Status */}
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-1.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#16282d]">
                Alur Pedagogis Tri-Nga
              </h4>
            </div>
            <p className="text-[10px] text-[#16282d]/50 font-medium">
              Ki Hadjar Dewantara • Nomadic Compass
            </p>
          </div>
          <span
            className={cn(
              'text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border',
              completedStages === 3
                ? 'bg-[#2d6a4f]/15 border-[#2d6a4f]/30 text-[#2d6a4f]'
                : completedStages > 0
                ? 'bg-[#d97706]/15 border-[#d97706]/30 text-[#d97706]'
                : 'bg-[#16282d]/05 border-[#16282d]/10 text-[#16282d]/60'
            )}
          >
            {completedStages === 3 ? '🏆 3/3 Paripurna' : `${completedStages}/3 Selesai`}
          </span>
        </div>

        {/* 3-Segment Progress Bar */}
        <div className="grid grid-cols-3 gap-1.5 h-1.5 w-full">
          <div
            className={cn(
              'rounded-full transition-all duration-500',
              ngertiPassed ? 'bg-[#2d6a4f]' : 'bg-[#16282d]/15'
            )}
          />
          <div
            className={cn(
              'rounded-full transition-all duration-500',
              nglakoniVerified ? 'bg-[#2d6a4f]' : nglakoniUnlocked ? 'bg-[#d97706]' : 'bg-[#16282d]/15'
            )}
          />
          <div
            className={cn(
              'rounded-full transition-all duration-500',
              hasReflection ? 'bg-[#2d6a4f]' : ngrosoUnlocked ? 'bg-[#3b82f6]' : 'bg-[#16282d]/15'
            )}
          />
        </div>

        {/* Stepper Timeline Container */}
        <div className="relative pl-6 space-y-3.5 pt-1">
          {/* Step 1: Ngerti (Paham) */}
          <div className="relative">
            {/* Dynamic Connector to Step 2 */}
            <div
              className={cn(
                'absolute -left-[15px] top-6 bottom-[-14px] transition-all duration-300',
                ngertiPassed
                  ? 'w-0.5 bg-[#2d6a4f]'
                  : 'w-0 border-l border-dashed border-[#16282d]/25'
              )}
            />

            <div
              className={cn(
                'absolute -left-6 top-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ring-4 ring-[#fcf9f2] shadow-xs transition-all z-10',
                ngertiPassed ? 'bg-[#2d6a4f] text-white' : 'bg-[#2d6a4f] text-white ring-emerald-500/30'
              )}
            >
              {ngertiPassed ? <Check className="w-3 h-3 text-white" /> : '01'}
            </div>

            <div
              className={cn(
                'p-3 rounded-xl border border-l-4 transition-all text-xs space-y-1',
                ngertiPassed
                  ? 'bg-[#e8f5e9] border-[#2d6a4f]/30 border-l-[#2d6a4f]'
                  : 'bg-[#e8f5e9] border-[#2d6a4f]/40 border-l-[#2d6a4f] shadow-xs'
              )}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#1b4332]">01. Ngerti (Paham Konsep)</span>
                {ngertiPassed ? (
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-[#2d6a4f]/20 text-[#1b4332]">
                    Lolos {ngertiScore}%
                  </span>
                ) : (
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-[#2d6a4f]/20 text-[#1b4332] flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#2d6a4f] animate-pulse" />
                    Sedang Aktif
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#1b4332]/80 leading-relaxed">
                {ngertiPassed
                  ? `Uji Sokratis tuntas. Seluruh ${ngertiCovered} sub-topik terbukti dikuasai lewat dialektika Hermes.`
                  : `Bimbingan dialektika Sokratis di ruang ini. Teruji: ${ngertiCovered}/${ngertiTotal} sub-topik.`}
              </p>
            </div>
          </div>

          {/* Step 2: Nglakoni (Aksi Nyata) */}
          <div className="relative">
            {/* Dynamic Connector to Step 3 */}
            <div
              className={cn(
                'absolute -left-[15px] top-6 bottom-[-14px] transition-all duration-300',
                nglakoniVerified
                  ? 'w-0.5 bg-[#2d6a4f]'
                  : nglakoniUnlocked
                  ? 'w-0.5 bg-[#d97706]/60'
                  : 'w-0 border-l border-dashed border-[#16282d]/20'
              )}
            />

            <div
              className={cn(
                'absolute -left-6 top-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ring-4 ring-[#fcf9f2] shadow-xs transition-all z-10',
                nglakoniVerified
                  ? 'bg-[#2d6a4f] text-white'
                  : nglakoniUnlocked
                  ? 'bg-[#d97706] text-white ring-amber-500/30'
                  : 'bg-[#16282d]/12 text-[#16282d]/40'
              )}
            >
              {nglakoniVerified ? <Check className="w-3 h-3 text-white" /> : '02'}
            </div>

            <div
              className={cn(
                'p-3 rounded-xl border transition-all text-xs space-y-1.5',
                nglakoniVerified
                  ? 'bg-[#e8f5e9] border-[#2d6a4f]/30 border-l-4 border-l-[#2d6a4f]'
                  : nglakoniUnlocked
                  ? 'bg-[#fef3c7] border-[#d97706]/40 border-l-4 border-l-[#d97706] shadow-xs'
                  : 'bg-[#16282d]/[0.02] border-[#16282d]/10 border-l-2 border-l-[#16282d]/20 text-[#16282d]/50'
              )}
            >
              <div className="flex items-center justify-between">
                <span
                  className={cn(
                    'font-bold',
                    nglakoniVerified
                      ? 'text-[#1b4332]'
                      : nglakoniUnlocked
                      ? 'text-[#92400e]'
                      : 'text-[#16282d]/60'
                  )}
                >
                  02. Nglakoni (Aksi Nyata)
                </span>
                <span
                  className={cn(
                    'text-[10px] font-mono font-semibold px-1.5 py-0.2 rounded flex items-center gap-1',
                    nglakoniVerified
                      ? 'bg-[#2d6a4f]/20 text-[#1b4332]'
                      : nglakoniStatus === 'pending'
                      ? 'bg-[#d97706]/20 text-[#92400e]'
                      : nglakoniUnlocked
                      ? 'bg-[#d97706]/20 text-[#92400e]'
                      : 'bg-[#16282d]/06 text-[#16282d]/45'
                  )}
                >
                  {nglakoniVerified ? (
                    'Terverifikasi'
                  ) : nglakoniStatus === 'pending' ? (
                    'Menunggu Review'
                  ) : nglakoniUnlocked ? (
                    'Siap Unggah'
                  ) : (
                    <>
                      <Lock className="w-2.5 h-2.5" />
                      Terkunci
                    </>
                  )}
                </span>
              </div>

              <p className={cn(
                'text-[11px] leading-relaxed',
                nglakoniVerified
                  ? 'text-[#1b4332]/80'
                  : nglakoniUnlocked
                  ? 'text-[#92400e]/85'
                  : 'text-[#16282d]/50'
              )}>
                {nglakoniVerified
                  ? 'Karya fisik penerapan konsep telah diverifikasi Pamong & AI Vision.'
                  : nglakoniStatus === 'pending'
                  ? 'Bukti karya fisik sedang dianalisis oleh Pamong & AI Vision.'
                  : nglakoniUnlocked
                  ? `Misi: ${missionTitle}. Unggah bukti karya fisik di Workspace.`
                  : 'Selesaikan dialog Sokratis Modul 01 untuk membuka aksi nyata.'}
              </p>

              {nglakoniUnlocked && (
                <div className="pt-1.5">
                  {nglakoniVerified ? (
                    <Link
                      href={topicId ? `/pipelines?topicId=${topicId}` : '/pipelines'}
                      title="Lihat Galeri Karya Terverifikasi di Nglakoni Workspace"
                      className="w-full flex items-center justify-between p-2.5 rounded-xl bg-white border border-[#2d6a4f]/25 hover:border-[#2d6a4f]/60 hover:bg-[#cbead9]/15 text-[#1b4332] shadow-2xs hover:shadow-xs transition-all duration-200 group"
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-lg bg-[#2d6a4f]/10 text-[#2d6a4f] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                          <Sparkles className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-xs font-bold text-[#16282d] group-hover:text-[#2d6a4f] transition-colors">
                          Lihat Galeri Karya
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[10px] font-mono text-[#2d6a4f] font-semibold">
                        <span>Galeri</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-[#2d6a4f] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                      </div>
                    </Link>
                  ) : (
                    <Link
                      href={topicId ? `/pipelines?topicId=${topicId}` : '/pipelines'}
                      title="Buka Workspace Nglakoni untuk unggah bukti karya fisik"
                      className="w-full flex items-center justify-between p-2.5 rounded-xl bg-[#16282d] hover:bg-[#2c3e43] text-white shadow-2xs hover:shadow-xs transition-all duration-200 group"
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-lg bg-white/15 text-[#95d5b2] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                          <Zap className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-xs font-bold text-[#fcf9f2]">
                          Buka Workspace Nglakoni
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[10px] font-mono text-[#95d5b2] font-semibold">
                        <span>Unggah</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-[#95d5b2] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                      </div>
                    </Link>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Step 3: Ngroso (Retensi Nalar) */}
          <div className="relative">
            <div
              className={cn(
                'absolute -left-6 top-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ring-4 ring-[#fcf9f2] shadow-xs transition-all z-10',
                hasReflection
                  ? 'bg-[#2d6a4f] text-white'
                  : ngrosoUnlocked
                  ? 'bg-[#4f46e5] text-white ring-indigo-500/30'
                  : 'bg-[#16282d]/12 text-[#16282d]/40'
              )}
            >
              {hasReflection ? <Check className="w-3 h-3 text-white" /> : '03'}
            </div>

            <div
              className={cn(
                'p-3 rounded-xl border transition-all text-xs space-y-1',
                hasReflection
                  ? 'bg-[#e8f5e9] border-[#2d6a4f]/30 border-l-4 border-l-[#2d6a4f]'
                  : ngrosoUnlocked
                  ? 'bg-[#e0e7ff] border-[#4f46e5]/40 border-l-4 border-l-[#4f46e5] shadow-xs'
                  : 'bg-[#16282d]/[0.02] border-[#16282d]/10 border-l-2 border-l-[#16282d]/20 text-[#16282d]/50'
              )}
            >
              <div className="flex items-center justify-between">
                <span
                  className={cn(
                    'font-bold',
                    hasReflection
                      ? 'text-[#1b4332]'
                      : ngrosoUnlocked
                      ? 'text-[#3730a3]'
                      : 'text-[#16282d]/60'
                  )}
                >
                  03. Ngroso (Retensi Nalar)
                </span>
                <span
                  className={cn(
                    'text-[10px] font-mono font-semibold px-1.5 py-0.2 rounded flex items-center gap-1',
                    hasReflection
                      ? 'bg-[#2d6a4f]/20 text-[#1b4332]'
                      : ngrosoUnlocked
                      ? 'bg-[#4f46e5]/20 text-[#3730a3]'
                      : 'bg-[#16282d]/06 text-[#16282d]/45'
                  )}
                >
                  {hasReflection ? (
                    'Refleksi Tersimpan'
                  ) : ngrosoUnlocked ? (
                    `${retentionRate}% Retensi`
                  ) : (
                    <>
                      <Lock className="w-2.5 h-2.5" />
                      Terkunci
                    </>
                  )}
                </span>
              </div>
              <p className={cn(
                'text-[11px] leading-relaxed',
                hasReflection
                  ? 'text-[#1b4332]/80'
                  : ngrosoUnlocked
                  ? 'text-[#3730a3]/85'
                  : 'text-[#16282d]/50'
              )}>
                {hasReflection
                  ? `Refleksi filosofis tercatat di Memory Vault. Retensi nalar: ${retentionRate}%.`
                  : ngrosoUnlocked
                  ? `Active Recall & Spaced Review. ${activeRecallCount} kartu konsep dipantau retensinya.`
                  : 'Fase akhir retensi nalar & evaluasi diri (Active Recall).'}
              </p>

              {ngrosoUnlocked && onOpenQuiz && (
                <div className="pt-1.5">
                  <button
                    type="button"
                    onClick={onOpenQuiz}
                    title="Buka Zen Focus Quiz untuk membersihkan memory fog dan validasi Modul 03"
                    className="w-full flex items-center justify-between p-2.5 rounded-xl bg-[#2d6a4f] hover:bg-[#1b4332] text-white shadow-2xs hover:shadow-xs transition-all duration-200 group"
                  >
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-lg bg-white/15 text-white flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                        <Sparkles className="w-3.5 h-3.5 text-[#95d5b2]" />
                      </div>
                      <span className="text-xs font-bold text-[#fcf9f2]">
                        {hasReflection ? 'Uji Ulang Retensi Zen 🧠' : 'Mulai Kuis Zen Focus 🧠'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-[10px] font-mono text-[#95d5b2] font-semibold">
                      <span>4 Soal</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#95d5b2] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Card 4: Pustaka Pemantik Dialektika Cepat */}
      <div className="space-y-2.5 flex-1">
        <div className="flex items-center justify-between">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#16282d]/50">
            Pemantik Dialektika Cepat
          </h4>
          <span className="text-[10px] text-[#2d6a4f] font-semibold">1-Klik Input</span>
        </div>

        <div className="space-y-2">
          {quickPrompts.map((item, idx) => {
            const IconComponent = item.icon;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  onSelectPrompt?.(item.prompt);
                  if (typeof window !== 'undefined' && window.innerWidth < 768) {
                    onCollapse?.();
                  }
                }}
                className="w-full text-left p-2.5 rounded-xl bg-white border border-[#16282d]/08 hover:border-[#2d6a4f]/50 hover:bg-[#fcf9f2] hover:shadow-xs transition-all duration-200 group relative"
              >
                <div className="flex items-center justify-between mb-0.5">
                  <div className="flex items-center gap-1.5">
                    <IconComponent className="w-3.5 h-3.5 text-[#2d6a4f] group-hover:scale-110 transition-transform" />
                    <span className="text-xs font-bold text-[#16282d] group-hover:text-[#2d6a4f] transition-colors">
                      {item.label}
                    </span>
                  </div>
                  <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-[#16282d]/05 text-[#16282d]/60 font-semibold group-hover:bg-[#2d6a4f]/10 group-hover:text-[#2d6a4f]">
                    {item.tag}
                  </span>
                </div>
                <p className="text-[10px] text-[#16282d]/50 pl-5">
                  {item.subtext}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Card 5: Ruang Belajar Privat */}
      <div className="p-3.5 rounded-2xl bg-[#f4efe4]/70 border border-[#16282d]/08 space-y-1.5">
        <div className="flex items-center justify-between text-xs font-bold text-[#16282d]">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#2d6a4f]" />
            Ruang Belajar Privat
          </span>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#2d6a4f]/15 text-[#2d6a4f] font-semibold">
            Tersinkronisasi
          </span>
        </div>
        <p className="text-[10px] text-[#16282d]/65 leading-relaxed">
          Dialog reflektif ini tersimpan privat dan tersinkronisasi otomatis antara WhatsApp bot dan Web Workspace.
        </p>
      </div>
    </aside>
  );
}
