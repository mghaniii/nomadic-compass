"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import { useAuth } from "@/hooks/use-auth";
import { useHorizonData } from "@/hooks/use-horizon-data";
import { useCircadianTimerContext } from "@/contexts/circadian-timer-context";

import { HorizonHeader } from "@/components/horizon/horizon-header";
import { TopManifestationStepper } from "@/components/horizon/top-manifestation-stepper";
import { InnerHorizonQuoteCard } from "@/components/horizon/inner-horizon-quote-card";
import { CircadianPlannerCard } from "@/components/horizon/circadian-planner-card";
import { LearningPracticePipelineCard } from "@/components/horizon/learning-practice-pipeline-card";
import { CircadianRhythmCard } from "@/components/horizon/circadian-rhythm-card";
import { MemoryVaultCard } from "@/components/horizon/memory-vault-card";
import { NeuroscienceExplorationCard } from "@/components/horizon/neuroscience-exploration-card";
import type { CircadianRoutineDraft, CircadianTemplate } from "@/components/horizon/circadian-routine-input-sheet";
import type { CircadianRecommendation } from "@/components/horizon/circadian-routine-result-sheet";
import type { ZenQuizMode } from "@/lib/horizon/zen-quiz-types";
import { resolveRecallQuizTopicId } from "@/lib/horizon/quiz-topic-selection";

// Dynamic code-splitting for heavy modals (loaded strictly on-demand)
const ZenFocusQuizModal = dynamic(
  () => import("@/components/horizon/zen-focus-quiz-modal").then((m) => m.ZenFocusQuizModal),
  { ssr: false }
);
const NglakoniProofModal = dynamic(
  () => import("@/components/horizon/nglakoni-proof-modal").then((m) => m.NglakoniProofModal),
  { ssr: false }
);
const MindfulBreakModal = dynamic(
  () => import("@/components/horizon/mindful-break-modal").then((m) => m.MindfulBreakModal),
  { ssr: false }
);
const NeuroscienceArchiveModal = dynamic(
  () => import("@/components/horizon/neuroscience-archive-modal").then((m) => m.NeuroscienceArchiveModal),
  { ssr: false }
);
const VoiceSocraticModal = dynamic(
  () => import("@/components/horizon/voice-socratic-modal").then((m) => m.VoiceSocraticModal),
  { ssr: false }
);
const BrainKnowledgeVaultDrawer = dynamic(
  () => import("@/components/horizon/brain-knowledge-vault-drawer").then((m) => m.BrainKnowledgeVaultDrawer),
  { ssr: false }
);
const CircadianRoutineInputSheet = dynamic(
  () => import("@/components/horizon/circadian-routine-input-sheet").then((m) => m.CircadianRoutineInputSheet),
  { ssr: false }
);
const CircadianRoutineResultSheet = dynamic(
  () => import("@/components/horizon/circadian-routine-result-sheet").then((m) => m.CircadianRoutineResultSheet),
  { ssr: false }
);

