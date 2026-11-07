"use client";

import { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import { useAuth } from "@/hooks/use-auth";
import { useHorizonData } from "@/hooks/use-horizon-data";
import { useCircadianTimer } from "@/hooks/use-circadian-timer";

import { HorizonHeader } from "@/components/horizon/horizon-header";
import { TopManifestationStepper } from "@/components/horizon/top-manifestation-stepper";
import { InnerHorizonQuoteCard } from "@/components/horizon/inner-horizon-quote-card";
import { DistractionAntidoteCard } from "@/components/horizon/distraction-antidote-card";
import { LearningPracticePipelineCard } from "@/components/horizon/learning-practice-pipeline-card";
import { CircadianRhythmCard } from "@/components/horizon/circadian-rhythm-card";
import { MemoryVaultCard } from "@/components/horizon/memory-vault-card";
import { NeuroscienceExplorationCard } from "@/components/horizon/neuroscience-exploration-card";

// Dynamic code-splitting for heavy modals (loaded strictly on-demand)
const ZenFocusQuizModal = dynamic(
  () => import("@/components/horizon/zen-focus-quiz-modal").then((m) => m.ZenFocusQuizModal),
  { ssr: false }
);
const NglakoniProofModal = dynamic(
  () => import("@/components/horizon/nglakoni-proof-modal").then((m) => m.NglakoniProofModal),
  { ssr: false }
);
const loadMetacognitiveReflectModal = () =>
  import("@/components/horizon/metacognitive-reflect-modal");

const MetacognitiveReflectModal = dynamic(
  () => loadMetacognitiveReflectModal().then((m) => m.MetacognitiveReflectModal),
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
    submitRecallAnswer,
    submitProof,
  } = useHorizonData(fallbackUserName);

  // Client-Side Active Screen Time Tracker (Auto-pauses on background tab)
  const circadianTimer = useCircadianTimer();

  // State Modals
  const [isQuizOpen, setIsQuizOpen] = useState(false);
  const [activeQuizItem, setActiveQuizItem] = useState<{ id: string; title: string }>({
    id: "rec-3",
    title: "Prisma Schema & Vector RAG",
  });
  const [isProofModalOpen, setIsProofModalOpen] = useState(false);
  const [isReflectModalOpen, setIsReflectModalOpen] = useState(false);
  const [isMindfulBreakOpen, setIsMindfulBreakOpen] = useState(false);
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);
  const [isVaultDrawerOpen, setIsVaultDrawerOpen] = useState(false);

  const handlePrefetchReflect = useCallback(() => {
    loadMetacognitiveReflectModal();
  }, []);

  useEffect(() => {
    // Idle prefetch: load reflect modal chunk when browser is idle so opening is 0ms instant
    if (typeof window !== "undefined") {
      if ("requestIdleCallback" in window) {
        window.requestIdleCallback(() => {
          loadMetacognitiveReflectModal();
        });
      } else {
        const timer = setTimeout(() => {
          loadMetacognitiveReflectModal();
        }, 1200);
        return () => clearTimeout(timer);
      }
    }
  }, []);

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

  const handleOpenRecallQuiz = useCallback((customItem?: { id: string; title: string }) => {
    if (customItem) {
      setActiveQuizItem(customItem);
    } else if (data.memoryVault.fadingItems && data.memoryVault.fadingItems.length > 0) {
      const topFading = data.memoryVault.fadingItems[0];
      setActiveQuizItem({
        id: topFading.id,
        title: topFading.conceptTitle,
      });
    } else if (data.memoryVault.preservedItems && data.memoryVault.preservedItems.length > 0) {
      const topPreserved = data.memoryVault.preservedItems[0];
      setActiveQuizItem({
        id: topPreserved.id,
        title: topPreserved.conceptTitle,
      });
    } else {
      setActiveQuizItem({
        id: "rec-3",
        title: "Prisma Schema & Vector RAG",
      });
    }
    setIsQuizOpen(true);
  }, [data.memoryVault]);

  const handleAskSocraticWA = useCallback(() => {
    const activeModule = data.pipeline?.find((m) => m.moduleType === "project") || data.pipeline?.[0];
    const topicTitle = activeModule?.title || "kurikulum pembelajaran mandiri saya";
    const waUrl = `https://wa.me/?text=${encodeURIComponent(
      `Halo Socrates, saya siap berdiskusi dan menguji nalar mengenai ${topicTitle}.`
    )}`;
    window.open(waUrl, "_blank");
  }, [data.pipeline]);

  const handlePrintLearningCard = useCallback(() => {
    window.print();
  }, []);

  const handleAudioAnswer = useCallback(() => {
    setIsVoiceModalOpen(true);
  }, []);

  return (
    <div className="max-w-[1600px] mx-auto min-h-full space-y-4 pb-12">
      {/* 1. Top Header Bar: Status, Streak, Search, User Avatar */}
      <HorizonHeader
        userName={data.learner.displayName}
        whatsappNumber={data.learner.whatsappNumber}
        streakDays={data.learner.streakDays}
        mentalStatus={data.mentalStatus}
        onSearchClick={() => handleOpenRecallQuiz()}
        onOpenReflect={() => setIsReflectModalOpen(true)}
      />

      {/* 2. Top Banner: Alur Manifestasi Belajar Stepper */}
      <TopManifestationStepper
        cycleNumber={data.manifestation.cycleNumber}
        manifestation={data.manifestation}
        onReflectClick={() => setIsReflectModalOpen(true)}
      />

      {/* 3. The Horizon Asymmetric 3-Column Bento Grid (Strictly matching screen.png & code.html) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-stretch">
        {/* Kolom 1 (Kiri - lg:col-span-4): Cakrawala Batin & Penawar Distraksi */}
        <div className="lg:col-span-4 flex flex-col gap-4 justify-start">
          <InnerHorizonQuoteCard
            quote={data.compass.quote}
            attribution={data.compass.attribution}
            timeWib={data.compass.timeWib}
            cognitivePhase={data.compass.cognitivePhase}
            isLoading={isInitialLoading}
            onWriteCompass={() => setIsReflectModalOpen(true)}
          />
          <DistractionAntidoteCard
            title="De-masking Perbandingan Sosial"
            quote="“Perjalananmu adalah garis linear yang unik, bukan algoritma validasi orang lain.”"
            principleTitle="Prinsip Detoks Ego"
            principleContent="Ukur pertumbuhan dari kedalaman pemahaman kemarin, bukan kecepatan orang lain."
            reflectionsCount={data.compass.totalReflectionsCount}
            onReflect={() => setIsReflectModalOpen(true)}
            onPrefetch={handlePrefetchReflect}
          />
        </div>

        {/* Kolom 2 (Tengah - lg:col-span-4): Alur Belajar & Praktik Nyata (Siklus Aktif 4-Modul) */}
        <div className="lg:col-span-4 flex flex-col gap-4 justify-start">
          <LearningPracticePipelineCard
            pipeline={data.pipeline}
            isReadyForAction={data.mentalStatus?.isReadyForAction ?? true}
            onAskSocraticWA={handleAskSocraticWA}
            onUploadProof={() => setIsProofModalOpen(true)}
            onOpenReflect={() => setIsReflectModalOpen(true)}
            onPrefetchReflect={handlePrefetchReflect}
            onPrint={handlePrintLearningCard}
            onAudioAnswer={handleAudioAnswer}
            onStartRecall={() => {
              const recallMod = data.pipeline?.find(
                (m) => m.moduleType === "course" || (m.progressPercent ?? 0) > 0
              );
              handleOpenRecallQuiz({
                id: recallMod?.id || "rec-recall-active",
                title: recallMod?.title || "Refleksi Konsep Esensial",
              });
            }}
          />
        </div>

        {/* Kolom 3 (Kanan - lg:col-span-4): Ritme Sirkadian, Brankas Memori, & Eksplorasi Neurosains */}
        <div className="lg:col-span-4 flex flex-col gap-4 justify-between">
          <CircadianRhythmCard
            screenTimeFormatted={circadianTimer.screenTimeFormatted}
            focusLevel={circadianTimer.focusLevel}
            focusBadgeLabel={circadianTimer.focusBadgeLabel}
            lastBreakFormatted={circadianTimer.lastBreakFormatted}
            hermesStatus={data.circadian.hermesStatus}
            hermesStatusLabel={data.circadian.hermesStatusLabel}
            onTakeBreak={() => setIsMindfulBreakOpen(true)}
          />
          <MemoryVaultCard
            vault={data.memoryVault}
            onStartActiveRecall={() => setIsVaultDrawerOpen(true)}
          />
          <NeuroscienceExplorationCard
            onViewArchive={() => setIsArchiveOpen(true)}
          />
        </div>
      </div>

      {/* Interactive Modals (Code-Split via next/dynamic & Mounted On-Demand) */}
      {isQuizOpen && (
        <ZenFocusQuizModal
          isOpen={isQuizOpen}
          onClose={() => setIsQuizOpen(false)}
          topicTitle={activeQuizItem.title}
          onCompleted={(score, answerText) => {
            const finalText =
              answerText && answerText.trim().length > 0
                ? answerText.trim()
                : "Refleksi nalar mandiri";
            submitRecallAnswer(activeQuizItem.id, finalText, score);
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

      {isReflectModalOpen && (
        <MetacognitiveReflectModal
          isOpen={isReflectModalOpen}
          onClose={() => setIsReflectModalOpen(false)}
          emotionalHistory={data.emotionalDynamics}
          contemplationQuotes={data.contemplationQuotes}
          activeEmotion={data.mentalStatus.frictionState}
          onSubmitReflection={submitReflection}
          onOpenMindfulBreak={() => setIsMindfulBreakOpen(true)}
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
    </div>
  );
}
