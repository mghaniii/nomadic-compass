"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { Pipeline, PipelineStage, Deal } from "@/types";
import { NglakoniExecutionFlow } from "@/components/pipelines/nglakoni-execution-flow";
import {
  NglakoniProofUploader,
  type VerifiedActionEntry,
} from "@/components/pipelines/nglakoni-proof-uploader";
import { NglakoniActionGallery } from "@/components/pipelines/nglakoni-action-gallery";
import { NglakoniPrincipleWidget } from "@/components/pipelines/nglakoni-principle-widget";
import { PipelineBoard } from "@/components/pipelines/pipeline-board";
import { PipelineSettings } from "@/components/pipelines/pipeline-settings";
import { DealForm } from "@/components/pipelines/deal-form";
import { PipelineAnalytics } from "@/components/pipelines/pipeline-analytics";
import { NglakoniProofModal } from "@/components/horizon/nglakoni-proof-modal";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Wrench,
  Flame,
  CheckCircle2,
  ArrowLeft,
  Menu,
  Layers,
  GitBranch,
  Plus,
  ChevronDown,
  Settings,
} from "lucide-react";
import { toast } from "sonner";
import { useCan } from "@/hooks/use-can";
import { useAuth } from "@/hooks/use-auth";
import { GatedButton } from "@/components/ui/gated-button";

// Spec-defined seed — 4 Siklus Manifestasi Belajar Heutagogy (PRD §1.3 & §7.2)
const SPEC_DEFAULT_STAGES = [
  { name: "01 Paham (Ngerti)", color: "#496457", position: 0 },
  { name: "02 Renung (Ngroso)", color: "#2c3e43", position: 1 },
  { name: "03 Aksi Nyata (Nglakoni)", color: "#69250f", position: 2 },
  { name: "04 Karya Terverifikasi", color: "#16282d", position: 3 },
];

