'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import type { Pipeline, PipelineStage, Deal } from '@/types';
import { NglakoniWorkspace } from '@/components/pipelines/nglakoni-workspace';
import type { ProofGalleryPayload } from '@/components/pipelines/nglakoni-action-gallery';
import {
  DEMO_EVIDENCE_ACCEPT,
  filterVisibleKanbanDeals,
  isEditableKanbanDeal,
  type BoardContext,
  type KanbanMissionRef,
  type KanbanTopicRef,
} from '@/lib/nglakoni/domain';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  FileText,
  Layers,
  SquareKanban,
  SquareTerminal,
  GitBranch,
  Plus,
  ChevronDown,
  Settings,
} from 'lucide-react';
import { toast } from '@/components/ui/app-toast';
import { useCan } from '@/hooks/use-can';
import { useAuth } from '@/hooks/use-auth';
import { GatedButton } from '@/components/ui/gated-button';

// Spec-defined seed — 4 Siklus Manifestasi Belajar Heutagogy (PRD §1.3 & §7.2)
const SPEC_DEFAULT_STAGES = [
  { name: '01 Paham (Ngerti)', color: '#496457', position: 0 },
  { name: '02 Renung (Ngroso)', color: '#2c3e43', position: 1 },
  { name: '03 Aksi Nyata (Nglakoni)', color: '#69250f', position: 2 },
  { name: '04 Karya Terverifikasi', color: '#16282d', position: 3 },
];

function PipelineBoardSkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 w-full py-2">
      {[1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className="rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-4 flex flex-col gap-3 min-h-[420px]"
        >
          <div className="h-5 w-32 animate-pulse rounded-md bg-[#e5e2db]/60 dark:bg-white/10" />
          <div className="h-24 w-full animate-pulse rounded-xl bg-[#f6f3ec] dark:bg-[#152327]" />
          <div className="h-24 w-full animate-pulse rounded-xl bg-[#f6f3ec] dark:bg-[#152327]" />
        </div>
      ))}
    </div>
  );
}

// Code Splitting via next/dynamic for heavy third-party & modal components
const PipelineBoard = dynamic(
  () => import('@/components/pipelines/pipeline-board').then((m) => m.PipelineBoard),
  {
    ssr: false,
    loading: () => <PipelineBoardSkeleton />,
  }
);

const PipelineAnalytics = dynamic(
  () => import('@/components/pipelines/pipeline-analytics').then((m) => m.PipelineAnalytics),
  {
    ssr: false,
    loading: () => (
      <div className="h-28 w-full animate-pulse rounded-2xl bg-[#e5e2db]/40 dark:bg-white/10 mb-4" />
    ),
  }
);

const PipelineSettings = dynamic(
  () => import('@/components/pipelines/pipeline-settings').then((m) => m.PipelineSettings),
  { ssr: false }
);

const DealForm = dynamic(
  () => import('@/components/pipelines/deal-form').then((m) => m.DealForm),
  { ssr: false }
);

const NglakoniProofModal = dynamic(
  () => import('@/components/horizon/nglakoni-proof-modal').then((m) => m.NglakoniProofModal),
  { ssr: false }
);

interface PipelinesClientViewProps {
  initialTopicId?: string;
  /** Data papan dari Server Component agar tab default tampil instan. */
  initialContext?: BoardContext | null;
  /** Data galeri portofolio dari Server Component. */
  initialGallery?: ProofGalleryPayload | null;
}

const boardViews = [
  { id: 'execution', label: 'Eksekusi & bukti karya', icon: Layers },
  { id: 'matrix', label: 'Matriks alur belajar (Kanban)', icon: SquareKanban },
] as const;

const proofSteps = DEMO_EVIDENCE_ACCEPT
  ? [
      { icon: FileText, title: 'Unggah karya', detail: 'Berkas PDF, gambar, atau tautan proyek.' },
      { icon: SquareTerminal, title: 'Langsung diterima', detail: 'Tanpa analisis AI (mode demo).' },
      { icon: CheckCircle2, title: 'Terverifikasi', detail: 'Karya masuk galeri portofolio.' },
    ]
  : [
      { icon: FileText, title: 'Unggah karya', detail: 'Berkas PDF, gambar, atau tautan proyek.' },
      { icon: SquareTerminal, title: 'Analisis rubrik', detail: 'Bukti diperiksa terhadap misi.' },
      { icon: CheckCircle2, title: 'Terverifikasi', detail: 'Karya masuk galeri portofolio.' },
    ];