export default function DashboardPage() {
  const { user, profile } = useAuth();
  const rawEmail = user?.email || "";
  const isAnonymousEmail =
    rawEmail.startsWith("anon-") ||
    rawEmail.startsWith("anon@") ||
    rawEmail.endsWith("@nomadic-compass.internal");

  const fallbackUserName =
    profile?.full_name?.trim() ||
    user?.user_metadata?.full_name?.trim() ||
    user?.user_metadata?.name?.trim() ||
    (!isAnonymousEmail && rawEmail ? rawEmail.split("@")[0] : "") ||
    "Pembelajar";

  const {
    data,
    isInitialLoading,
    refetch,
    submitReflection,
    submitProof,
  } = useHorizonData(fallbackUserName);

  // Client-Side Active Screen Time Tracker (Auto-pauses on background tab)
  const circadianTimer = useCircadianTimerContext();

  // State Modals
  const [isQuizOpen, setIsQuizOpen] = useState(false);
  const [quizMode, setQuizMode] = useState<ZenQuizMode>("zen");
  const [activeQuizTopicId, setActiveQuizTopicId] = useState<string | undefined>(
    undefined
  );
  const [activeQuizItem, setActiveQuizItem] = useState<{ id: string; title: string }>({
    id: "rec-3",
    title: "Prisma Schema & Vector RAG",
  });
  const [isProofModalOpen, setIsProofModalOpen] = useState(false);
  const [isMindfulBreakOpen, setIsMindfulBreakOpen] = useState(false);
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);
  const [isVaultDrawerOpen, setIsVaultDrawerOpen] = useState(false);
  const [isRoutineInputOpen, setIsRoutineInputOpen] = useState(false);
  const [isRoutineResultOpen, setIsRoutineResultOpen] = useState(false);
  const [routineDraft, setRoutineDraft] = useState<CircadianRoutineDraft | null>(null);
  const [circadianRecommendation, setCircadianRecommendation] = useState<CircadianRecommendation | null>(null);
  const [planProviderUsed, setPlanProviderUsed] = useState<string | null>(null);
  const [isAnalyzingRoutine, setIsAnalyzingRoutine] = useState(false);
  const [isSavingPlan, setIsSavingPlan] = useState(false);

  // Form input rutinitas terisi ulang dari rencana aktif (kecuali zona
  // bersiap yang memang tidak disimpan — gunakan default).
  const routineInitialDraft = useMemo<CircadianRoutineDraft | null>(() => {
    const plan = data.activeCircadianPlan;
    if (!plan || plan.activities.length === 0) return null;
    const validTemplates: readonly CircadianTemplate[] = ["Pelajar SMA", "Mahasiswa", "Pekerja"];
    const template: CircadianTemplate = validTemplates.includes(
      plan.template as CircadianTemplate
    )
      ? (plan.template as CircadianTemplate)
      : "Pelajar SMA";
    return {
      template,
      activities: plan.activities.map((a) => ({
        name: a.name,
        start: a.start,
        end: a.end,
      })),
      microDurationMinutes: plan.microDurationMinutes,
      prepMinutes: 20,
      sleepTarget: plan.sleepTarget,
    };
  }, [data.activeCircadianPlan]);

  useEffect(() => {
    const handleProofVerified = () => {
      refetch();
    };
    if (typeof window !== "undefined") {
      window.addEventListener("horizon-proof-verified", handleProofVerified);
    }
    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("horizon-proof-verified", handleProofVerified);
      }
    };
  }, [refetch]);

  // Quote Cakrawala Harian: dashboard selalu langsung tampil; saat sistem
  // memutuskan quote hari ini perlu dibangkitkan, AI jalan di background dan
  // kartu diperbarui seketika setelah sukses. Kegagalan diam-diam diabaikan —
  // pengguna tidak pernah menunggu atau melihat error.
  useEffect(() => {
    if (!data.compass.dailyQuotePending) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12_000);
    fetch("/api/horizon/daily-quote", { method: "POST", signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json?.success) refetch();
      })
      .catch(() => {})
      .finally(() => clearTimeout(timer));
    return () => ctrl.abort();
  }, [data.compass.dailyQuotePending, refetch]);

  const handleAnalyzeRoutine = useCallback(async (draft: CircadianRoutineDraft) => {
    setIsAnalyzingRoutine(true);
    try {
      const res = await fetch("/api/horizon/circadian", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template: draft.template,
          activities: draft.activities,
          microDurationMinutes: draft.microDurationMinutes,
          prepMinutes: draft.prepMinutes,
          sleepTarget: draft.sleepTarget,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Analisa rutinitas gagal");
      }
      setRoutineDraft(draft);
      setCircadianRecommendation(json.data as CircadianRecommendation);
      setPlanProviderUsed(json.data?.providerUsed ?? null);
      setIsRoutineInputOpen(false);
      setIsRoutineResultOpen(true);
    } catch (err) {
      console.error("[Circadian Analyze]", err);
    } finally {
      setIsAnalyzingRoutine(false);
    }
  }, []);

  const handleSaveCircadianPlan = useCallback(async () => {
    if (!routineDraft || !circadianRecommendation) return;
    setIsSavingPlan(true);
    try {
      const res = await fetch("/api/horizon/circadian/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template: routineDraft.template,
          activities: routineDraft.activities,
          microDurationMinutes: routineDraft.microDurationMinutes,
          sleepTarget: routineDraft.sleepTarget,
          recommendedSlots: circadianRecommendation.slots,
          healthGuards: circadianRecommendation.healthGuards,
          providerUsed: planProviderUsed ?? undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal menyimpan perencanaan sirkadian");
      }
      setIsRoutineResultOpen(false);
      refetch();
    } catch (err) {
      console.error("[Circadian Save]", err);
    } finally {
      setIsSavingPlan(false);
    }
  }, [routineDraft, circadianRecommendation, planProviderUsed, refetch]);

  const handleOpenRecallQuiz = useCallback(
    (customItem?: { id: string; title: string; topicId?: string | null }) => {
      // Topik kuis mengikuti item yang diklik di bilah kanan (drawer Brankas
      // Pengetahuan), bukan kartu vault pertama yang bisa berasal dari topik lama.
      // Bila item tidak punya topic_id, jatuh ke topik aktif dashboard.
      if (customItem) {
        setActiveQuizItem(customItem);
        setActiveQuizTopicId(
          resolveRecallQuizTopicId({
            clickedTopicId: customItem.topicId,
            activeTopicId: data.activeTopicId,
          })
        );
      } else if (data.memoryVault.fadingItems && data.memoryVault.fadingItems.length > 0) {
        const topFading = data.memoryVault.fadingItems[0];
        setActiveQuizItem({
          id: topFading.id,
          title: topFading.conceptTitle,
        });
        setActiveQuizTopicId(
          resolveRecallQuizTopicId({
            clickedTopicId: topFading.topicId,
            activeTopicId: data.activeTopicId,
          })
        );
      } else if (data.memoryVault.preservedItems && data.memoryVault.preservedItems.length > 0) {
        const topPreserved = data.memoryVault.preservedItems[0];
        setActiveQuizItem({
          id: topPreserved.id,
          title: topPreserved.conceptTitle,
        });
        setActiveQuizTopicId(
          resolveRecallQuizTopicId({
            clickedTopicId: topPreserved.topicId,
            activeTopicId: data.activeTopicId,
          })
        );
      } else {
        setActiveQuizItem({
          id: "rec-3",
          title: "Prisma Schema & Vector RAG",
        });
        setActiveQuizTopicId(
          resolveRecallQuizTopicId({ activeTopicId: data.activeTopicId })
        );
      }
      setQuizMode("active-recall");
      setIsQuizOpen(true);
    },
    [data.memoryVault, data.activeTopicId]
  );

  const handleAskSocraticWA = useCallback(() => {
    const activeModule = data.pipeline?.find((m) => m.moduleType === "project") || data.pipeline?.[0];
    const topicTitle = activeModule?.title || "kurikulum pembelajaran mandiri saya";
    const waUrl = `https://wa.me/?text=${encodeURIComponent(
      `Halo Socrates, saya siap berdiskusi dan menguji nalar mengenai ${topicTitle}.`
    )}`;
    window.open(waUrl, "_blank");
  }, [data.pipeline]);

  const handleAudioAnswer = useCallback(() => {
    setIsVoiceModalOpen(true);
  }, []);

  return (
    <div className="max-w-[1200px] mx-auto min-h-full space-y-8 pb-12">
      {/* 1. Top Header Bar: Status, Streak, Search, User Avatar */}
      <HorizonHeader
        userName={data.learner.displayName}
        whatsappNumber={data.learner.whatsappNumber}
        streakDays={data.learner.streakDays}
        mentalStatus={data.mentalStatus}
      />

      {/* 2. Focus Banners: Cakrawala Batin (2-kolom) + Perencana Sirkadian (1-kolom) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 items-stretch">
        <div className="lg:col-span-2 flex">
          <InnerHorizonQuoteCard
            quote={data.compass.quote}
            attribution={data.compass.attribution}
            timeWib={data.compass.timeWib}
            cognitivePhase={data.compass.cognitivePhase}
            isLoading={isInitialLoading}

          />
        </div>
        <CircadianPlannerCard
          activeCircadianPlan={data.activeCircadianPlan}
          onPrimaryAction={() => setIsRoutineInputOpen(true)}
        />
      </div>

      {/* 3. Learning Flow: 4-Step Tri-Nga Manifestation */}
      <TopManifestationStepper
        cycleNumber={data.manifestation.cycleNumber}
        manifestation={data.manifestation}
      />

      {/* 4. Widgets Grid: 2 Kolom Seimbang */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-stretch">
        <LearningPracticePipelineCard
          pipeline={data.pipeline}
          isReadyForAction={data.mentalStatus?.isReadyForAction ?? true}
          onAskSocraticWA={handleAskSocraticWA}
          onUploadProof={() => setIsProofModalOpen(true)}
          onAudioAnswer={handleAudioAnswer}
        />
        <CircadianRhythmCard
          screenTimeFormatted={circadianTimer.screenTimeFormatted}
          sessionSeconds={circadianTimer.sessionSeconds}
          focusLevel={circadianTimer.focusLevel}
          focusBadgeLabel={circadianTimer.focusBadgeLabel}
          lastBreakFormatted={circadianTimer.lastBreakFormatted}
          activeCircadianPlan={data.activeCircadianPlan}
          onTakeBreak={() => setIsMindfulBreakOpen(true)}
        />
        <MemoryVaultCard
          vault={data.memoryVault}
          onStartActiveRecall={() => setIsVaultDrawerOpen(true)}
        />
        <NeuroscienceExplorationCard
          item={data.neuroscience}
          onViewArchive={() => setIsArchiveOpen(true)}
        />
      </div>


      {/* Interactive Modals (Code-Split via next/dynamic & Mounted On-Demand) */}
      {isQuizOpen && (
        <ZenFocusQuizModal
          isOpen={isQuizOpen}
          onClose={() => setIsQuizOpen(false)}
          topicId={resolveRecallQuizTopicId({
            clickedTopicId: activeQuizTopicId,
            activeTopicId: data.activeTopicId,
          })}
          topicTitle={activeQuizItem.title}
          mode={quizMode}
          onCompleted={() => {
            refetch();
          }}
        />
      )}

      {isProofModalOpen && (
        <NglakoniProofModal
          isOpen={isProofModalOpen}
          onClose={() => setIsProofModalOpen(false)}
          missionTitle={
            data.pipeline?.find((m) => m.moduleType === "project")?.title ||
            "Aksi Nyata Pembelajaran Mandiri"
          }
          onVerified={async () => {
            await submitProof(
              "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c",
              "Bukti Nglakoni Proyek Belajar"
            );
            refetch();
          }}
        />
      )}

      {isMindfulBreakOpen && (
        <MindfulBreakModal
          isOpen={isMindfulBreakOpen}
          onClose={() => setIsMindfulBreakOpen(false)}
          onBreakCompleted={circadianTimer.recordBreakCompleted}
        />
      )}

      {isArchiveOpen && (
        <NeuroscienceArchiveModal
          isOpen={isArchiveOpen}
          onClose={() => setIsArchiveOpen(false)}
        />
      )}

      {isVoiceModalOpen && (
        <VoiceSocraticModal
          isOpen={isVoiceModalOpen}
          onClose={() => setIsVoiceModalOpen(false)}
          contextQuestion={
            data.pipeline?.find((m) => m.moduleType === "course")?.description ||
            `Jelaskan bagaimana pemahaman Anda mengenai prinsip konsep ${data.pipeline?.[0]?.title || "materi ini"}?`
          }
          onAnswerSubmitted={(transcript) => {
            submitReflection(
              `Refleksi Suara Sokratis: "${transcript}"`,
              { confidence: 5, difficulty: 3, energy: 4 }
            );
          }}
        />
      )}

      {isVaultDrawerOpen && (
        <BrainKnowledgeVaultDrawer
          isOpen={isVaultDrawerOpen}
          onClose={() => setIsVaultDrawerOpen(false)}
          vault={data.memoryVault}
          onStartRecallQuiz={(item) => {
            setIsVaultDrawerOpen(false);
            handleOpenRecallQuiz(item);
          }}
        />
      )}

      {isRoutineInputOpen && (
        <CircadianRoutineInputSheet
          isOpen={isRoutineInputOpen}
          onClose={() => setIsRoutineInputOpen(false)}
          onAnalyze={handleAnalyzeRoutine}
          analyzing={isAnalyzingRoutine}
          initialDraft={routineInitialDraft}
        />
      )}

      {isRoutineResultOpen && (
        <CircadianRoutineResultSheet
          isOpen={isRoutineResultOpen}
          onClose={() => setIsRoutineResultOpen(false)}
          recommendation={circadianRecommendation}
          onBack={() => {
            setIsRoutineResultOpen(false);
            setIsRoutineInputOpen(true);
          }}
          onSave={handleSaveCircadianPlan}
          saving={isSavingPlan}
        />
      )}
    </div>
  );
}
