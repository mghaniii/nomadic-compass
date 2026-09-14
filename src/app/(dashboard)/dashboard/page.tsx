"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useHorizonData } from "@/hooks/use-horizon-data";

import { HorizonHeader } from "@/components/horizon/horizon-header";
import { TopManifestationStepper } from "@/components/horizon/top-manifestation-stepper";
import { InnerHorizonQuoteCard } from "@/components/horizon/inner-horizon-quote-card";
import { DistractionAntidoteCard } from "@/components/horizon/distraction-antidote-card";
import { LearningPracticePipelineCard } from "@/components/horizon/learning-practice-pipeline-card";
import { CircadianRhythmCard } from "@/components/horizon/circadian-rhythm-card";
import { MemoryVaultCard } from "@/components/horizon/memory-vault-card";
import { NeuroscienceExplorationCard } from "@/components/horizon/neuroscience-exploration-card";
import { ZenFocusQuizModal } from "@/components/horizon/zen-focus-quiz-modal";
import { NglakoniProofModal } from "@/components/horizon/nglakoni-proof-modal";
import { ReflectCompassModal } from "@/components/horizon/reflect-compass-modal";

export default function DashboardPage() {
  const { user } = useAuth();
  const fallbackUserName =
    user?.user_metadata?.full_name ||
    (user?.email ? user.email.split("@")[0] : "Alex");

  const {
    data,
    refetch,
    submitReflection,
    submitRecallAnswer,
    submitProof,
  } = useHorizonData(fallbackUserName);

  // State Modals
  const [isQuizOpen, setIsQuizOpen] = useState(false);
  const [activeQuizItem, setActiveQuizItem] = useState<{ id: string; title: string }>({
    id: "rec-3",
    title: "Prisma Schema & Vector RAG",
  });
  const [isProofModalOpen, setIsProofModalOpen] = useState(false);
  const [isReflectModalOpen, setIsReflectModalOpen] = useState(false);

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

  const handleOpenRecallQuiz = (customItem?: { id: string; title: string }) => {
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
  };

  const handleAskSocraticWA = () => {
    const waUrl = `https://wa.me/?text=${encodeURIComponent(
      "Halo Socrates, saya siap berdiskusi mengenai implementasi Webhook Meta WhatsApp dan arsitektur VPS 4GB."
    )}`;
    window.open(waUrl, "_blank");
  };

  const handlePrintLearningCard = () => {
    window.print();
  };

  const handleAudioAnswer = () => {
    alert(
      "Fitur Jawab Suara (Groq Whisper): Rekaman mikrofon siap ditranskripsi secara instan untuk verifikasi nalar Socratic."
    );
  };

  return (
    <div className="max-w-[1600px] mx-auto min-h-full space-y-4 pb-12">
      {/* 1. Top Header Bar: Status, Streak, Search, User Avatar */}
      <HorizonHeader
        userName={data.learner.displayName}
        whatsappNumber={data.learner.whatsappNumber}
        streakDays={data.learner.streakDays}
        onSearchClick={() => handleOpenRecallQuiz()}
      />

      {/* 2. Top Banner: Alur Manifestasi Belajar Stepper */}
      <TopManifestationStepper
        cycleNumber={data.manifestation.cycleNumber}
        manifestation={data.manifestation}
      />

      {/* 3. The Horizon Asymmetric 3-Column Bento Grid (Strictly matching screen.png & code.html) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-stretch">
        {/* Kolom 1 (Kiri - lg:col-span-4): Cakrawala Batin & Penawar Distraksi */}
        <div className="lg:col-span-4 flex flex-col gap-4 justify-between">
          <InnerHorizonQuoteCard
            quote={data.compass.quote}
            attribution={data.compass.attribution}
            timeWib={data.compass.timeWib}
            cognitivePhase={data.compass.cognitivePhase}
            onWriteCompass={() => setIsReflectModalOpen(true)}
          />
          <DistractionAntidoteCard
            title={data.compass.principleTitle}
            quote={data.compass.quote}
            principleTitle={data.compass.principleTitle}
            principleContent={data.compass.principleContent}
            reflectionsCount={data.compass.totalReflectionsCount}
            onReflect={() => setIsReflectModalOpen(true)}
          />
        </div>

        {/* Kolom 2 (Tengah - lg:col-span-4): Alur Belajar & Praktik Nyata (Siklus Aktif 4-Modul) */}
        <div className="lg:col-span-4 flex flex-col gap-4 justify-between">
          <LearningPracticePipelineCard
            onAskSocraticWA={handleAskSocraticWA}
            onUploadProof={() => setIsProofModalOpen(true)}
            onPrint={handlePrintLearningCard}
            onAudioAnswer={handleAudioAnswer}
            onStartRecall={() =>
              handleOpenRecallQuiz({
                id: "rec-pipeline-rag",
                title: "Prisma Schema & Vector RAG",
              })
            }
          />
        </div>

        {/* Kolom 3 (Kanan - lg:col-span-4): Ritme Sirkadian, Brankas Memori, & Eksplorasi Neurosains */}
        <div className="lg:col-span-4 flex flex-col gap-4 justify-between">
          <CircadianRhythmCard
            screenTimeFormatted={data.circadian.screenTimeFormatted}
            onTakeBreak={() =>
              alert(
                "Jeda fokus diaktifkan. Aturan 20-20-20: Regangkan tubuh dan tatap objek sejauh 6 meter selama 20 detik."
              )
            }
          />
          <MemoryVaultCard
            vault={data.memoryVault}
            onStartActiveRecall={() => handleOpenRecallQuiz()}
          />
          <NeuroscienceExplorationCard
            onViewArchive={() =>
              alert(
                "Membuka Arsip Eksplorasi Neurosains & Jurnal Pembelajaran."
              )
            }
          />
        </div>
      </div>

      {/* Interactive Modals */}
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
        }}
      />

      <NglakoniProofModal
        isOpen={isProofModalOpen}
        onClose={() => setIsProofModalOpen(false)}
        missionTitle="Deploy Webhook Next.js ke VPS 4GB"
        onVerified={async () => {
          await submitProof(
            "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c",
            "Bukti Nglakoni Proyek VPS"
          );
          refetch();
        }}
      />

      <ReflectCompassModal
        isOpen={isReflectModalOpen}
        onClose={() => setIsReflectModalOpen(false)}
        onSubmitReflection={submitReflection}
      />
    </div>
  );
}