function EmptyActionBoard() {
  return (
    <div className="@container">
      <section className="flex flex-col gap-6 rounded-xl border border-[#dce4df] bg-white p-5 @2xl:flex-row @2xl:items-center @2xl:justify-between @2xl:px-6 @2xl:py-7 dark:border-[#233235] dark:bg-[#101c1e]">
        <div className="max-w-md">
          <div className="mb-3 grid size-10 place-items-center rounded-xl bg-[#e2f4ed] text-[#28624e] dark:bg-[#183431] dark:text-[#9ee5c4]">
            <Compass className="size-4" aria-hidden="true" />
          </div>
          <h2 className="text-xl font-bold tracking-tight @2xl:text-2xl">
            Belum ada target belajar aktif
          </h2>
          <p className="mt-1 text-sm leading-5 text-[#526260] dark:text-[#a1b6b2]">
            Pilih topik di Peta Langkah Belajar untuk mengaktifkan target. Tugas praktik dan bukti karya akan muncul di sini.
          </p>
          <Link
            href="/learning-paths"
            className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#23594b] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#194639] @2xl:min-h-9 dark:bg-[#9ee5c4] dark:text-[#102720] dark:hover:bg-[#b5efd5]"
          >
            <BookOpen className="size-3.5 shrink-0" aria-hidden="true" />
            Pilih topik di Peta Langkah Belajar
            <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
          </Link>
        </div>
        <aside className="shrink-0 rounded-lg border border-[#dce4df] bg-[#f4f8f5] p-4 @2xl:w-[202px] dark:border-[#233235] dark:bg-[#182628]">
          <h3 className="flex items-center gap-2 text-xs font-semibold">
            <BookOpen className="size-3.5 text-[#28624e] dark:text-[#9ee5c4]" aria-hidden="true" />
            Target belajar
          </h3>
          <p className="my-1.5 text-base font-bold text-[#28624e] dark:text-[#9ee5c4]">0 target aktif</p>
          <p className="text-xs leading-4 text-[#526260] dark:text-[#a1b6b2]">
            Papan ini mengikuti topik yang sedang kamu pelajari.
          </p>
        </aside>
      </section>
      <section className="mt-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Setelah target aktif</h2>
          <span className="text-[11px] text-[#526260] dark:text-[#b0c6c1]">Alur Bukti Karya</span>
        </div>
        <ul className="grid gap-2.5 @2xl:grid-cols-3">
          {proofSteps.map(({ icon: Icon, title, detail }) => (
            <li key={title} className="flex items-center gap-2 rounded-lg border border-[#dce4df] bg-white p-2.5 dark:border-[#233235] dark:bg-[#101c1e]">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[#e2f4ed] text-[#28624e] dark:bg-[#183431] dark:text-[#9ee5c4]">
                <Icon className="size-3.5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-xs font-semibold">{title}</h3>
                <p className="text-[11px] leading-4 text-[#526260] dark:text-[#a1b6b2]">{detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function PipelinesClientView({
  initialTopicId,
  initialContext = null,
  initialGallery = null,
}: PipelinesClientViewProps) {
  const supabase = createClient();
  const canEditSettings = useCan('edit-settings');
  const canCreateDeals = useCan('send-messages');
  const { accountId } = useAuth();

  // Tab mode: "execution" (Primary Design code.html) vs "matrix" (Kanban Board)
  const [activeTab, setActiveTab] = useState<'execution' | 'matrix'>('execution');

  // Lazy Kanban state: only fetched when matrix tab is requested
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [selectedPipelineId, setSelectedPipelineId] = useState<string>('');
  const [stages, setStages] = useState<PipelineStage[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [kanbanLoading, setKanbanLoading] = useState(false);
  const hasLoadedKanbanRef = useRef(false);
  const kanbanRequestRef = useRef<Promise<void> | null>(null);
  const loadedPipelineIdRef = useRef<string | null>(null);

  // Dialog / sheet state
  const [newPipelineOpen, setNewPipelineOpen] = useState(false);
  const [newPipelineName, setNewPipelineName] = useState('');
  const [creating, setCreating] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Mission form state
  const [dealFormOpen, setDealFormOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState<Deal | null>(null);
  const [defaultStageId, setDefaultStageId] = useState<string>('');

  // Proof Modal state
  const [proofModalOpen, setProofModalOpen] = useState(false);
  const [activeProofDeal, setActiveProofDeal] = useState<Deal | null>(null);

  const loadPipelines = useCallback(async () => {
    const { data, error } = await supabase
      .from('pipelines')
      .select('*')
      .order('created_at');
    if (error) {
      console.error('Failed to load pipelines:', error.message);
      return [];
    }
    return data ?? [];
  }, [supabase]);

  const loadStages = useCallback(
    async (pipelineId: string) => {
      const { data } = await supabase
        .from('pipeline_stages')
        .select('*')
        .eq('pipeline_id', pipelineId)
        .order('position');
      return data ?? [];
    },
    [supabase]
  );

  const loadDeals = useCallback(
    async (pipelineId: string) => {
      const { data, error } = await supabase
        .from('deals')
        .select('*, contact:contacts(*), assignee:profiles!deals_assigned_to_fkey(*)')
        .eq('pipeline_id', pipelineId)
        .order('created_at', { ascending: false });
      if (error) {
        console.error('Failed to load deals:', error.message);
        return [];
      }
      const allDeals = (data ?? []) as Deal[];
      const missionIds = Array.from(
        new Set(
          allDeals
            .map((deal) => deal.mission_id)
            .filter((id): id is string => typeof id === 'string' && id.length > 0)
        )
      );
      if (missionIds.length === 0) return allDeals;

      const { data: missionRows, error: missionError } = await supabase
        .from('missions')
        .select('id, topic_id')
        .in('id', missionIds);
      if (missionError) {
        console.error('Failed to load deal missions:', missionError.message);
        return allDeals;
      }
      const missionsById = new Map<string, KanbanMissionRef>();
      for (const row of (missionRows ?? []) as Array<{ id?: unknown; topic_id?: unknown }>) {
        if (typeof row.id === 'string') {
          missionsById.set(row.id, {
            id: row.id,
            topic_id: typeof row.topic_id === 'string' ? row.topic_id : null,
          });
        }
      }

      const topicIds = Array.from(
        new Set(
          Array.from(missionsById.values())
            .map((mission) => mission.topic_id)
            .filter((id): id is string => typeof id === 'string' && id.length > 0)
        )
      );
      const topicsById = new Map<string, KanbanTopicRef>();
      if (topicIds.length > 0) {
        const { data: topicRows, error: topicError } = await supabase
          .from('topics')
          .select('id, status')
          .in('id', topicIds);
        if (topicError) {
          console.error('Failed to load deal topics:', topicError.message);
          return allDeals;
        }
        for (const row of (topicRows ?? []) as Array<{ id?: unknown; status?: unknown }>) {
          if (typeof row.id === 'string') {
            topicsById.set(row.id, {
              id: row.id,
              status: typeof row.status === 'string' ? row.status : null,
            });
          }
        }
      }

      return filterVisibleKanbanDeals(allDeals, missionsById, topicsById);
    },
    [supabase]
  );

  // On-demand fetch when user switches to Kanban matrix tab
  const fetchKanbanData = useCallback((): Promise<void> => {
    if (hasLoadedKanbanRef.current) return Promise.resolve();
    // Dedupe: prefetch saat hover/focus dan klik tab tidak memicu fetch ganda.
    if (kanbanRequestRef.current) return kanbanRequestRef.current;

    const request = (async () => {
      setKanbanLoading(true);
      try {
        const list = await loadPipelines();
        setPipelines(list);
        let activeId = selectedPipelineId;
        if (!activeId && list.length > 0) {
          activeId = list[0].id;
          setSelectedPipelineId(activeId);
        }
        if (activeId) {
          const [s, d] = await Promise.all([
            loadStages(activeId),
            loadDeals(activeId),
          ]);
          setStages(s);
          setDeals(d);
          loadedPipelineIdRef.current = activeId;
        }
        hasLoadedKanbanRef.current = true;
      } catch (err) {
        console.error('Failed to load Kanban data:', err);
      } finally {
        kanbanRequestRef.current = null;
        setKanbanLoading(false);
      }
    })();

    kanbanRequestRef.current = request;
    return request;
  }, [loadPipelines, loadStages, loadDeals, selectedPipelineId]);

  // Prefetch data Kanban saat pengguna mengarahkan kursor/fokus ke tab
  // Matriks, sehingga perpindahan tab terasa instan.
  const prefetchKanban = useCallback(() => {
    if (activeTab === 'matrix' || hasLoadedKanbanRef.current) return;
    void fetchKanbanData();
  }, [activeTab, fetchKanbanData]);

  // Trigger lazy loading only when activeTab is matrix and hasn't loaded yet
  useEffect(() => {
    if (activeTab === 'matrix' && !hasLoadedKanbanRef.current) {
      void fetchKanbanData();
    }
  }, [activeTab, fetchKanbanData]);

  // Load stages and deals when selectedPipelineId changes (only inside matrix tab)
  useEffect(() => {
    if (activeTab !== 'matrix' || !selectedPipelineId || !hasLoadedKanbanRef.current) return;
    // Prefetch sudah memuat stage & deal untuk pipeline ini.
    if (loadedPipelineIdRef.current === selectedPipelineId) return;
    if (kanbanRequestRef.current) return;
    let cancelled = false;
    (async () => {
      const [s, d] = await Promise.all([
        loadStages(selectedPipelineId),
        loadDeals(selectedPipelineId),
      ]);
      if (cancelled) return;
      loadedPipelineIdRef.current = selectedPipelineId;
      setStages(s);
      setDeals(d);
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedPipelineId, activeTab, loadStages, loadDeals]);

  const refreshPipelines = useCallback(async () => {
    const list = await loadPipelines();
    setPipelines(list);
    if (list.length === 0) setSelectedPipelineId('');
    else if (!list.some((p) => p.id === selectedPipelineId)) {
      setSelectedPipelineId(list[0].id);
    }
  }, [loadPipelines, selectedPipelineId]);

  const refreshStages = useCallback(async () => {
    if (!selectedPipelineId) return;
    setStages(await loadStages(selectedPipelineId));
  }, [loadStages, selectedPipelineId]);

  const refreshDeals = useCallback(async () => {
    if (!selectedPipelineId) return;
    setDeals(await loadDeals(selectedPipelineId));
  }, [loadDeals, selectedPipelineId]);

  const handleAddDeal = useCallback(
    (stageId?: string) => {
      setEditingDeal(null);
      setDefaultStageId(stageId ?? stages[0]?.id ?? '');
      setDealFormOpen(true);
    },
    [stages]
  );

  const handleEditDeal = useCallback((deal: Deal) => {
    if (!isEditableKanbanDeal(deal)) return;
    setEditingDeal(deal);
    setDefaultStageId(deal.stage_id);
    setDealFormOpen(true);
  }, []);

  const handleOpenProofModal = useCallback((deal: Deal) => {
    setActiveProofDeal(deal);
    setProofModalOpen(true);
  }, []);

  const handleModalProofVerified = useCallback(() => {
    void refreshDeals();
  }, [refreshDeals]);

  async function handleCreatePipeline() {
    const name = newPipelineName.trim();
    if (!name) return;
    setCreating(true);

    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) {
      setCreating(false);
      return;
    }
    if (!accountId) {
      toast.error('Profil belum terhubung dengan akun.');
      setCreating(false);
      return;
    }

    const { data: pipeline, error } = await supabase
      .from('pipelines')
      .insert({ user_id: user.id, account_id: accountId, name })
      .select()
      .single();

    if (error || !pipeline) {
      toast.error('Gagal membuat alur belajar');
      setCreating(false);
      return;
    }

    const stagesPayload = SPEC_DEFAULT_STAGES.map((s) => ({
      pipeline_id: pipeline.id,
      name: s.name,
      color: s.color,
      position: s.position,
    }));
    await supabase.from('pipeline_stages').insert(stagesPayload);

    setNewPipelineName('');
    setNewPipelineOpen(false);
    setSelectedPipelineId(pipeline.id);
    await refreshPipelines();
    setCreating(false);
    toast.success('Alur belajar berhasil dibuat');
  }

  const selectedPipeline = pipelines.find((p) => p.id === selectedPipelineId);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dce4df] dark:border-[#233235]">
        <div role="group" aria-label="Tampilan papan" className="grid w-full grid-cols-2 gap-1 sm:flex sm:w-auto">
          {boardViews.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={activeTab === id}
              onClick={() => setActiveTab(id)}
              onPointerEnter={id === 'matrix' ? prefetchKanban : undefined}
              onFocus={id === 'matrix' ? prefetchKanban : undefined}
              className="flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-t-md border-b-2 border-transparent px-2 py-2 text-xs font-semibold text-[#526260] transition-colors hover:bg-[#edf5f0] aria-pressed:border-[#28624e] aria-pressed:bg-[#e2f4ed] aria-pressed:text-[#16282d] sm:min-h-9 sm:px-3 sm:text-[13px] dark:text-[#a1b6b2] dark:hover:bg-[#182628] dark:aria-pressed:border-[#9ee5c4] dark:aria-pressed:bg-[#183431] dark:aria-pressed:text-[#edf5f3]"
            >
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        {/* Pipeline Controls for Kanban View */}
        {activeTab === 'matrix' && (
          <div className="flex flex-wrap items-center gap-2 pb-1">
            <DropdownMenu>
              <DropdownMenuTrigger className="inline-flex items-center gap-2 rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] px-3 py-1.5 text-xs font-semibold text-[#16282d] dark:text-[#e5ede9] hover:bg-[#f6f3ec] dark:hover:bg-[#152327] shadow-2xs cursor-pointer">
                <GitBranch className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
                <span className="truncate max-w-[140px]">
                  {selectedPipeline?.name ?? 'Pilih Alur'}
                </span>
                <ChevronDown className="h-3 w-3 text-[#73787a] dark:text-[#8ea5a0]" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-56 border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] text-[#16282d] dark:text-[#e5ede9] rounded-xl shadow-lg"
              >
                {pipelines.map((p) => (
                  <DropdownMenuItem
                    key={p.id}
                    onClick={() => setSelectedPipelineId(p.id)}
                    className="text-xs cursor-pointer focus:bg-[#f6f3ec] dark:focus:bg-[#152327] focus:text-[#16282d] dark:focus:text-[#e5ede9]"
                  >
                    <GitBranch className="mr-2 h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
                    {p.name}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator className="bg-[#ebe8e1] dark:bg-white/10" />
                {selectedPipeline && (
                  <DropdownMenuItem
                    onClick={() => setSettingsOpen(true)}
                    className="text-xs cursor-pointer focus:bg-[#f6f3ec] dark:focus:bg-[#152327] focus:text-[#16282d] dark:focus:text-[#e5ede9]"
                  >
                    <Settings className="mr-2 h-3.5 w-3.5" />
                    Kelola Alur
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            <GatedButton
              variant="outline"
              canAct={canEditSettings}
              gateReason="membuat alur belajar"
              onClick={() => setNewPipelineOpen(true)}
              className="border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] text-xs font-medium text-[#16282d] dark:text-[#e5ede9] hover:bg-[#f6f3ec] dark:hover:bg-[#152327] rounded-xl shadow-2xs h-8"
            >
              <Plus className="mr-1 h-3 w-3" />
              Alur Baru
            </GatedButton>

            <GatedButton
              canAct={canCreateDeals}
              gateReason="membuat misi"
              disabled={!selectedPipelineId || stages.length === 0}
              onClick={() => handleAddDeal()}
              className="bg-[#16282d] dark:bg-[#2d6a4f] text-white hover:bg-[#2c3e43] dark:hover:bg-[#3b8564] text-xs font-bold rounded-xl shadow-2xs h-8 px-3"
            >
              <Plus className="mr-1 h-3 w-3" />
              Tambah Misi
            </GatedButton>
          </div>
        )}
      </div>

      {/* TAB 1: 2-Column Split View (60% Execution Flow & Upload vs 40% Verified Gallery) */}
      {activeTab === 'execution' && (
        <NglakoniWorkspace
          key={initialTopicId ?? 'active'}
          topicId={initialTopicId}
          initialContext={initialContext}
          initialGallery={initialGallery}
          emptyState={<EmptyActionBoard />}
          mode="evidence"
        />
      )}

      {/* TAB 2: Multi-Stage Kanban Matrix View */}
      {activeTab === 'matrix' && (
        <div className="flex flex-col gap-6">
          {kanbanLoading && !stages.length ? (
            <PipelineBoardSkeleton />
          ) : (
            <>
              <PipelineAnalytics stages={stages} deals={deals} />
              <PipelineBoard
                stages={stages}
                deals={deals}
                onAddDeal={handleAddDeal}
                onEditDeal={handleEditDeal}
                onVerifyProof={handleOpenProofModal}
              />
            </>
          )}
        </div>
      )}

      {/* Proof Modal for Kanban triggers */}
      {proofModalOpen && (
        <NglakoniProofModal
          isOpen={proofModalOpen}
          onClose={() => {
            setProofModalOpen(false);
            setActiveProofDeal(null);
          }}
          missionTitle={activeProofDeal?.title}
          missionId={activeProofDeal?.mission_id ?? undefined}
          onVerified={handleModalProofVerified}
          mode="evidence"
        />
      )}

      {/* New Pipeline Dialog */}
      <Dialog open={newPipelineOpen} onOpenChange={setNewPipelineOpen}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-[#101c1e] border border-[#ebe8e1] dark:border-white/10 rounded-2xl p-6 shadow-xl text-[#16282d] dark:text-[#e5ede9]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-[#16282d] dark:text-[#e5ede9]">
              Rancang Alur Pembelajaran Mandiri
            </DialogTitle>
          </DialogHeader>
          <div className="py-3 space-y-3">
            <Label className="text-xs font-semibold text-[#16282d] dark:text-[#e5ede9]">
              Nama Alur Belajar / Proyek Kurikulum
            </Label>
            <Input
              value={newPipelineName}
              onChange={(e) => setNewPipelineName(e.target.value)}
              placeholder="Contoh: Penguasaan Arsitektur Distributed Agent"
              className="border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec]/60 dark:bg-[#152327] text-xs text-[#16282d] dark:text-[#e5ede9] placeholder:text-[#73787a] dark:placeholder:text-[#8ea5a0] rounded-xl focus-visible:ring-1 focus-visible:ring-[#496457] dark:focus-visible:ring-[#52b788]"
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleCreatePipeline();
              }}
            />
            <div className="rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec]/40 dark:bg-[#152327]/60 p-3 text-[11px] text-[#73787a] dark:text-[#8ea5a0] leading-relaxed">
              <span className="font-semibold text-[#16282d] dark:text-[#e5ede9] block mb-0.5">
                4 Tahap Tri-Nga Otomatis Diterapkan:
              </span>
              01 Paham (Ngerti) &rarr; 02 Renung (Ngroso) &rarr; 03 Aksi Nyata (Nglakoni) &rarr; 04 Karya Terverifikasi.
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            <Button
              variant="outline"
              onClick={() => setNewPipelineOpen(false)}
              className="border-[#ebe8e1] dark:border-white/10 bg-transparent dark:bg-transparent text-xs font-medium text-[#73787a] dark:text-[#8ea5a0] hover:bg-[#f6f3ec] dark:hover:bg-[#152327] rounded-xl"
            >
              Batal
            </Button>
            <Button
              onClick={() => void handleCreatePipeline()}
              disabled={creating || !newPipelineName.trim()}
              className="bg-[#16282d] dark:bg-[#2d6a4f] text-white hover:bg-[#2c3e43] dark:hover:bg-[#3b8564] text-xs font-semibold rounded-xl"
            >
              {creating ? 'Menyimpan...' : 'Buat Alur Belajar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Pipeline Settings Sheet */}
      {settingsOpen && selectedPipeline && (
        <PipelineSettings
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          pipeline={selectedPipeline}
          stages={stages}
          onPipelinesChanged={refreshPipelines}
          onStagesChanged={refreshStages}
          onCreateNewPipeline={() => {
            setSettingsOpen(false);
            setNewPipelineOpen(true);
          }}
        />
      )}

      {/* Deal Form (Sheet) */}
      {dealFormOpen && (
        <DealForm
          open={dealFormOpen}
          onOpenChange={setDealFormOpen}
          deal={editingDeal}
          pipelineId={selectedPipelineId}
          stages={stages}
          defaultStageId={defaultStageId}
          onSaved={refreshDeals}
        />
      )}
    </>
  );
}
