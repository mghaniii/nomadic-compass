'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Brain,
  Calendar,
  MessageSquare,
  ExternalLink,
  Layers,
  Zap,
  Award,
  BookOpen,
  Maximize2,
  X,
  FileCheck,
  Cpu,
  User,
  Bot,
  CheckSquare,
  BadgeCheck,
} from 'lucide-react';
import type { WorkspaceModuleData } from './types';

interface WorkspaceCompletedStateProps {
  moduleData: WorkspaceModuleData;
  topicTitle?: string;
  topicId?: string;
  activeTab?: string;
  onNextModule?: () => void;
}

export function WorkspaceCompletedState({
  moduleData,
  topicTitle = 'Topik Pembelajaran',
  topicId,
  activeTab = 'dialog',
  onNextModule,
}: WorkspaceCompletedStateProps) {
  const { proofData, evaluationData, retentionData, completedAt, xpAwarded, moduleNumber } = moduleData;
  const qaLog = proofData?.socraticQaLog;
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const formattedDate = completedAt
    ? new Date(completedAt).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });

  const isModule01 = moduleNumber === '01';
  const isModule02 = moduleNumber === '02';
  const isModule03 = moduleNumber === '03';

  // ---------------------------------------------------------------------------
  // 1. MODUL 01: SINTESIS KONSEP (Ngerti)
  // ---------------------------------------------------------------------------
  if (isModule01) {
    const socraticQuestion =
      evaluationData?.question ||
      `Jelaskan prinsip dasar dan arsitektur ${topicTitle}, bagaimana alur eksekusinya bekerja, dan apa implikasinya jika konsep tersebut tidak diterapkan dengan benar?`;
    const learnerAnswer =
      evaluationData?.answer ||
      'Sintesis konsep esensial telah dipahami dan diverifikasi secara mendalam melalui penalaran sokratis.';
    const aiFeedback =
      evaluationData?.feedback ||
      'Nalar konsep telah teruji kuat tanpa miskonsepsi kritis. Fondasi pemahaman siap untuk diaplikasikan ke aksi nyata.';
    const rawScore = evaluationData?.score;
    const score = typeof rawScore === 'number' && rawScore > 0
      ? (rawScore <= 1 ? Math.round(rawScore * 100) : Math.round(rawScore))
      : 85;

    return (
      <div className="flex flex-col gap-5 w-full text-[#16282d] dark:text-[#e5ede9] animate-in fade-in duration-200">
        {activeTab === 'dialog' ? (
          <>
            {/* Verdict Summary Card */}
            <div className="rounded-2xl border border-[#cbead9] dark:border-white/10 bg-gradient-to-br from-[#cbead9]/30 via-white dark:via-[#101c1e] to-[#fdfcf9] dark:to-[#152327] p-4 sm:p-5 shadow-xs flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5 flex-1 min-w-0">
                  {/* Score Badge */}
                  <div className="w-12 h-12 rounded-xl bg-[#496457] text-white flex flex-col items-center justify-center shrink-0 shadow-xs">
                    <span className="text-base sm:text-lg font-bold leading-none">{score}</span>
                    <span className="text-[8px] sm:text-[9px] font-mono opacity-80 uppercase tracking-tight">Skor AI</span>
                  </div>
                  <div className="flex flex-col min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs sm:text-sm font-bold text-[#16282d] dark:text-[#e5ede9]">
                        Evaluasi Nalar Sokratis Lulus
                      </span>
                      <span className="text-[10px] font-bold text-[#496457] dark:text-[#95d5b2] bg-[#cbead9] dark:bg-[#1b4332] px-2 py-0.5 rounded-full whitespace-nowrap">
                        Terverifikasi Server
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-[#73787a] dark:text-[#8ea5a0] pt-1">
                      <Calendar className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2] shrink-0" />
                      <span>{formattedDate}</span>
                    </div>
                  </div>
                </div>
              </div>

              <p className="text-[12px] text-[#424849] dark:text-[#8ea5a0] leading-relaxed pt-2 border-t border-[#cbead9]/50 dark:border-white/10">
                Pamong Sokratis Hermes mengonfirmasi pemahaman prinsip esensial tanpa miskonsepsi kritis.
              </p>
            </div>

            {/* Conversational Timeline */}
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                <span className="text-xs font-bold uppercase tracking-wider text-[#73787a] dark:text-[#8ea5a0] flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
                  Dialektika Penalaran Hermes &amp; Pembelajar
                </span>
                {Array.isArray(evaluationData?.dialogueHistory) && evaluationData.dialogueHistory.length > 0 && (
                  <span className="text-[10px] font-mono text-[#496457] dark:text-[#95d5b2] bg-[#cbead9] dark:bg-[#1b4332] px-2.5 py-0.5 rounded-full font-semibold shrink-0 whitespace-nowrap">
                    {evaluationData.dialogueHistory.length} Pertukaran Nalar
                  </span>
                )}
              </div>

              {Array.isArray(evaluationData?.dialogueHistory) && evaluationData.dialogueHistory.length > 0 ? (
                evaluationData.dialogueHistory.map((turn, idx) => {
                  const isHermes = turn.role === 'hermes';
                  const isLastTurn = idx === evaluationData.dialogueHistory!.length - 1;

                  return (
                    <div
                      key={idx}
                      className={`flex items-start gap-3 ${isHermes ? '' : 'pl-6 sm:pl-10'}`}
                    >
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-2xs mt-0.5 ${
                          isHermes
                            ? 'bg-[#16282d] text-[#cbead9]'
                            : 'bg-[#496457] text-white'
                        }`}
                      >
                        {isHermes ? <Bot className="h-4 w-4" /> : <User className="h-4 w-4" />}
                      </div>
                      <div className="flex flex-col gap-1 flex-1">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
                              {isHermes ? 'Hermes (Pamong Sokratis)' : 'Jawaban Nalar Anda'}
                            </span>
                            {idx === 0 && isHermes && (
                              <span className="text-[10px] text-[#73787a] dark:text-[#8ea5a0] bg-[#ebe8e1]/60 dark:bg-[#152327] px-1.5 py-0.5 rounded">
                                Pertanyaan Pembuka
                              </span>
                            )}
                            {!isHermes && isLastTurn && (
                              <span className="text-[10px] text-[#496457] dark:text-[#95d5b2] font-semibold bg-[#cbead9] dark:bg-[#1b4332] px-1.5 py-0.5 rounded">
                                Disahkan Lulus
                              </span>
                            )}
                          </div>
                          {turn.timestamp && (
                            <span className="text-[10px] text-[#73787a] dark:text-[#8ea5a0] font-mono">
                              {new Date(turn.timestamp).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}
                        </div>
                        <div
                          className={`rounded-2xl p-4 text-xs text-[#16282d] dark:text-[#e5ede9] leading-relaxed shadow-xs ${
                            isHermes
                              ? 'rounded-tl-sm bg-[#ffffff] dark:bg-[#142327] border border-[#ebe8e1] dark:border-white/10 italic'
                              : 'rounded-tr-sm bg-[#fdfcf9] dark:bg-[#1b4332]/30 border border-[#cbead9] dark:border-white/10'
                          }`}
                        >
                          {turn.text}
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <>
                  {/* Hermes Bubble (Question) Fallback */}
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-xl bg-[#16282d] text-[#cbead9] flex items-center justify-center shrink-0 shadow-2xs mt-0.5">
                      <Bot className="h-4 w-4" />
                    </div>
                    <div className="flex flex-col gap-1 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">Hermes (Pamong Sokratis)</span>
                        <span className="text-[10px] text-[#73787a] dark:text-[#8ea5a0]">Pertanyaan Uji Esensial</span>
                      </div>
                      <div className="rounded-2xl rounded-tl-sm bg-[#ffffff] dark:bg-[#142327] border border-[#ebe8e1] dark:border-white/10 p-4 text-xs text-[#16282d] dark:text-[#e5ede9] leading-relaxed shadow-xs italic">
                        &ldquo;{socraticQuestion}&rdquo;
                      </div>
                    </div>
                  </div>

                  {/* Learner Bubble (Answer) Fallback */}
                  <div className="flex items-start gap-3 pl-6 sm:pl-10">
                    <div className="w-8 h-8 rounded-xl bg-[#496457] text-white flex items-center justify-center shrink-0 shadow-2xs mt-0.5">
                      <User className="h-4 w-4" />
                    </div>
                    <div className="flex flex-col gap-1 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">Jawaban Sintesis Anda</span>
                        <span className="text-[10px] text-[#496457] dark:text-[#95d5b2] font-semibold bg-[#cbead9] dark:bg-[#1b4332] px-1.5 py-0.5 rounded">Disahkan</span>
                      </div>
                      <div className="rounded-2xl rounded-tl-sm bg-[#fdfcf9] dark:bg-[#1b4332]/30 border border-[#cbead9] dark:border-white/10 p-4 text-xs text-[#16282d] dark:text-[#e5ede9] leading-relaxed shadow-xs">
                        {learnerAnswer}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Evaluator Feedback Box */}
              <div className="ml-11 sm:ml-14 rounded-xl bg-[#f6fafc] dark:bg-[#152327] border border-[#cbead9] dark:border-white/10 p-3.5 text-xs flex flex-col gap-1">
                <div className="flex items-center gap-1.5 text-[#496457] dark:text-[#95d5b2] font-bold text-[11px]">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Catatan &amp; Ulasan Nalar AI:</span>
                </div>
                <p className="text-[11px] text-[#424849] dark:text-[#8ea5a0] leading-relaxed">
                  {aiFeedback}
                </p>
              </div>
            </div>

            {/* Sub-Topik Coverage Card */}
            {Array.isArray(evaluationData?.coveredSubtopics) && evaluationData.coveredSubtopics.length > 0 && (
              <div className="rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-4 flex flex-col gap-2.5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9] flex items-center gap-1.5">
                    <BadgeCheck className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
                    Area Materi yang Diuji Hermes
                  </span>
                  <span className="text-[10px] font-bold text-[#496457] dark:text-[#95d5b2] bg-[#cbead9] dark:bg-[#1b4332] px-2 py-0.5 rounded-full">
                    {evaluationData.coveredSubtopics.length} area tercakup
                  </span>
                </div>
                <div className="flex flex-col gap-1.5">
                  {evaluationData.coveredSubtopics.map((st, i) => (
                    <div key={i} className="flex items-start gap-2 p-2.5 rounded-lg bg-[#f6fafc] dark:bg-[#152327] border border-[#cbead9]/50 dark:border-white/10">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2] shrink-0 mt-0.5" />
                      <span className="text-[11px] text-[#16282d] dark:text-[#e5ede9] leading-snug">{st}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Bottom Action */}
            <div className="pt-2 border-t border-[#ebe8e1] dark:border-white/10 flex items-center justify-between gap-4">
              <span className="text-xs text-[#73787a] dark:text-[#8ea5a0]">
                Tahap 1 (Ngerti) selesai • Lanjut ke Aksi Nyata
              </span>
              <Link
                href={`/pipelines?topicId=${topicId || ''}`}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#16282d] dark:bg-[#2d6a4f] text-white hover:bg-[#2c3e43] dark:hover:bg-[#1b4332] text-xs font-bold transition-all shadow-sm group cursor-pointer"
              >
                <span>Buka Papan Aksi Nyata (Modul 02)</span>
                <ArrowRight className="h-4 w-4 text-[#cbead9] group-hover:translate-x-0.5 transition-transform" />
              </Link>
            </div>
          </>
        ) : (
          /* Checklist Tab */
          <>
            <div className="flex flex-col gap-3 rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-5 shadow-xs">
              <div className="flex items-center justify-between pb-2 border-b border-[#ebe8e1] dark:border-white/10">
                <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9] flex items-center gap-1.5">
                  <CheckSquare className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
                  Checklist Langkah Pemahaman Konsep
                </span>
                <span className="text-[10px] font-bold text-[#496457] dark:text-[#95d5b2] bg-[#cbead9] dark:bg-[#1b4332] px-2 py-0.5 rounded-full">
                  100% Selesai Dikuasai
                </span>
              </div>

              <div className="flex flex-col gap-2.5 pt-1">
                {(moduleData.checklist || [
                  { id: '1', text: `Pelajari konsep kunci dan arsitektur dasar ${topicTitle}` },
                  { id: '2', text: `Catat poin-poin kritis dan pola pemecahan masalah ${topicTitle}` },
                  { id: '3', text: 'Siapkan pemahaman nalar untuk Uji Sokratis bersama Hermes' },
                ]).map((item, idx) => (
                  <div key={item.id || idx} className="flex items-start gap-3 p-3.5 rounded-xl bg-[#fdfcf9] dark:bg-[#152327] border border-[#ebe8e1] dark:border-white/10">
                    <div className="h-5 w-5 rounded-full bg-[#496457] text-white flex items-center justify-center shrink-0 mt-0.5">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-xs text-[#16282d] dark:text-[#e5ede9] font-semibold leading-relaxed">{item.text}</span>
                      <span className="text-[11px] text-[#496457] dark:text-[#95d5b2] font-medium">Tuntas &amp; Teruji</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Mindful Transition Banner */}
            <div className="rounded-2xl bg-[#f6fafc] dark:bg-[#152327] border border-[#cbead9] dark:border-white/10 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <BookOpen className="h-5 w-5 text-[#496457] dark:text-[#95d5b2] shrink-0 mt-0.5" />
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">Prinsip Heutagogy: Dari Ngerti ke Nglakoni</span>
                  <p className="text-[11px] text-[#424849] dark:text-[#8ea5a0] leading-relaxed">
                    Pemahaman konseptual telah selesai. Langkah berikutnya adalah membuktikannya dalam bentuk proyek fisik konkret di Modul 02.
                  </p>
                </div>
              </div>
              <Link
                href={`/pipelines?topicId=${topicId || ''}`}
                className="shrink-0 px-4 py-2 rounded-xl bg-[#496457] dark:bg-[#2d6a4f] text-white text-xs font-bold hover:bg-[#3d5348] dark:hover:bg-[#1b4332] transition-colors"
              >
                Mulai Modul 02
              </Link>
            </div>
          </>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 2. MODUL 02: AKSI NYATA (Nglakoni)
  // ---------------------------------------------------------------------------
  if (isModule02) {
    const ocrText =
      proofData?.ocrDetectedText ||
      `Kode dan artefak terdeteksi untuk topik ${topicTitle}. Struktur dan pemisahan modul valid.`;
    const socraticQuestion =
      qaLog?.question ||
      `Jelaskan bagaimana karya ini membuktikan penguasaan konsep Anda mengenai ${topicTitle}?`;
    const socraticAnswer =
      qaLog?.answer ||
      `Karya ini membuktikan pemahaman konsep dan metodologi ${topicTitle} secara nyata melalui artefak fisik yang terverifikasi.`;
    const rubricScore = proofData?.rubricScore ?? 95;

    return (
      <div className="flex flex-col gap-5 w-full text-[#16282d] dark:text-[#e5ede9] animate-in fade-in duration-200">
        {activeTab === 'proof' && (
          <>
            {/* Full-Width Artifact Image Card */}
            <div className="flex flex-col gap-3 rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9] flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
                  Artefak Fisik / Bukti Karya Nyata
                </span>
                <span className="text-[10px] font-bold text-[#496457] dark:text-[#95d5b2] bg-[#cbead9] dark:bg-[#1b4332] px-2.5 py-0.5 rounded-full">
                  Skor Rubrik: {rubricScore}/100
                </span>
              </div>

              <div
                onClick={() => proofData?.imageUrl && setLightboxOpen(true)}
                className="relative w-full h-64 sm:h-72 rounded-xl overflow-hidden bg-[#16282d]/5 dark:bg-[#152327] border border-[#ebe8e1] dark:border-white/10 flex items-center justify-center cursor-pointer group"
              >
                {proofData?.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={proofData.imageUrl}
                    alt="Bukti Fisik Terverifikasi"
                    className="w-full h-full object-contain group-hover:scale-102 transition-transform duration-300"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 text-center p-6">
                    <FileCheck className="h-10 w-10 text-[#496457] dark:text-[#95d5b2]" />
                    <span className="text-sm font-bold text-[#16282d] dark:text-[#e5ede9]">
                      Artefak Kode &amp; Proyek Fisik Terverifikasi
                    </span>
                    <span className="text-xs text-[#73787a] dark:text-[#8ea5a0] max-w-sm">
                      Karya nyata berhasil diverifikasi melalui bot WhatsApp / pipeline Nglakoni dan tersimpan permanen di Memory Vault.
                    </span>
                  </div>
                )}

                {proofData?.imageUrl && (
                  <div className="absolute top-3 right-3 bg-black/60 hover:bg-black/80 text-white p-2 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity">
                    <Maximize2 className="h-4 w-4" />
                  </div>
                )}

                {/* Verified Watermark Stamp */}
                <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between bg-[#16282d]/90 dark:bg-black/80 backdrop-blur-md px-3 py-1.5 rounded-xl text-[11px] font-bold text-white shadow-sm border border-transparent dark:border-white/10">
                  <span className="flex items-center gap-1.5 text-[#cbead9] dark:text-[#95d5b2]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    VERIFIED 3-LAYER (UPLOAD, OCR, HERMES)
                  </span>
                  <span className="text-white/80 font-mono text-[10px]">{formattedDate}</span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-[#73787a] dark:text-[#8ea5a0]">
                  Foto &amp; byte media terenkripsi di Supabase Private Storage.
                </span>
                <Link
                  href={`/pipelines?topicId=${topicId || ''}&tab=gallery`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#496457] dark:text-[#95d5b2] hover:underline"
                >
                  <span>Buka di Galeri Papan Aksi Nyata</span>
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            </div>

            {/* OCR Extracted Text (Clean Code Terminal Format) */}
            <div className="flex flex-col gap-3 rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9] flex items-center gap-1.5">
                  <Cpu className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
                  Elemen Teknis yang Divalidasi oleh Vision OCR
                </span>
                <span className="text-[10px] font-mono text-[#496457] dark:text-[#95d5b2] bg-[#cbead9] dark:bg-[#1b4332] px-2 py-0.5 rounded-full">
                  Status: Terakreditasi
                </span>
              </div>

              <p className="text-xs text-[#424849] dark:text-[#8ea5a0] leading-relaxed">
                Mesin Vision AI memindai bukti yang Anda unggah dan mengidentifikasi teks teknis berikut:
              </p>

              <div className="rounded-xl bg-[#16282d] dark:bg-[#0c1416] text-[#cbead9] dark:text-[#95d5b2] p-4 text-xs font-mono leading-relaxed max-h-48 overflow-y-auto border border-[#2c3e43] dark:border-white/10">
                {ocrText}
              </div>
            </div>

            {/* Bottom Action */}
            <div className="pt-2 border-t border-[#ebe8e1] dark:border-white/10 flex items-center justify-between gap-4">
              <span className="text-xs text-[#73787a] dark:text-[#8ea5a0]">
                Karya fisik diverifikasi • Siap untuk Retensi Nalar
              </span>
              {onNextModule ? (
                <button
                  type="button"
                  onClick={onNextModule}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#16282d] dark:bg-[#2d6a4f] text-white hover:bg-[#2c3e43] dark:hover:bg-[#1b4332] text-xs font-bold transition-all shadow-sm group cursor-pointer"
                >
                  <span>Lanjut Modul 03 (Retensi)</span>
                  <ArrowRight className="h-4 w-4 text-[#cbead9] group-hover:translate-x-0.5 transition-transform" />
                </button>
              ) : (
                <Link
                  href="/learning-paths"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#16282d] dark:bg-[#2d6a4f] text-white hover:bg-[#2c3e43] dark:hover:bg-[#1b4332] text-xs font-bold transition-all shadow-sm"
                >
                  <span>Peta Langkah Belajar</span>
                  <ArrowRight className="h-4 w-4 text-[#cbead9]" />
                </Link>
              )}
            </div>
          </>
        )}

        {activeTab === 'cross_exam' && (
          <>
            {/* Conversational Timeline for Modul 02 Cross-Examination */}
            <div className="flex flex-col gap-4">
              <span className="text-xs font-bold uppercase tracking-wider text-[#73787a] dark:text-[#8ea5a0] flex items-center gap-1.5 pt-1">
                <MessageSquare className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
                Uji Silang Hermes atas Karya Nyata (Cross-Examination)
              </span>

              {/* Hermes Bubble */}
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-[#16282d] text-[#cbead9] flex items-center justify-center shrink-0 shadow-2xs mt-0.5">
                  <Bot className="h-4 w-4" />
                </div>
                <div className="flex flex-col gap-1 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">Hermes (Pamong Uji Silang)</span>
                    <span className="text-[10px] text-[#73787a] dark:text-[#8ea5a0]">Konfirmasi Karya Fisik</span>
                  </div>
                  <div className="rounded-2xl rounded-tl-sm bg-[#ffffff] dark:bg-[#142327] border border-[#ebe8e1] dark:border-white/10 p-4 text-xs text-[#16282d] dark:text-[#e5ede9] leading-relaxed shadow-xs italic">
                    &ldquo;{socraticQuestion}&rdquo;
                  </div>
                </div>
              </div>

              {/* Learner Bubble */}
              <div className="flex items-start gap-3 pl-6 sm:pl-10">
                <div className="w-8 h-8 rounded-xl bg-[#496457] text-white flex items-center justify-center shrink-0 shadow-2xs mt-0.5">
                  <User className="h-4 w-4" />
                </div>
                <div className="flex flex-col gap-1 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">Jawaban Pembelaan Anda</span>
                    <span className="text-[10px] text-[#496457] dark:text-[#95d5b2] font-semibold bg-[#cbead9] dark:bg-[#1b4332] px-1.5 py-0.5 rounded">Tervalidasi</span>
                  </div>
                  <div className="rounded-2xl rounded-tl-sm bg-[#fdfcf9] dark:bg-[#1b4332]/30 border border-[#cbead9] dark:border-white/10 p-4 text-xs text-[#16282d] dark:text-[#e5ede9] leading-relaxed shadow-xs">
                    {socraticAnswer}
                  </div>
                </div>
              </div>

              {/* Accreditation Box */}
              <div className="ml-11 sm:ml-14 rounded-xl bg-[#cbead9]/25 dark:bg-[#1b4332]/25 border border-[#cbead9] dark:border-white/10 p-3.5 text-xs flex items-center gap-3">
                <ShieldCheck className="h-5 w-5 text-[#496457] dark:text-[#95d5b2] shrink-0" />
                <p className="text-[11px] text-[#16282d] dark:text-[#e5ede9] leading-relaxed">
                  Karya fisik nyata dan pembelaan penalaran telah disahkan 100%. Poin XP Nglakoni (+150 XP) telah dicairkan ke profil belajar Anda.
                </p>
              </div>
            </div>
          </>
        )}

        {activeTab === 'checklist' && (
          <>
            <div className="flex flex-col gap-3 rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-5 shadow-xs">
              <div className="flex items-center justify-between pb-2 border-b border-[#ebe8e1] dark:border-white/10">
                <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9] flex items-center gap-1.5">
                  <CheckSquare className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
                  Checklist Langkah Aksi Nyata (Nglakoni)
                </span>
                <span className="text-[10px] font-bold text-[#496457] dark:text-[#95d5b2] bg-[#cbead9] dark:bg-[#1b4332] px-2 py-0.5 rounded-full">
                  100% Terlaksana
                </span>
              </div>

              <div className="flex flex-col gap-2.5 pt-1">
                {(moduleData.checklist || [
                  { id: '1', text: 'Rancang arsitektur atau outline solusi proyek' },
                  { id: '2', text: 'Implementasikan dan uji solusi secara lokal' },
                  { id: '3', text: 'Dokumentasikan hasil dan ambil bukti tangkapan layar' },
                ]).map((item, idx) => (
                  <div key={item.id || idx} className="flex items-start gap-3 p-3.5 rounded-xl bg-[#fdfcf9] dark:bg-[#152327] border border-[#ebe8e1] dark:border-white/10">
                    <div className="h-5 w-5 rounded-full bg-[#496457] text-white flex items-center justify-center shrink-0 mt-0.5">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-xs text-[#16282d] dark:text-[#e5ede9] font-semibold leading-relaxed">{item.text}</span>
                      <span className="text-[11px] text-[#496457] dark:text-[#95d5b2] font-medium">Karya Fisik Terverifikasi</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Lightbox Modal */}
        {lightboxOpen && proofData?.imageUrl && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-in fade-in"
            onClick={() => setLightboxOpen(false)}
          >
            <div className="relative max-w-4xl max-h-[90vh] bg-white dark:bg-[#101c1e] rounded-2xl overflow-hidden p-2">
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="absolute top-4 right-4 bg-black/60 hover:bg-black/80 text-white rounded-full p-2 transition-colors z-10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={proofData.imageUrl}
                alt="Bukti Fisik Detail"
                className="max-h-[85vh] w-auto object-contain rounded-xl"
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 3. MODUL 03: RETENSI NALAR (Ngrasa / Active Recall & Ebbinghaus)
  // ---------------------------------------------------------------------------
  return (
    <div className="flex flex-col gap-6 w-full text-[#16282d] dark:text-[#e5ede9] animate-in fade-in duration-200">
      {/* Retensi Health Card */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#cbead9] dark:border-white/10 bg-[#f6fafc] dark:bg-[#101c1e] p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9] flex items-center gap-1.5">
            <Brain className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
            Kebugaran Ingatan (PRD §4.6)
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#cbead9] dark:bg-[#1b4332] px-2 py-0.5 text-[10px] font-bold text-[#496457] dark:text-[#95d5b2]">
            <Zap className="h-3 w-3" />
            100% Segar
          </span>
        </div>

        <div className="flex items-center gap-4 bg-white dark:bg-[#152327] border border-[#ebe8e1] dark:border-white/10 rounded-xl p-3.5">
          <div className="relative w-16 h-16 flex items-center justify-center shrink-0">
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
              <path
                className="text-[#ebe8e1] dark:text-white/10"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                fill="none"
                stroke="currentColor"
                strokeWidth="3.5"
              />
              <path
                className="text-[#496457] dark:text-[#52b788]"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                fill="none"
                stroke="currentColor"
                strokeDasharray="100, 100"
                strokeLinecap="round"
                strokeWidth="3.5"
              />
            </svg>
            <span className="absolute text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">100%</span>
          </div>

          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
              Memory Fog Bersih Total
            </span>
            <p className="text-[11px] text-[#73787a] dark:text-[#8ea5a0] leading-tight">
              Stabilitas memori dikalikan 2.2x (menjadi 52.8 jam). Ingatan berada di puncak retensi aktif.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#424849] dark:text-[#8ea5a0] bg-white dark:bg-[#152327] border border-[#ebe8e1] dark:border-white/10 rounded-xl p-2.5">
          <Calendar className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2] shrink-0" />
          <span>
            Jadwal Spaced Review WhatsApp: <strong>{retentionData?.nextReviewDue || '3 Hari Lagi'}</strong>
          </span>
        </div>
      </div>
    </div>
  );
}
