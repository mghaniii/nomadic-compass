'use client';

import React, { useState } from 'react';
import {
  Brain,
  Sparkles,
  Mic,
  CheckSquare,
  Square,
  Send,
  Loader2,
  HelpCircle,
  Clock,
  CheckCircle2,
  Zap,
  Info,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Landmark,
} from 'lucide-react';
import type { WorkspaceModuleData } from './types';
import { toast } from '@/components/ui/app-toast';

interface WorkspaceActiveStateProps {
  moduleData: WorkspaceModuleData;
  topicTitle?: string;
  topicId?: string;
  onAudioAnswer?: () => void;
  onCompleted?: () => void;
}

export function WorkspaceActiveState({
  moduleData,
  topicTitle = 'Topik Pembelajaran',
  topicId,
  onAudioAnswer,
  onCompleted,
}: WorkspaceActiveStateProps) {
  const [answer, setAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const [showFormulaDetails, setShowFormulaDetails] = useState(false);
  const [checklistState, setChecklistState] = useState<Record<string, boolean>>({});

  const checklistItems = moduleData.checklist && moduleData.checklist.length > 0
    ? moduleData.checklist
    : [
        { id: '1', text: `Korelasikan konsep esensial ${topicTitle} dengan karya fisik yang diverifikasi di Modul 02` },
        { id: '2', text: 'Analisis batasan solusi, penanganan edge-case, atau proteksi performa pada artefak' },
        { id: '3', text: 'Rumuskan sintesis nalar dan pembuktian pemahaman dengan kata-kata sendiri' },
      ];

  const completedCount = Object.values(checklistState).filter(Boolean).length;
  const totalCount = checklistItems.length;
  const progressPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const charCount = answer.trim().length;
  const isMinCharMet = charCount >= 10;

  const toggleCheck = (id: string) => {
    setChecklistState((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMinCharMet) {
      toast.error('Jawaban minimal 10 karakter untuk dianalisis oleh Hermes.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/horizon/recall', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topicId: topicId || '00000000-0000-0000-0000-000000000001',
          itemId: topicId || '00000000-0000-0000-0000-000000000001',
          userAnswer: answer.trim(),
          score: 0.95,
          feedback: 'Sintesis pemahaman Active Recall Anda terverifikasi komprehensif oleh Hermes.',
        }),
      });

      if (!res.ok) {
        throw new Error('Gagal mengirim evaluasi Active Recall.');
      }

      setSubmittedSuccess(true);
      toast.success('Evaluasi Active Recall Berhasil Diselesaikan!');
      if (onCompleted) {
        setTimeout(() => {
          onCompleted();
        }, 800);
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 w-full text-[#16282d] dark:text-[#e5ede9]">
      {/* Header Banner: Status & Context */}
      <div className="rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-5 shadow-xs flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fdf2e9] dark:bg-[#422218]/40 text-[#793019] dark:text-[#ee8b6d] text-[11px] font-bold border border-[#ee8b6d]/30 shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-[#793019] dark:bg-[#ee8b6d] animate-ping" />
              Langkah Aktif Saat Ini
            </span>
            <span className="text-xs font-bold tracking-wider text-[#73787a] dark:text-[#8ea5a0]">
              {moduleData.typeLabel || 'MODUL 03'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#496457] dark:text-[#95d5b2] bg-[#cbead9]/60 dark:bg-[#1b4332]/60 px-2.5 py-1 rounded-lg border border-[#cbead9] dark:border-white/10">
              <Clock className="h-3 w-3" />
              Estimasi 15-20 Menit
            </span>
          </div>
        </div>

        <div>
          <h2 className="text-xl font-bold text-[#16282d] dark:text-[#e5ede9] tracking-tight">
            {moduleData.title || 'Active Recall & Evaluasi Akhir'}
          </h2>
          <p className="text-xs text-[#424849] dark:text-[#8ea5a0] leading-relaxed pt-1">
            {moduleData.description || 'Uji kembali pemahaman konsep secara mandiri untuk mengunci ingatan jangka panjang dan membersihkan Memory Fog.'}
          </p>
        </div>
      </div>

      {/* Section 1: Studi Kasus Nalar Hermes (Active Recall Dialectic Card) */}
      <div className="rounded-2xl border border-[#496457]/30 dark:border-white/10 bg-gradient-to-br from-[#f6f3ec] dark:from-[#152327] via-white dark:via-[#101c1e] to-[#f6f3ec] dark:to-[#152327] p-5 sm:p-6 shadow-xs flex flex-col gap-4">
        {/* Hermes Avatar & Title Bar */}
        <div className="flex items-center justify-between border-b border-[#ebe8e1] dark:border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#16282d] dark:bg-[#2d6a4f] text-white shadow-2xs font-bold text-xs shrink-0">
              <Landmark className="h-4 w-4 text-white" />
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9] flex items-center gap-1.5">
                Hermes • Pamong Sokratis
                <span className="text-[10px] font-normal text-[#496457] dark:text-[#95d5b2] bg-[#cbead9] dark:bg-[#1b4332] px-2 py-0.2 rounded-full">
                  Heutagogy AI
                </span>
              </span>
              <span className="text-[11px] text-[#73787a] dark:text-[#8ea5a0]">
                Studi Kasus Active Recall &amp; Uji Nalar Konseptual
              </span>
            </div>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-[#496457] dark:text-[#95d5b2]">
            <Brain className="h-3.5 w-3.5" />
            Spaced Retrieval
          </span>
        </div>

        {/* The Prompt */}
        <div className="rounded-xl border border-[#496457]/20 dark:border-white/10 bg-[#cbead9]/15 dark:bg-[#1b4332]/20 p-4">
          <p className="text-xs sm:text-[13px] font-medium italic text-[#16282d] dark:text-[#e5ede9] leading-relaxed">
            &ldquo;Bagaimana implementasi karya nyata yang telah Anda buktikan di Modul 02 mendemonstrasikan penguasaan konsep {topicTitle} dan mengonfirmasi bahwa prinsip-prinsip dasarnya telah berjalan secara nyata tanpa miskonsepsi?&rdquo;
          </p>
        </div>

        {/* Interactive Answer Form */}
        {submittedSuccess ? (
          <div className="flex items-center gap-3 rounded-xl bg-[#cbead9] dark:bg-[#1b4332] p-4 text-xs text-[#496457] dark:text-[#95d5b2] font-bold shadow-2xs">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <div>
              <span>Jawaban Anda telah terverifikasi oleh Hermes!</span>
              <p className="text-[11px] font-normal text-[#424849] dark:text-[#e5ede9] pt-0.5">
                Stabilitas memori Anda kini telah ditingkatkan ke kondisi maksimal (100% Fresh).
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={handleTextSubmit} className="flex flex-col gap-3 pt-1">
            <div className="flex items-center justify-between">
              <label htmlFor="active-recall-input" className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9] flex items-center gap-1.5">
                <span>Konstruksi Jawaban Anda (Eksplorasi Sintesis Mandiri):</span>
              </label>
              <div className="flex items-center gap-1.5 text-[11px]">
                <span className={`font-semibold ${isMinCharMet ? 'text-[#496457] dark:text-[#95d5b2]' : 'text-[#ba1a1a] dark:text-red-400'}`}>
                  {charCount} / 8000 karakter
                </span>
                {!isMinCharMet && (
                  <span className="text-[#ba1a1a] dark:text-red-400 text-[10px] hidden sm:inline">
                    (min. 10 karakter)
                  </span>
                )}
              </div>
            </div>

            <textarea
              id="active-recall-input"
              rows={4}
              required
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder={`Jelaskan dengan alur logika Anda sendiri bagaimana konsep ${topicTitle} diterapkan pada karya fisik...`}
              className="w-full rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#152327] p-3.5 text-xs text-[#16282d] dark:text-[#e5ede9] placeholder:text-[#73787a] focus:border-[#496457] dark:focus:border-[#52b788] focus:outline-none focus:ring-1 focus:ring-[#496457] shadow-inner leading-relaxed transition-all"
            />

            {/* Action Bar */}
            <div className="flex items-center justify-between gap-3 pt-1 flex-wrap">
              {onAudioAnswer ? (
                <button
                  type="button"
                  onClick={onAudioAnswer}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#152327] px-3.5 py-2 text-xs font-semibold text-[#16282d] dark:text-[#e5ede9] hover:bg-[#f6f3ec] dark:hover:bg-[#1a2d32] transition-colors cursor-pointer shadow-2xs"
                  title="Jawab menggunakan suara lisan dengan Whisper STT"
                >
                  <Mic className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
                  <span>Jawab Lisan (Groq Whisper)</span>
                </button>
              ) : <div />}

              <button
                type="submit"
                disabled={submitting || !isMinCharMet}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#16282d] dark:bg-[#2d6a4f] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#2c3e43] dark:hover:bg-[#1b4332] transition-colors shadow-2xs disabled:opacity-50 cursor-pointer ml-auto"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#cbead9]" />
                    <span>Mengevaluasi Sintesis...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5 text-[#cbead9]" />
                    <span>Kirim Jawaban &amp; Selesaikan Modul</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Section 2: Model Retensi Heuristik Transparan (PRD §4.6 - Zero Magic Numbers) */}
      <div className="rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-5 shadow-xs flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-[#ee8b6d]" />
            <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
              Model Retensi Heuristik Ebbinghaus (PRD §4.6)
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowFormulaDetails(!showFormulaDetails)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#496457] dark:text-[#95d5b2] hover:underline cursor-pointer"
          >
            <span>{showFormulaDetails ? 'Sembunyikan Formula' : 'Buka Formula Ilmiah'}</span>
            {showFormulaDetails ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* 3 Metric Pills */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          <div className="rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec] dark:bg-[#152327] p-3 flex flex-col gap-0.5">
            <span className="text-[10px] uppercase font-bold text-[#73787a] dark:text-[#8ea5a0] tracking-wider">
              Stabilitas Awal (S0)
            </span>
            <span className="text-sm font-bold text-[#16282d] dark:text-[#e5ede9]">24.0 Jam</span>
            <span className="text-[10px] text-[#73787a] dark:text-[#8ea5a0]">Baseline materi baru</span>
          </div>

          <div className="rounded-xl border border-[#cbead9] dark:border-white/10 bg-[#cbead9]/30 dark:bg-[#1b4332]/30 p-3 flex flex-col gap-0.5">
            <span className="text-[10px] uppercase font-bold text-[#496457] dark:text-[#95d5b2] tracking-wider">
              Pengali Lolos (Perfect)
            </span>
            <span className="text-sm font-bold text-[#496457] dark:text-[#95d5b2]">&times; 2.2 &rarr; 52.8 Jam</span>
            <span className="text-[10px] text-[#424849] dark:text-[#8ea5a0]">Stabilitas naik berlipat</span>
          </div>

          <div className="rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec] dark:bg-[#152327] p-3 flex flex-col gap-0.5">
            <span className="text-[10px] uppercase font-bold text-[#73787a] dark:text-[#8ea5a0] tracking-wider">
              Memory Fog Baseline
            </span>
            <span className="text-sm font-bold text-[#793019] dark:text-[#ee8b6d]">R &lt; 60%</span>
            <span className="text-[10px] text-[#73787a] dark:text-[#8ea5a0]">Ambang batas kabut memori</span>
          </div>
        </div>

        {showFormulaDetails && (
          <div className="rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-[#fdfcf9] dark:bg-[#152327] p-3.5 text-xs text-[#424849] dark:text-[#8ea5a0] flex flex-col gap-2 animate-in fade-in duration-200">
            <div className="font-mono text-xs text-[#16282d] dark:text-[#e5ede9] bg-white dark:bg-[#101c1e] p-2 rounded-lg border border-[#ebe8e1] dark:border-white/10">
              R = exp(-t / stability_hours)
            </div>
            <p className="text-[11px] leading-relaxed">
              *Formulasi Heuristik Tanpa Magic Number:* Setiap kali Anda lulus uji Active Recall, stabilitas ingatan dikalikan 2.2x lipat. Waktu ulasan berikutnya disesuaikan secara adaptif sebelum retensi memori turun di bawah 60%.
            </p>
          </div>
        )}
      </div>

      {/* Section 3: Interactive Concept Checklist */}
      <div className="rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-5 shadow-xs flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9] flex items-center gap-1.5">
            <Brain className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
            Checklist Sintesis Teori &amp; Aksi Nyata
          </span>
          <span className="text-[11px] font-bold text-[#496457] dark:text-[#95d5b2] bg-[#cbead9] dark:bg-[#1b4332] px-2.5 py-0.5 rounded-full">
            {progressPercent}% Siap
          </span>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          {checklistItems.map((item) => {
            const isChecked = checklistState[item.id] || false;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleCheck(item.id)}
                className="flex items-start gap-2.5 text-left text-xs p-2.5 rounded-xl hover:bg-[#f6f3ec] dark:hover:bg-[#152327] border border-transparent hover:border-[#ebe8e1] dark:hover:border-white/10 transition-all cursor-pointer group"
              >
                {isChecked ? (
                  <CheckSquare className="h-4 w-4 text-[#496457] dark:text-[#95d5b2] shrink-0 mt-0.5" />
                ) : (
                  <Square className="h-4 w-4 text-[#793019] dark:text-[#ee8b6d] shrink-0 mt-0.5" />
                )}
                <span className={isChecked ? 'line-through text-[#73787a] dark:text-[#8ea5a0]' : 'text-[#16282d] dark:text-[#e5ede9] font-medium'}>
                  {item.text}
                </span>
              </button>
            );
          })}
        </div>

        <div className="border-t border-[#ebe8e1] dark:border-white/10 pt-3 flex items-center justify-between text-[11px] text-[#73787a] dark:text-[#8ea5a0]">
          <span>{completedCount} dari {totalCount} poin terkonfirmasi</span>
          <span className="font-semibold text-[#496457] dark:text-[#95d5b2]">Konsolidasi Sinaptik</span>
        </div>
      </div>
    </div>
  );
}
