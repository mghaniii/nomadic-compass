'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Rocket,
  Clock,
  MessageCircle,
  Printer,
  CheckCircle2,
  CheckSquare,
  Square,
  Lock,
  Hourglass,
  Cpu,
  Mic,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Sparkles,
  XCircle,
  AlertCircle,
  Loader2,
  Phone,
} from 'lucide-react';
import { toast } from '@/components/ui/app-toast';
import type { LearningPathSprint, LearningPathModule } from '@/lib/horizon/types';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { NglakoniWorkspace } from '@/components/pipelines/nglakoni-workspace';
import { WorkspaceDrawer } from '@/components/workspace/workspace-drawer';
import type { WorkspaceModuleData } from '@/components/workspace/types';

interface ActiveSprintCardProps {
  sprint: LearningPathSprint;
  onAudioAnswer?: () => void;
  onStartSocraticTest?: () => void;
  onCancelSprint?: (targetId: string) => void;
}


// Completed Module Card
function CompletedModule({
  module,
  onOpenDrawer,
}: {
  module: LearningPathModule;
  onOpenDrawer?: () => void;
}) {
  const [noteOpen, setNoteOpen] = useState(false);

  return (
    <>
      <div className="rounded-xl bg-[#ffffff] dark:bg-[#101c1e] text-[#1c1c17] dark:text-[#e5ede9] p-5 sm:p-6 shadow-xs border border-[#ebe8e1] dark:border-white/10 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 opacity-90 hover:opacity-100">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#cbead9] dark:bg-[#1d4735] flex items-center justify-center shrink-0 text-[#496457] dark:text-[#95d5b2]">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] text-[#496457] dark:text-[#95d5b2] font-semibold tracking-wider">
                {module.typeLabel}
              </span>
              <span className="px-2 py-0.5 rounded bg-[#cbead9]/60 dark:bg-[#2d6a4f]/40 text-[#496457] dark:text-[#95d5b2] text-[11px] font-medium">
                {module.statusLabel}
              </span>
              {module.durationLabel && (
                <span className="text-[11px] text-[#73787a] dark:text-[#8ea5a0]">{module.durationLabel}</span>
              )}
            </div>
            <h4 className="text-base font-semibold text-[#16282d] dark:text-[#e5ede9]">{module.title}</h4>
            <p className="text-[13px] text-[#424849] dark:text-[#8ea5a0] leading-relaxed max-w-2xl">
              {module.description}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end md:self-center shrink-0">
          {onOpenDrawer && (
            <button
              type="button"
              onClick={onOpenDrawer}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#f6f3ec] dark:bg-[#152327] text-[#16282d] dark:text-[#e5ede9] hover:bg-[#ebe8e1] dark:hover:bg-[#1f373d] text-xs font-semibold transition-colors cursor-pointer border border-[#e5e2db] dark:border-white/10"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
              <span>Detail Workspace</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setNoteOpen(!noteOpen)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[#496457] dark:text-[#95d5b2] hover:bg-[#f6f3ec] dark:hover:bg-[#152327] text-xs font-semibold transition-colors"
          >
            <BadgeCheck className="h-4 w-4" />
            <span>Lihat Catatan Mindful</span>
          </button>
        </div>
      </div>

      {noteOpen && (
        <div className="rounded-xl bg-[#f6f3ec] dark:bg-[#152327] p-4 border border-[#cbead9] dark:border-white/10 flex flex-col gap-2 text-[13px] text-[#16282d] dark:text-[#e5ede9] animate-in fade-in duration-200">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#496457] dark:text-[#95d5b2]">
              Catatan Verifikasi {module.typeLabel}:
            </span>
            <button
              type="button"
              onClick={() => setNoteOpen(false)}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Tutup
            </button>
          </div>
          <p className="italic text-[#424849] dark:text-[#8ea5a0]">
            {module.description || 'Modul selesai diverifikasi dan tersimpan di Memory Vault.'}
          </p>
        </div>
      )}
    </>
  );
}

// Active Module Card (expanded, prominent)
function ActiveModule({
  module,
  onAudioAnswer,
  onStartSocraticTest,
  onOpenDrawer,
  targetGoal,
}: {
  module: LearningPathModule;
  onAudioAnswer?: () => void;
  onStartSocraticTest?: () => void;
  onOpenDrawer?: () => void;
  targetGoal?: { id?: string; title?: string };
}) {
  // Build checklist from module.checklist if provided, else empty. This same
  // default is used for BOTH the server render and the client's first render so
  // they match byte-for-byte; the persisted localStorage toggles are adopted in
  // the post-mount effect below. Reading storage inside the initializer made the
  // client's first paint differ from the server HTML for anyone who had ticked a
  // checklist item -> React hydration mismatch on every reload of this page.
  const [checklistState, setChecklistState] = useState<Record<string, boolean>>(() => {
    if (module.checklist && module.checklist.length > 0) {
      return Object.fromEntries(
        module.checklist.map((item) => [item.id, item.isCompleted ?? false])
      );
    }
    return {};
  });

  // Adopt persisted checklist toggles after mount so hydration stays warning-free.
  // This replaces the default above wholesale (matching the previous behaviour,
  // which also returned the saved object without merging) once React has hydrated.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- adopting persisted
       client-only state after mount; reading it during render would diverge
       from the server HTML and break hydration. Same accepted pattern as
       socratic-dialog-view.tsx and use-circadian-timer.ts. */
    if (typeof window === 'undefined') return;
    try {
      const saved = localStorage.getItem(`nomadic_sprint_checklist_${module.id}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          setChecklistState(parsed);
        }
      }
    } catch {
      // ignore malformed / unavailable storage
    }
  }, [module.id]);

  const toggleChecklist = (id: string) => {
    setChecklistState((prev) => {
      const updated = { ...prev, [id]: !prev[id] };
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(
            `nomadic_sprint_checklist_${module.id}`,
            JSON.stringify(updated)
          );
        } catch {
          // ignore
        }
      }
      return updated;
    });
  };

  const checklistItems = module.checklist || [];
  const completedCount = Object.values(checklistState).filter(Boolean).length;
  const totalCount = checklistItems.length;
  const gaugePercent =
    totalCount > 0
      ? Math.round((completedCount / totalCount) * 100)
      : (module.gaugePercent ?? 0);
  const gaugePhase =
    gaugePercent === 100
      ? 'siap bukti'
      : completedCount > 0
      ? 'dalam proses'
      : (module.gaugePhase ?? 'aktif');

  return (
    <div className="rounded-xl bg-[#ffffff] dark:bg-[#101c1e] text-[#1c1c17] dark:text-[#e5ede9] p-5 sm:p-7 lg:p-8 shadow-md border border-[#cbead9] dark:border-white/10 transition-all flex flex-col gap-5 relative overflow-hidden ring-2 ring-[#496457]/30">
      {/* Header badges */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#ffdbd0] dark:bg-[#5c2419] text-[#793019] dark:text-[#fca5a5] text-[11px] font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-[#793019] dark:bg-[#fca5a5] mr-1.5 animate-ping" />
            Langkah Aktif Saat Ini
          </span>
          <span className="text-[11px] font-semibold tracking-wider text-[#73787a] dark:text-[#8ea5a0]">
            {module.typeLabel}
          </span>
        </div>
        {module.durationLabel && (
          <span className="text-xs text-[#496457] dark:text-[#95d5b2] font-semibold">
            Estimasi Waktu: {module.durationLabel}
          </span>
        )}
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Text and checklist */}
        <div className="lg:col-span-8 flex flex-col gap-3">
          <h3 className="text-lg sm:text-xl font-semibold text-[#16282d] dark:text-[#e5ede9]">{module.title}</h3>
          <p className="text-[14px] leading-relaxed text-[#424849] dark:text-[#8ea5a0]">{module.description}</p>

          {/* Inline Actionable Checklist */}
          {checklistItems.length > 0 && (
            <div className="flex flex-col gap-2 pt-2">
              {checklistItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleChecklist(item.id)}
                  className="flex items-start gap-2 text-left text-[13px] text-[#16282d] dark:text-[#e5ede9] group cursor-pointer"
                >
                  {checklistState[item.id] ? (
                    <CheckSquare className="h-4 w-4 text-[#496457] dark:text-[#95d5b2] shrink-0 mt-0.5" />
                  ) : (
                    <Square className="h-4 w-4 text-[#793019] dark:text-[#fca5a5] shrink-0 mt-0.5" />
                  )}
                  <span className={cn('flex-1', checklistState[item.id] && 'line-through text-[#73787a] dark:text-[#8ea5a0]')}>
                    {item.text}
                    {item.codeSnippet && (
                      <>
                        {' '}
                        <code className="bg-[#ebe8e1] dark:bg-[#16282d] px-1.5 py-0.5 rounded text-[11px] font-mono text-[#16282d] dark:text-[#e5ede9]">
                          {item.codeSnippet}
                        </code>
                      </>
                    )}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Circular Gauge */}
        <div className="lg:col-span-4 rounded-xl bg-[#f6f3ec] dark:bg-[#152327] p-4 flex flex-col items-center justify-center gap-2 text-center border border-[#e5e2db] dark:border-white/10">
          <div className="relative w-24 h-24 flex items-center justify-center">
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
              <path
                className="text-[#ebe8e1] dark:text-white/10"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                fill="none"
                stroke="currentColor"
                strokeWidth="3.5"
              />
              <path
                className="text-[#496457] dark:text-[#95d5b2] transition-all duration-500"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                fill="none"
                stroke="currentColor"
                strokeDasharray={`${gaugePercent}, 100`}
                strokeLinecap="round"
                strokeWidth="3.5"
              />
            </svg>
            <div className="absolute flex flex-col items-center justify-center">
              <span className="text-xl font-bold text-[#16282d] dark:text-[#e5ede9]">{gaugePercent}%</span>
              <span className="text-[11px] text-[#73787a] dark:text-[#8ea5a0]">{gaugePhase}</span>
            </div>
          </div>
          {module.deadlineLabel && (
            <span className="text-[11px] text-[#424849] dark:text-[#8ea5a0] font-medium">{module.deadlineLabel}</span>
          )}
        </div>
      </div>

      {/* Action Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-4 border-t border-[#f0eee6] dark:border-white/10">
        <div className="flex items-center gap-2 text-[#424849] dark:text-[#8ea5a0] text-xs">
          <Cpu className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
          <span>{module.serverConnectionLabel || 'Terhubung ke Sistem Belajar'}</span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {module.moduleNumber === '01' && onStartSocraticTest && (
            <Link
              href={`/inbox?topicId=${encodeURIComponent(targetGoal?.id || '')}`}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#cbead9] dark:bg-[#1d4735] text-[#16282d] dark:text-[#95d5b2] hover:bg-[#b5dec8] dark:hover:bg-[#265e47] text-xs font-semibold transition-colors shadow-2xs"
            >
              <Sparkles className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
              <span>Uji Pemahaman Sokratis</span>
            </Link>
          )}

          {module.moduleNumber === '03' && onOpenDrawer && (
            <button
              type="button"
              onClick={onOpenDrawer}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#cbead9] dark:bg-[#1d4735] text-[#16282d] dark:text-[#95d5b2] hover:bg-[#b5dec8] dark:hover:bg-[#265e47] text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
            >
              <Sparkles className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
              <span>Mulai Active Recall</span>
            </button>
          )}

          <button
            type="button"
            onClick={onAudioAnswer}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#ebe8e1] dark:bg-[#16282d] text-[#16282d] dark:text-[#e5ede9] hover:bg-[#e5e2db] dark:hover:bg-[#1f373d] text-xs font-semibold transition-colors cursor-pointer"
          >
            <Mic className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
            <span>Jawab Suara</span>
          </button>

          {module.moduleNumber === '03' ? (
            <button
              type="button"
              onClick={onOpenDrawer}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#16282d] dark:bg-[#1d4735] text-white hover:bg-[#2c3e43] dark:hover:bg-[#265e47] text-xs font-semibold shadow-xs transition-colors cursor-pointer"
            >
              <span>Lanjut Workspace Modul 03</span>
              <ArrowRight className="h-4 w-4 text-[#cbead9]" />
            </button>
          ) : (
            <Link
              href={`/pipelines?mission=${encodeURIComponent(targetGoal?.title || module.title)}&topicId=${targetGoal?.id || ''}`}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#16282d] dark:bg-[#1d4735] text-white hover:bg-[#2c3e43] dark:hover:bg-[#265e47] text-xs font-semibold shadow-xs transition-colors"
            >
              <span>Lanjut Workspace</span>
              <ArrowRight className="h-4 w-4 text-[#cbead9]" />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

// Locked Module Card
function LockedModule({ module }: { module: LearningPathModule }) {
  return (
    <div className="rounded-xl bg-[#ffffff] dark:bg-[#101c1e] text-[#1c1c17] dark:text-[#e5ede9] p-5 sm:p-6 shadow-xs border border-[#ebe8e1] dark:border-white/10 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 opacity-70 hover:opacity-85">
      <div className="flex items-start gap-3.5">
        <div className="w-10 h-10 rounded-xl bg-[#ebe8e1] dark:bg-[#152327] flex items-center justify-center shrink-0 text-[#73787a] dark:text-[#8ea5a0]">
          <Lock className="h-5 w-5" />
        </div>
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] text-[#73787a] dark:text-[#8ea5a0] font-semibold tracking-wider">
              {module.typeLabel}
            </span>
            <span className="px-2 py-0.5 rounded bg-[#f0eee6] dark:bg-[#16282d] text-[#73787a] dark:text-[#8ea5a0] text-[11px]">
              {module.statusLabel}
            </span>
            {module.prerequisiteLabel && (
              <span className="text-[11px] text-[#793019] dark:text-[#fca5a5] font-medium">
                {module.prerequisiteLabel}
              </span>
            )}
          </div>
          <h4 className="text-base font-semibold text-[#16282d] dark:text-[#e5ede9]">{module.title}</h4>
          <p className="text-[13px] text-[#424849] dark:text-[#8ea5a0] leading-relaxed max-w-2xl">
            {module.description}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 self-end md:self-center shrink-0 text-[11px] text-[#73787a] dark:text-[#8ea5a0]">
        <Hourglass className="h-4 w-4" />
        <span>{module.waitingLabel || 'Menunggu modul sebelumnya'}</span>
      </div>
    </div>
  );
}

// Zero state: no modules provided
function EmptyModulesState() {
  return (
    <div className="rounded-xl bg-[#f6f3ec] border border-dashed border-[#d4d0c8] p-8 flex flex-col items-center gap-3 text-center">
      <div className="w-12 h-12 rounded-full bg-[#ebe8e1] flex items-center justify-center">
        <BookOpen className="h-6 w-6 text-[#73787a]" />
      </div>
      <p className="text-sm font-semibold text-[#16282d]">Belum ada modul pembelajaran aktif</p>
      <p className="text-xs text-[#73787a] max-w-xs">
        Buat target belajar pertama Anda menggunakan AI Breakdown Generator di atas, atau kirim
        topik via WhatsApp.
      </p>
    </div>
  );
}

export function ActiveSprintCard({ sprint, onAudioAnswer, onStartSocraticTest, onCancelSprint }: ActiveSprintCardProps) {
  const { targetGoal, modules } = sprint;
  const [evaluationOpen, setEvaluationOpen] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [isSendingWA, setIsSendingWA] = useState(false);
  const [waPhonePromptOpen, setWaPhonePromptOpen] = useState(false);
  const [userPhoneInput, setUserPhoneInput] = useState('');
  const hasRealTopic = /^[0-9a-f-]{36}$/i.test(targetGoal.id);
  const triggerSocraticTest = onStartSocraticTest || onAudioAnswer || (() => setEvaluationOpen(true));

  const handleSendWhatsAppSocratic = async (overridePhone?: string) => {
    if (!targetGoal.id) {
      toast.info('Pilih target pembelajaran aktif terlebih dahulu.');
      return;
    }
    setIsSendingWA(true);
    try {
      const res = await fetch('/api/horizon/send-socratic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topicId: targetGoal.id,
          phoneNumber: overridePhone || userPhoneInput,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        if (json.needsPhoneNumber) {
          setWaPhonePromptOpen(true);
          return;
        }
        throw new Error(json.error || 'Gagal mengirim pesan WhatsApp.');
      }
      setWaPhonePromptOpen(false);
      toast.success(json.note || 'Pesan Sokratis berhasil dikirim ke WhatsApp Anda!');
      if (json.fallbackDeepLink && !json.sentDirectly) {
        window.open(json.fallbackDeepLink, '_blank');
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setIsSendingWA(false);
    }
  };

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerModule, setDrawerModule] = useState<WorkspaceModuleData | null>(null);

  const activeModule = modules.find((m) => m.status === 'active');

  const openDrawerForModule = (mod: LearningPathModule) => {
    const evalData = mod.evaluationData;
    const pData = mod.proofData;

    setDrawerModule({
      id: mod.id,
      moduleNumber: mod.moduleNumber,
      moduleType: mod.moduleType,
      typeLabel: mod.typeLabel,
      title: mod.title,
      description: mod.description,
      status: mod.status,
      statusLabel: mod.statusLabel,
      durationLabel: mod.durationLabel,
      completedAt: evalData?.completedAt || pData?.completedAt || new Date().toISOString(),
      xpAwarded: mod.moduleNumber === '01' ? 100 : 150,
      evaluationData: evalData
        ? {
            question: evalData.question,
            answer: evalData.answer,
            feedback: evalData.feedback,
            score: evalData.score,
            completedAt: evalData.completedAt,
            dialogueHistory: evalData.dialogueHistory,
          }
        : undefined,
      proofData: pData
        ? {
            imageUrl: pData.imageUrl,
            rubricScore: pData.rubricScore,
            ocrDetectedText: pData.ocrDetectedText,
            socraticQaLog: {
              question: pData.socraticQuestion,
              answer: pData.socraticAnswer,
            },
            completedAt: pData.completedAt,
            status: pData.status,
          }
        : undefined,
      retentionData: {
        currentScore: 1.0,
        nextReviewDue: '3 Hari Lagi',
        isMemoryFogCleared: true,
      },
      checklist: mod.checklist,
    });
    setDrawerOpen(true);
  };

  if (!hasRealTopic && modules.length === 0) {
    return (
      <section
        id="active-sprint-card"
        className="w-full rounded-2xl bg-white dark:bg-[#101c1e] border border-[#e5e2db] dark:border-white/10 p-5 sm:p-6 flex flex-col justify-between gap-5"
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#cbead9] dark:bg-[#17352c] border border-[#2d6a4f]/20 dark:border-[#52b788]/30 flex items-center justify-center text-[#2d6a4f] dark:text-[#95d5b2] shrink-0">
              <BookOpen className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold text-[#2d6a4f] dark:text-[#95d5b2]">
              Belajar aktif
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <h2 className="text-xl font-bold text-[#16282d] dark:text-[#f2f7f5] tracking-tight">
              Belum ada target aktif
            </h2>
            <p className="text-xs sm:text-[13px] text-[#73787a] dark:text-[#8ea5a0] leading-relaxed">
              Modul dan progres akan tampil di sini setelah kamu membuat target pertama.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <div className="flex items-center justify-between text-xs font-medium">
            <span className="text-[#424849] dark:text-[#a3b5b2]">
              0/4 langkah Tri-Nga selesai
            </span>
            <span className="font-bold text-[#2d6a4f] dark:text-[#95d5b2]">0%</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#ebe8e1] dark:bg-[#1a2b2e] overflow-hidden">
            <div className="h-full w-0 bg-[#2d6a4f] dark:bg-[#52b788] rounded-full" />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section id="active-sprint-card" className="flex flex-col gap-4">
      {hasRealTopic && (
        <button
          type="button"
          onClick={
            activeModule?.moduleNumber === '03'
              ? () => {
                  const m03 = modules.find((m) => m.moduleNumber === '03');
                  if (m03) openDrawerForModule(m03);
                }
              : triggerSocraticTest
          }
          className="self-start rounded-xl bg-[#16282d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2c3e43] transition-colors shadow-2xs cursor-pointer inline-flex items-center gap-1.5"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#cbead9]" />
          <span>
            {activeModule?.moduleNumber === '03'
              ? 'Evaluasi Akhir Modul 03'
              : 'Uji Pemahaman Modul 01'}
          </span>
        </button>
      )}
      <Dialog open={evaluationOpen} onOpenChange={setEvaluationOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader><DialogTitle>Uji Pemahaman • {targetGoal.title}</DialogTitle></DialogHeader>
          {evaluationOpen && hasRealTopic && <NglakoniWorkspace key={targetGoal.id} topicId={targetGoal.id} compact />}
        </DialogContent>
      </Dialog>

      {/* WhatsApp Phone Prompt Dialog */}
      <Dialog open={waPhonePromptOpen} onOpenChange={setWaPhonePromptOpen}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-[#101c1e] border border-[#ebe8e1] dark:border-white/10 rounded-2xl p-6 shadow-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-[#16282d] dark:text-[#e5ede9] flex items-center gap-2">
              <Phone className="h-5 w-5 text-[#496457] dark:text-[#95d5b2]" />
              <span>Kirim Pertanyaan ke WhatsApp</span>
            </DialogTitle>
          </DialogHeader>
          <div className="py-2 text-xs text-[#424849] dark:text-[#8ea5a0] leading-relaxed">
            Hermes akan mengirimkan studi kasus nalar Sokratis untuk <strong>{targetGoal.title}</strong> langsung ke WhatsApp Anda.
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendWhatsAppSocratic(userPhoneInput);
            }}
            className="flex flex-col gap-3 pt-2"
          >
            <input
              type="tel"
              required
              placeholder="Contoh: 081289412094 atau 6281289412094"
              value={userPhoneInput}
              onChange={(e) => setUserPhoneInput(e.target.value)}
              className="w-full rounded-xl border border-[#ebe8e1] dark:border-white/10 p-3 text-xs text-[#16282d] dark:text-[#e5ede9] bg-white dark:bg-[#152327] focus:border-[#496457] dark:focus:border-[#52b788] focus:outline-none focus:ring-1 focus:ring-[#496457]"
            />
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setWaPhonePromptOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#ebe8e1] dark:border-white/10 text-xs font-medium text-[#73787a] dark:text-[#8ea5a0] hover:bg-[#f6f3ec] dark:hover:bg-[#152327] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSendingWA || !userPhoneInput.trim()}
                className="px-4 py-2 rounded-xl bg-[#16282d] dark:bg-[#2d6a4f] text-white text-xs font-bold hover:bg-[#2c3e43] dark:hover:bg-[#1b4332] cursor-pointer shadow-2xs disabled:opacity-50"
              >
                {isSendingWA ? 'Mengirim...' : 'Kirim Sekarang'}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Cancel Confirmation Dialog */}
      <Dialog open={cancelConfirmOpen} onOpenChange={setCancelConfirmOpen}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-[#101c1e] border border-[#ebe8e1] dark:border-white/10 rounded-2xl p-6 shadow-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-[#16282d] dark:text-[#e5ede9] flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
              <span>Batalkan Target Belajar Aktif?</span>
            </DialogTitle>
          </DialogHeader>
          <div className="py-2 text-xs text-[#424849] dark:text-[#8ea5a0] leading-relaxed">
            Apakah Anda salah memilih target atau ingin membatalkan misi <strong>{targetGoal.title}</strong>? Target ini akan dihentikan dan Anda dapat memilih topik baru dari antrean backlog.
          </div>
          <div className="flex items-center justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={() => setCancelConfirmOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#ebe8e1] dark:border-white/10 text-xs font-medium text-[#73787a] dark:text-[#8ea5a0] hover:bg-[#f6f3ec] dark:hover:bg-[#152327] cursor-pointer"
            >
              Kembali
            </button>
            <button
              type="button"
              onClick={() => {
                onCancelSprint?.(targetGoal.id);
                setCancelConfirmOpen(false);
              }}
              className="px-4 py-2 rounded-xl bg-red-600 dark:bg-red-700 text-white text-xs font-bold hover:bg-red-700 dark:hover:bg-red-800 cursor-pointer shadow-2xs"
            >
              Ya, Batalkan Target
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Header with Sprint Meta */}
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-[#496457] dark:bg-[#52b788] animate-pulse" />
          <h2 className="text-[16px] font-semibold text-[#16282d] dark:text-[#e5ede9] tracking-tight uppercase">
            {sprint.sprintTitle}
          </h2>
        </div>
        <span className="text-xs text-[#424849] dark:text-[#8ea5a0] font-medium">{sprint.lastUpdatedLabel}</span>
      </div>

      {/* Current Target Summary Banner Card */}
      <div className="rounded-xl bg-[#ffffff] dark:bg-[#101c1e] p-5 sm:p-6 lg:p-7 shadow-xs border border-[#ebe8e1] dark:border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex flex-col gap-2 max-w-xl">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[#cbead9] dark:bg-[#1b4332] text-[#4f6a5d] dark:text-[#95d5b2] text-[11px] font-semibold">
              <Rocket className="h-3 w-3 text-[#496457] dark:text-[#95d5b2]" />
              {targetGoal.badge}
            </span>
            <span className="text-[11px] font-medium text-[#424849] dark:text-[#8ea5a0] bg-[#ebe8e1] dark:bg-[#152327] px-2.5 py-0.5 rounded-full">
              {targetGoal.difficulty}
            </span>
            <span className="text-[11px] text-[#73787a] dark:text-[#8ea5a0] flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {targetGoal.timeEstimate}
            </span>
          </div>

          <h3 className="text-xl font-semibold text-[#16282d] dark:text-[#e5ede9] tracking-tight">
            {targetGoal.title}
          </h3>
          <p className="text-[13px] leading-relaxed text-[#424849] dark:text-[#8ea5a0]">{targetGoal.description}</p>
        </div>

        {/* Metrics & Actions Cluster */}
        <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-4 shrink-0">
          {/* Progress Bar & Ratio */}
          <div className="flex flex-col gap-1.5 w-full sm:w-64">
            <div className="flex justify-between items-center text-[11px]">
              <span className="text-[#424849] dark:text-[#8ea5a0] font-medium">Progres Keseluruhan</span>
              <span className="font-bold text-[#496457] dark:text-[#95d5b2]">{targetGoal.progressPercent}%</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-[#ebe8e1] dark:bg-[#152327] overflow-hidden">
              <div
                className="h-full bg-[#496457] dark:bg-[#52b788] rounded-full transition-all duration-500"
                style={{ width: `${targetGoal.progressPercent}%` }}
              />
            </div>
            <span className="text-[11px] text-[#73787a] dark:text-[#8ea5a0] text-right">
              {targetGoal.milestoneRatioLabel}
            </span>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSendWhatsAppSocratic()}
              disabled={isSendingWA}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#cbead9] dark:bg-[#1b4332] text-[#16282d] dark:text-[#e5ede9] hover:bg-[#b5dec8] dark:hover:bg-[#2d6a4f] text-xs font-semibold border border-[#a8d5bc] dark:border-white/10 transition-colors cursor-pointer shadow-2xs disabled:opacity-60"
              title="Kirim pertanyaan nalar Sokratis ke WhatsApp"
            >
              {isSendingWA ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#496457] dark:text-[#95d5b2]" />
              ) : (
                <MessageCircle className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
              )}
              <span>{isSendingWA ? 'Mengirim WA...' : 'Kirim Uji ke WA'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              title="Cetak Ringkasan"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#f6f3ec] dark:bg-[#152327] text-[#424849] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9] hover:bg-[#f0eee6] dark:hover:bg-[#1a2d32] text-xs font-medium border border-[#e5e2db] dark:border-white/10 transition-colors cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              <span className="hidden sm:inline">Cetak Kartu</span>
            </button>

            {onCancelSprint && hasRealTopic && (
              <button
                type="button"
                onClick={() => setCancelConfirmOpen(true)}
                title="Batalkan target belajar ini"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 hover:text-red-800 dark:hover:text-red-300 text-xs font-semibold border border-red-200 dark:border-red-900/50 transition-colors cursor-pointer"
              >
                <XCircle className="h-4 w-4" />
                <span>Batal Target</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Dynamic Modules Breakdown List */}
      <div className="flex flex-col gap-3">
        {modules.length === 0 ? (
          <EmptyModulesState />
        ) : (
          modules.map((module) => {
            if (module.status === 'completed') {
              return (
                <CompletedModule
                  key={module.id}
                  module={module}
                  onOpenDrawer={() => openDrawerForModule(module)}
                />
              );
            }
            if (module.status === 'active') {
              return (
                <ActiveModule
                  key={module.id}
                  module={module}
                  onAudioAnswer={onAudioAnswer}
                  onStartSocraticTest={triggerSocraticTest}
                  onOpenDrawer={() => openDrawerForModule(module)}
                  targetGoal={targetGoal}
                />
              );
            }
            // locked
            return <LockedModule key={module.id} module={module} />;
          })
        )}
      </div>

      {/* Slide-over Workspace Drawer */}
      <WorkspaceDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        moduleData={drawerModule}
        topicTitle={targetGoal.title}
        topicId={targetGoal.id}
        onAudioAnswer={onAudioAnswer}
        onNextModule={() => {
          setDrawerOpen(false);
          toast.success('Transisi ke modul berikutnya berhasil!');
        }}
      />
    </section>
  );
}