export default function PipelinesPage() {
  const supabase = createClient();
  const canEditSettings = useCan("edit-settings");
  const canCreateDeals = useCan("send-messages");
  const { accountId } = useAuth();

  // Tab mode: "execution" (Primary Design code.html) vs "matrix" (Kanban Board)
  const [activeTab, setActiveTab] = useState<"execution" | "matrix">("execution");
  const [flowStep, setFlowStep] = useState<1 | 2 | 3 | 4>(3);
  const [userVerifiedEntries, setUserVerifiedEntries] = useState<VerifiedActionEntry[]>([]);

  // Pipeline kanban state
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [selectedPipelineId, setSelectedPipelineId] = useState<string>("");
  const [stages, setStages] = useState<PipelineStage[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [loading, setLoading] = useState(true);

  // Dialog / sheet state
  const [newPipelineOpen, setNewPipelineOpen] = useState(false);
  const [newPipelineName, setNewPipelineName] = useState("");
  const [creating, setCreating] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Mission form state
  const [dealFormOpen, setDealFormOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState<Deal | null>(null);
  const [defaultStageId, setDefaultStageId] = useState<string>("");

  // 3-Layer Proof Modal state
  const [proofModalOpen, setProofModalOpen] = useState(false);
  const [activeProofDeal, setActiveProofDeal] = useState<Deal | null>(null);

  const seedAttempted = useRef(false);

  const handleOpenSidebar = () => {
    window.dispatchEvent(new CustomEvent("open-sidebar"));
  };

  const handleProofVerified = (entry: VerifiedActionEntry) => {
    setUserVerifiedEntries((prev) => [entry, ...prev]);
    setFlowStep(4);
  };

  const loadPipelines = useCallback(async () => {
    const { data, error } = await supabase
      .from("pipelines")
      .select("*")
      .order("created_at");
    if (error) {
      console.error("Failed to load pipelines:", error.message);
      return [];
    }
    return data ?? [];
  }, [supabase]);

  const loadStages = useCallback(
    async (pipelineId: string) => {
      const { data } = await supabase
        .from("pipeline_stages")
        .select("*")
        .eq("pipeline_id", pipelineId)
        .order("position");
      return data ?? [];
    },
    [supabase],
  );

  const loadDeals = useCallback(
    async (pipelineId: string) => {
      const { data } = await supabase
        .from("deals")
        .select("*, contact:contacts(*), assignee:profiles!deals_assigned_to_fkey(*)")
        .eq("pipeline_id", pipelineId)
        .order("created_at", { ascending: false });
      return (data ?? []) as Deal[];
    },
    [supabase],
  );

  const seedDefaultPipeline = useCallback(async (): Promise<Pipeline | null> => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) return null;
    if (!accountId) return null;

    const { data: pipeline, error } = await supabase
      .from("pipelines")
      .insert({
        user_id: user.id,
        account_id: accountId,
        name: "Alur Praktik & Misi Nyata (Nglakoni)",
      })
      .select()
      .single();

    if (error || !pipeline) {
      console.error("Failed to seed pipeline:", error?.message);
      return null;
    }

    const stagesPayload = SPEC_DEFAULT_STAGES.map((s) => ({
      pipeline_id: pipeline.id,
      name: s.name,
      color: s.color,
      position: s.position,
    }));
    await supabase.from("pipeline_stages").insert(stagesPayload);

    return pipeline as Pipeline;
  }, [supabase, accountId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      let list = await loadPipelines();

      if (list.length === 0 && !seedAttempted.current) {
        seedAttempted.current = true;
        const seeded = await seedDefaultPipeline();
        if (seeded) list = await loadPipelines();
      }

      if (cancelled) return;
      setPipelines(list);
      if (list.length > 0) {
        setSelectedPipelineId((prev) =>
          prev && list.some((p) => p.id === prev) ? prev : list[0].id,
        );
      } else {
        setSelectedPipelineId("");
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadPipelines, seedDefaultPipeline]);

  useEffect(() => {
    if (!selectedPipelineId) {
      setStages([]);
      setDeals([]);
      return;
    }
    let cancelled = false;
    (async () => {
      const [s, d] = await Promise.all([
        loadStages(selectedPipelineId),
        loadDeals(selectedPipelineId),
      ]);
      if (cancelled) return;
      setStages(s);
      setDeals(d);
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedPipelineId, loadStages, loadDeals]);

  const refreshPipelines = useCallback(async () => {
    const list = await loadPipelines();
    setPipelines(list);
    if (list.length === 0) setSelectedPipelineId("");
    else if (!list.some((p) => p.id === selectedPipelineId))
      setSelectedPipelineId(list[0].id);
  }, [loadPipelines, selectedPipelineId]);

  const refreshStages = useCallback(async () => {
    if (!selectedPipelineId) return;
    setStages(await loadStages(selectedPipelineId));
  }, [loadStages, selectedPipelineId]);

  const refreshDeals = useCallback(async () => {
    if (!selectedPipelineId) return;
    setDeals(await loadDeals(selectedPipelineId));
  }, [loadDeals, selectedPipelineId]);

  const handleDealMoved = useCallback(
    async (dealId: string, newStageId: string) => {
      setDeals((prev) =>
        prev.map((d) => (d.id === dealId ? { ...d, stage_id: newStageId } : d)),
      );
      const { error } = await supabase
        .from("deals")
        .update({ stage_id: newStageId })
        .eq("id", dealId);
      if (error) {
        toast.error("Gagal memindahkan misi");
        refreshDeals();
      }
    },
    [supabase, refreshDeals],
  );

  const handleAddDeal = useCallback(
    (stageId?: string) => {
      setEditingDeal(null);
      setDefaultStageId(stageId ?? stages[0]?.id ?? "");
      setDealFormOpen(true);
    },
    [stages],
  );

  const handleEditDeal = useCallback((deal: Deal) => {
    setEditingDeal(deal);
    setDefaultStageId(deal.stage_id);
    setDealFormOpen(true);
  }, []);

  const handleOpenProofModal = useCallback((deal: Deal) => {
    setActiveProofDeal(deal);
    setProofModalOpen(true);
  }, []);

  const handleModalProofVerified = useCallback(async () => {
    if (!activeProofDeal) return;
    const karyaStage = stages.find((s) => s.name.includes("04") || s.position === 3);
    const targetStageId = karyaStage ? karyaStage.id : activeProofDeal.stage_id;

    setDeals((prev) =>
      prev.map((d) =>
        d.id === activeProofDeal.id
          ? { ...d, stage_id: targetStageId, status: "won" }
          : d,
      ),
    );

    const { error } = await supabase
      .from("deals")
      .update({ stage_id: targetStageId, status: "won" })
      .eq("id", activeProofDeal.id);

    if (error) {
      toast.error("Gagal memperbarui status verifikasi misi");
      refreshDeals();
    } else {
      toast.success("Misi berhasil diverifikasi ke tahap 04 Karya Terverifikasi!");
      refreshDeals();
    }
  }, [activeProofDeal, stages, supabase, refreshDeals]);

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
      toast.error("Profil belum terhubung dengan akun.");
      setCreating(false);
      return;
    }

    const { data: pipeline, error } = await supabase
      .from("pipelines")
      .insert({ user_id: user.id, account_id: accountId, name })
      .select()
      .single();

    if (error || !pipeline) {
      toast.error("Gagal membuat alur belajar");
      setCreating(false);
      return;
    }

    const stagesPayload = SPEC_DEFAULT_STAGES.map((s) => ({
      pipeline_id: pipeline.id,
      name: s.name,
      color: s.color,
      position: s.position,
    }));
    await supabase.from("pipeline_stages").insert(stagesPayload);

    setNewPipelineName("");
    setNewPipelineOpen(false);
    setSelectedPipelineId(pipeline.id);
    await refreshPipelines();
    setCreating(false);
    toast.success("Alur belajar berhasil dibuat");
  }

  const selectedPipeline = pipelines.find((p) => p.id === selectedPipelineId);

  if (loading) {
    return (
      <div className="flex flex-col w-full gap-6 pb-12 max-w-7xl mx-auto pt-1 sm:pt-2">
        <div className="flex items-center justify-between">
          <div className="h-9 w-64 animate-pulse rounded-xl bg-[#e5e2db]/60" />
          <div className="h-9 w-32 animate-pulse rounded-xl bg-[#e5e2db]/60" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 flex flex-col gap-6">
            <div className="h-40 animate-pulse rounded-2xl bg-[#e5e2db]/40" />
            <div className="h-96 animate-pulse rounded-2xl bg-[#e5e2db]/40" />
          </div>
          <div className="lg:col-span-5 flex flex-col gap-6">
            <div className="h-80 animate-pulse rounded-2xl bg-[#e5e2db]/40" />
            <div className="h-32 animate-pulse rounded-2xl bg-[#e5e2db]/40" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full gap-6 pb-12 max-w-7xl mx-auto pt-1 sm:pt-2">
      {/* Top Bar / Executive Summary (from code.html) */}
      <section className="w-full flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 pb-1">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleOpenSidebar}
              aria-label="Buka navigasi"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#e5e2db] bg-white text-[#424849] hover:bg-[#f6f3ec] active:bg-[#e5e2db] lg:hidden shrink-0 shadow-2xs"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="w-2.5 h-2.5 rounded-full bg-[#496457] animate-pulse" />
            <span className="text-xs uppercase tracking-widest text-[#496457] font-bold">
              Ruang Eksekusi Nyata
            </span>
            <span className="text-[#73787a] text-xs">•</span>
            <span className="text-xs text-[#424849] font-medium">
              Praktik di Atas Teori
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#16282d] tracking-tight flex items-center gap-2.5">
            <Wrench className="h-6 w-6 text-[#496457]" />
            <span>Papan Aksi Nyata (Nglakoni Board)</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#424849]">
            Pusat pembuktian karya fisik, validasi terminal, dan eksekusi materi dunia nyata.
          </p>
        </div>

        {/* Right Quick Badges & Horizon Return */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-[#ffdbd0]/80 border border-[#ee8b6d]/40 px-3 py-1.5 rounded-full text-[#793019] shadow-2xs">
            <Flame className="h-4 w-4 text-[#69250f]" />
            <span className="text-xs font-bold">Aksi Nyata: 5 Hari</span>
          </div>

          <div className="flex items-center gap-1.5 bg-[#cbead9]/80 border border-[#496457]/20 px-3 py-1.5 rounded-full text-[#496457] shadow-2xs">
            <CheckCircle2 className="h-4 w-4 text-[#496457]" />
            <span className="text-xs font-bold">12 Karya Terverifikasi Vision AI</span>
          </div>

          <Link
            href="/dashboard"
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#f0eee6] hover:bg-[#ebe8e1] text-[#16282d] transition-colors text-xs font-semibold shadow-2xs"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Horizon Dashboard</span>
          </Link>
        </div>
      </section>

      {/* Tab Switcher: Eksekusi & Bukti Fisik vs Matriks Alur (Kanban) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#ebe8e1] pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("execution")}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === "execution"
                ? "bg-[#16282d] text-white shadow-2xs"
                : "bg-white border border-[#ebe8e1] text-[#73787a] hover:bg-[#f6f3ec]"
            }`}
          >
            <Layers className="h-3.5 w-3.5 text-[#cbead9]" />
            <span>Eksekusi & Bukti Fisik (3-Layer Safeguard)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("matrix")}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === "matrix"
                ? "bg-[#16282d] text-white shadow-2xs"
                : "bg-white border border-[#ebe8e1] text-[#73787a] hover:bg-[#f6f3ec]"
            }`}
          >
            <GitBranch className="h-3.5 w-3.5 text-[#496457]" />
            <span>Matriks Alur Belajar (Kanban Board)</span>
          </button>
        </div>

        {/* Pipeline Controls for Kanban View */}
        {activeTab === "matrix" && (
          <div className="flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger className="inline-flex items-center gap-2 rounded-xl border border-[#ebe8e1] bg-white px-3 py-1.5 text-xs font-semibold text-[#16282d] hover:bg-[#f6f3ec] shadow-2xs cursor-pointer">
                <GitBranch className="h-3.5 w-3.5 text-[#496457]" />
                <span className="truncate max-w-[140px]">
                  {selectedPipeline?.name ?? "Pilih Alur"}
                </span>
                <ChevronDown className="h-3 w-3 text-[#73787a]" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-56 border-[#ebe8e1] bg-white text-[#16282d] rounded-xl shadow-lg"
              >
                {pipelines.map((p) => (
                  <DropdownMenuItem
                    key={p.id}
                    onClick={() => setSelectedPipelineId(p.id)}
                    className="text-xs cursor-pointer"
                  >
                    <GitBranch className="mr-2 h-3.5 w-3.5 text-[#496457]" />
                    {p.name}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator className="bg-[#ebe8e1]" />
                {selectedPipeline && (
                  <DropdownMenuItem
                    onClick={() => setSettingsOpen(true)}
                    className="text-xs cursor-pointer"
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
              className="border-[#ebe8e1] bg-white text-xs font-medium text-[#16282d] hover:bg-[#f6f3ec] rounded-xl shadow-2xs h-8"
            >
              <Plus className="mr-1 h-3 w-3" />
              Alur Baru
            </GatedButton>

            <GatedButton
              canAct={canCreateDeals}
              gateReason="membuat misi"
              disabled={!selectedPipelineId || stages.length === 0}
              onClick={() => handleAddDeal()}
              className="bg-[#16282d] text-white hover:bg-[#2c3e43] text-xs font-bold rounded-xl shadow-2xs h-8 px-3"
            >
              <Plus className="mr-1 h-3 w-3" />
              Tambah Misi
            </GatedButton>
          </div>
        )}
      </div>

      {/* TAB 1: 2-Column Split View (60% Execution Flow & Upload vs 40% Verified Gallery) */}
      {activeTab === "execution" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN: Pipeline Flow & Active Proof Upload (7 cols desktop ~60%) */}
          <div className="lg:col-span-7 flex flex-col gap-6">
            <NglakoniExecutionFlow currentStep={flowStep} />
            <NglakoniProofUploader
              onProofVerified={handleProofVerified}
              onAdvanceStep={() => setFlowStep(4)}
            />
          </div>

          {/* RIGHT COLUMN: Galeri Karya Nyata / Verified Portfolio (5 cols desktop ~40%) */}
          <div className="lg:col-span-5 flex flex-col gap-6">
            <NglakoniActionGallery items={userVerifiedEntries} />
            <NglakoniPrincipleWidget />
          </div>
        </div>
      )}

      {/* TAB 2: Multi-Stage Kanban Matrix View */}
      {activeTab === "matrix" && (
        <div className="flex flex-col gap-6">
          <PipelineAnalytics stages={stages} deals={deals} />
          <PipelineBoard
            stages={stages}
            deals={deals}
            onDealMoved={handleDealMoved}
            onAddDeal={handleAddDeal}
            onEditDeal={handleEditDeal}
            onVerifyProof={handleOpenProofModal}
          />
        </div>
      )}

      {/* 3-Layer Proof Modal for Kanban triggers */}
      <NglakoniProofModal
        isOpen={proofModalOpen}
        onClose={() => {
          setProofModalOpen(false);
          setActiveProofDeal(null);
        }}
        missionTitle={activeProofDeal?.title}
        onVerified={handleModalProofVerified}
      />

      {/* New Pipeline Dialog */}
      <Dialog open={newPipelineOpen} onOpenChange={setNewPipelineOpen}>
        <DialogContent className="sm:max-w-md bg-white border border-[#ebe8e1] rounded-2xl p-6 shadow-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-[#16282d]">
              Rancang Alur Pembelajaran Mandiri
            </DialogTitle>
          </DialogHeader>
          <div className="py-3 space-y-3">
            <Label className="text-xs font-semibold text-[#16282d]">
              Nama Alur Belajar / Proyek Kurikulum
            </Label>
            <Input
              value={newPipelineName}
              onChange={(e) => setNewPipelineName(e.target.value)}
              placeholder="Contoh: Penguasaan Arsitektur Distributed Agent"
              className="border-[#ebe8e1] bg-[#f6f3ec]/60 text-xs text-[#16282d] rounded-xl focus-visible:ring-1 focus-visible:ring-[#496457]"
              onKeyDown={(e) => {
                if (e.key === "Enter") handleCreatePipeline();
              }}
            />
            <div className="rounded-xl border border-[#ebe8e1] bg-[#f6f3ec]/40 p-3 text-[11px] text-[#73787a] leading-relaxed">
              <span className="font-semibold text-[#16282d] block mb-0.5">
                4 Tahap Tri-Nga Otomatis Diterapkan:
              </span>
              01 Paham (Ngerti) → 02 Renung (Ngroso) → 03 Aksi Nyata (Nglakoni) → 04 Karya Terverifikasi.
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            <Button
              variant="outline"
              onClick={() => setNewPipelineOpen(false)}
              className="border-[#ebe8e1] text-xs font-medium text-[#73787a] hover:bg-[#f6f3ec] rounded-xl"
            >
              Batal
            </Button>
            <Button
              onClick={handleCreatePipeline}
              disabled={creating || !newPipelineName.trim()}
              className="bg-[#16282d] text-white hover:bg-[#2c3e43] text-xs font-semibold rounded-xl"
            >
              {creating ? "Menyimpan..." : "Buat Alur Belajar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Pipeline Settings */}
      {selectedPipeline && (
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
      <DealForm
        open={dealFormOpen}
        onOpenChange={setDealFormOpen}
        deal={editingDeal}
        pipelineId={selectedPipelineId}
        stages={stages}
        defaultStageId={defaultStageId}
        onSaved={refreshDeals}
      />
    </div>
  );
}
