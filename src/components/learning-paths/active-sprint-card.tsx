'use client';

import { useState } from 'react';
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
  Code2,
} from 'lucide-react';
import type { LearningPathSprint } from '@/lib/horizon/types';
import { cn } from '@/lib/utils';

interface ActiveSprintCardProps {
  sprint: LearningPathSprint;
}

export function ActiveSprintCard({ sprint }: ActiveSprintCardProps) {
  const { targetGoal, modules } = sprint;

  // Local state for interactive checklist in Module 02 with persistence
  const [checklistCompleted, setChecklistCompleted] = useState<Record<string, boolean>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('nomadic_sprint_checklist');
        if (saved) return JSON.parse(saved);
      } catch {
        // ignore
      }
    }
    return {
      'chk-1': true,
      'chk-2': true,
      'chk-3': false,
    };
  });

  const [mindfulNoteOpen, setMindfulNoteOpen] = useState(false);

  const toggleChecklist = (id: string) => {
    setChecklistCompleted((prev) => {
      const updated = { ...prev, [id]: !prev[id] };
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('nomadic_sprint_checklist', JSON.stringify(updated));
        } catch {
          // ignore
        }
      }
      return updated;
    });
  };

  const completedCount = Object.values(checklistCompleted).filter(Boolean).length;
  const totalCount = Object.keys(checklistCompleted).length;
  const calculatedPercent = Math.round((completedCount / totalCount) * 100);

  return (
    <section className="flex flex-col gap-4">
      {/* Header with Sprint Meta */}
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-[#496457] animate-pulse" />
          <h2 className="text-[16px] font-semibold text-[#16282d] tracking-tight uppercase">
            {sprint.sprintTitle}
          </h2>
        </div>
        <span className="text-xs text-[#424849] font-medium">
          {sprint.lastUpdatedLabel}
        </span>
      </div>

      {/* Current Target Summary Banner Card */}
      <div className="rounded-xl bg-[#ffffff] p-5 sm:p-6 lg:p-7 shadow-xs border border-[#ebe8e1] flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex flex-col gap-2 max-w-xl">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[#cbead9] text-[#4f6a5d] text-[11px] font-semibold">
              <Rocket className="h-3 w-3 text-[#496457]" />
              {targetGoal.badge}
            </span>
            <span className="text-[11px] font-medium text-[#424849] bg-[#ebe8e1] px-2.5 py-0.5 rounded-full">
              {targetGoal.difficulty}
            </span>
            <span className="text-[11px] text-[#73787a] flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {targetGoal.timeEstimate}
            </span>
          </div>

          <h3 className="text-xl font-semibold text-[#16282d] tracking-tight">
            {targetGoal.title}
          </h3>
          <p className="text-[13px] leading-relaxed text-[#424849]">
            {targetGoal.description}
          </p>
        </div>

        {/* Metrics & Actions Cluster */}
        <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-4 shrink-0">
          {/* Progress Bar & Ratio */}
          <div className="flex flex-col gap-1.5 w-full sm:w-64">
            <div className="flex justify-between items-center text-[11px]">
              <span className="text-[#424849] font-medium">Progres Keseluruhan</span>
              <span className="font-bold text-[#496457]">{targetGoal.progressPercent}%</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-[#ebe8e1] overflow-hidden">
              <div
                className="h-full bg-[#496457] rounded-full transition-all duration-500"
                style={{ width: `${targetGoal.progressPercent}%` }}
              />
            </div>
            <span className="text-[11px] text-[#73787a] text-right">
              {targetGoal.milestoneRatioLabel}
            </span>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2">
            <Link
              href="/inbox"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#f6f3ec] text-[#16282d] hover:bg-[#f0eee6] text-xs font-semibold border border-[#e5e2db] transition-colors"
            >
              <MessageCircle className="h-4 w-4 text-[#496457]" />
              <span>Chat WA Socratic</span>
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              title="Cetak Ringkasan"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#f6f3ec] text-[#424849] hover:text-[#16282d] hover:bg-[#f0eee6] text-xs font-medium border border-[#e5e2db] transition-colors"
            >
              <Printer className="h-4 w-4" />
              <span className="hidden sm:inline">Cetak Kartu</span>
            </button>
          </div>
        </div>
      </div>

      {/* Accordion Modules Breakdown List */}
      <div className="flex flex-col gap-3">
        {/* Module 1: Completed State */}
        <div className="rounded-xl bg-[#ffffff] p-5 sm:p-6 shadow-xs border border-[#ebe8e1] transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 opacity-90 hover:opacity-100">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#cbead9] flex items-center justify-center shrink-0 text-[#496457]">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] text-[#496457] font-semibold tracking-wider">
                  MODUL 01 • KURSUS
                </span>
                <span className="px-2 py-0.5 rounded bg-[#cbead9]/60 text-[#496457] text-[11px] font-medium">
                  Selesai (100%)
                </span>
                <span className="text-[11px] text-[#73787a]">
                  Teori & Analogi (10 Menit)
                </span>
              </div>
              <h4 className="text-base font-semibold text-[#16282d]">
                Konsep Webhook & Arsitektur API Gateway
              </h4>
              <p className="text-[13px] text-[#424849] leading-relaxed max-w-2xl">
                Pemahaman verifikasi token signature HMAC SHA-256 dan siklus retry request HTTP idempotency berhasil diuji melalui simulasi kuis.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end md:self-center shrink-0">
            <button
              type="button"
              onClick={() => setMindfulNoteOpen(!mindfulNoteOpen)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[#496457] hover:bg-[#f6f3ec] text-xs font-semibold transition-colors"
            >
              <BadgeCheck className="h-4 w-4" />
              <span>Lihat Catatan Mindful</span>
            </button>
          </div>
        </div>

        {/* Mindful Note Drawer when open */}
        {mindfulNoteOpen && (
          <div className="rounded-xl bg-[#f6f3ec] p-4 border border-[#cbead9] flex flex-col gap-2 text-[13px] text-[#16282d] animate-in fade-in duration-200">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#496457]">Catatan Verifikasi Modul 01:</span>
              <button
                type="button"
                onClick={() => setMindfulNoteOpen(false)}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Tutup
              </button>
            </div>
            <p className="italic text-[#424849]">
              “Kunci webhook adalah Fast ACK: simpan payload ke outbox/jobs dalam &lt;200ms sebelum memproses AI berat.”
            </p>
          </div>
        )}

        {/* Module 2: Active Focus Card (Expanded & Prominent) */}
        <div className="rounded-xl bg-[#ffffff] p-5 sm:p-7 lg:p-8 shadow-md border border-[#cbead9] transition-all flex flex-col gap-5 relative overflow-hidden ring-2 ring-[#496457]/30">
          {/* Active tone backdrop badge */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#ffdbd0] text-[#793019] text-[11px] font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#793019] mr-1.5 animate-ping" />
                Langkah Aktif Saat Ini
              </span>
              <span className="text-[11px] font-semibold tracking-wider text-[#73787a]">
                MODUL 02 • PROYEK NYATA
              </span>
            </div>
            <span className="text-xs text-[#496457] font-semibold">
              Estimasi Waktu: 45 Menit Fokus Penuh
            </span>
          </div>

          {/* Main Content Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            {/* Text and checklist */}
            <div className="lg:col-span-8 flex flex-col gap-3">
              <h3 className="text-lg sm:text-xl font-semibold text-[#16282d]">
                Deploy Webhook Next.js ke VPS via Docker Compose
              </h3>
              <p className="text-[14px] leading-relaxed text-[#424849]">
                Konfigurasikan reverse proxy Nginx dan container isolated Docker untuk mengekspos endpoint POST secara publik ke Meta Developer Console tanpa crash.
              </p>

              {/* Inline Actionable Checklist */}
              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => toggleChecklist('chk-1')}
                  className="flex items-center gap-2 text-left text-[13px] text-[#16282d] group cursor-pointer"
                >
                  {checklistCompleted['chk-1'] ? (
                    <CheckSquare className="h-4 w-4 text-[#496457] shrink-0" />
                  ) : (
                    <Square className="h-4 w-4 text-[#73787a] shrink-0" />
                  )}
                  <span className={cn(checklistCompleted['chk-1'] && 'line-through text-[#73787a]')}>
                    Buat file Dockerfile multi-stage build untuk Next.js standalone
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleChecklist('chk-2')}
                  className="flex items-center gap-2 text-left text-[13px] text-[#16282d] group cursor-pointer"
                >
                  {checklistCompleted['chk-2'] ? (
                    <CheckSquare className="h-4 w-4 text-[#496457] shrink-0" />
                  ) : (
                    <Square className="h-4 w-4 text-[#73787a] shrink-0" />
                  )}
                  <span className={cn(checklistCompleted['chk-2'] && 'line-through text-[#73787a]')}>
                    Konfigurasi port mapping 3000:3000 & SSL Let&apos;s Encrypt
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleChecklist('chk-3')}
                  className="flex items-center gap-2 text-left text-[13px] font-medium text-[#16282d] group cursor-pointer"
                >
                  {checklistCompleted['chk-3'] ? (
                    <CheckSquare className="h-4 w-4 text-[#496457] shrink-0" />
                  ) : (
                    <Square className="h-4 w-4 text-[#793019] shrink-0" />
                  )}
                  <span>
                    Jalankan{' '}
                    <code className="bg-[#ebe8e1] px-1.5 py-0.5 rounded text-[11px] font-mono text-[#16282d]">
                      docker compose up -d
                    </code>{' '}
                    dan validasi payload masuk
                  </span>
                </button>
              </div>
            </div>

            {/* Circular Visualization Gauge Card */}
            <div className="lg:col-span-4 rounded-xl bg-[#f6f3ec] p-4 flex flex-col items-center justify-center gap-2 text-center border border-[#e5e2db]">
              {/* Inline SVG Progress Radial */}
              <div className="relative w-24 h-24 flex items-center justify-center">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                  <path
                    className="text-[#ebe8e1]"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3.5"
                  />
                  <path
                    className="text-[#496457] transition-all duration-500"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    fill="none"
                    stroke="currentColor"
                    strokeDasharray={`${calculatedPercent}, 100`}
                    strokeLinecap="round"
                    strokeWidth="3.5"
                  />
                </svg>
                <div className="absolute flex flex-col items-center justify-center">
                  <span className="text-xl font-bold text-[#16282d]">{calculatedPercent}%</span>
                  <span className="text-[11px] text-[#73787a]">
                    {calculatedPercent === 100 ? 'siap bukti' : 'fase 2'}
                  </span>
                </div>
              </div>
              <span className="text-[11px] text-[#424849] font-medium">
                Batas Selesai: 18:00 WIB
              </span>
            </div>
          </div>

          {/* Module 2 Action Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-4 border-t border-[#f0eee6]">
            <div className="flex items-center gap-2 text-[#424849] text-xs">
              <Cpu className="h-4 w-4 text-[#496457]" />
              <span>Terhubung ke Sandbox Server #01</span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#ebe8e1] text-[#16282d] hover:bg-[#e5e2db] text-xs font-semibold transition-colors"
              >
                <Mic className="h-4 w-4 text-[#496457]" />
                <span>Jawab Suara (Groq Whisper)</span>
              </button>

              <Link
                href="/pipelines"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#16282d] text-white hover:bg-[#2c3e43] text-xs font-semibold shadow-xs transition-colors"
              >
                <span>Lanjut Workspace</span>
                <ArrowRight className="h-4 w-4 text-[#cbead9]" />
              </Link>
            </div>
          </div>
        </div>

        {/* Module 3: Locked / Pending State */}
        <div className="rounded-xl bg-[#ffffff] p-5 sm:p-6 shadow-xs border border-[#ebe8e1] transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 opacity-70 hover:opacity-85">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#ebe8e1] flex items-center justify-center shrink-0 text-[#73787a]">
              <Lock className="h-5 w-5" />
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] text-[#73787a] font-semibold tracking-wider">
                  MODUL 03 • REVIEW
                </span>
                <span className="px-2 py-0.5 rounded bg-[#f0eee6] text-[#73787a] text-[11px]">
                  Terkunci
                </span>
                <span className="text-[11px] text-[#793019] font-medium">
                  Prasyarat Kuis WA
                </span>
              </div>
              <h4 className="text-base font-semibold text-[#16282d]">
                Active Recall & Memory Fog Test
              </h4>
              <p className="text-[13px] text-[#424849] leading-relaxed max-w-2xl">
                Terbuka otomatis setelah Proyek Module 2 diverifikasi foto aksi fisik dan tes curl respons 200 OK via bot WhatsApp.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 self-end md:self-center shrink-0 text-[11px] text-[#73787a]">
            <Hourglass className="h-4 w-4" />
            <span>Menunggu Modul 02</span>
          </div>
        </div>
      </div>
    </section>
  );
}
