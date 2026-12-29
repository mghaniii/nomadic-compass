'use client';

import { CheckCircle2, Circle } from 'lucide-react';
import { DEMO_EVIDENCE_ACCEPT, type Step } from '@/lib/nglakoni/domain';

interface NglakoniExecutionFlowProps {
  currentStep: Step;
  missionTitle?: string;
  completedSteps: Step[];
  mode?: 'socratic' | 'evidence';
}
export function NglakoniExecutionFlow({ currentStep, missionTitle, completedSteps, mode = 'socratic' }: NglakoniExecutionFlowProps) {
  const steps = mode === 'evidence'
    ? [
        { id: 1 as const, name: '01 Topik Aktif', detail: 'Topik belajar dipilih' },
        { id: 2 as const, name: '02 Misi Siap', detail: 'Misi karya nyata dimulai' },
        { id: 3 as const, name: '03 Karya Diunggah', detail: 'Berkas atau tautan proyek' },
        { id: 4 as const, name: '04 Terverifikasi', detail: DEMO_EVIDENCE_ACCEPT ? 'Diterima langsung (mode demo)' : 'Lolos rubrik bukti karya' },
      ]
    : [
        { id: 1 as const, name: '01 Paham', detail: 'Evaluasi Modul 01' },
        { id: 2 as const, name: '02 Refleksi', detail: 'Refleksi Topik' },
        { id: 3 as const, name: '03 Aksi Fisik', detail: 'Bukti Tersimpan' },
        { id: 4 as const, name: '04 Karya', detail: 'Verifikasi Server' },
      ];
  const count = steps.filter(step => completedSteps.includes(step.id)).length;
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-5 shadow-xs">
      <div className="flex justify-between gap-3">
        <h2 className="font-semibold text-[#16282d] dark:text-[#e5ede9]">
          {mode === 'evidence' ? 'Alur Bukti Karya Nglakoni' : 'Alur Manifestasi Nglakoni'}
        </h2>
        <span className="text-xs text-[#496457] dark:text-[#95d5b2] font-semibold">
          {count === 4 ? 'Siklus Selesai' : `${count}/4 selesai`}
        </span>
      </div>
      {missionTitle && (
        <p className="rounded-lg bg-[#f6f3ec] dark:bg-[#152327] p-3 text-sm text-[#16282d] dark:text-[#e5ede9]">
          Misi Aktif: <strong className="text-[#16282d] dark:text-[#e5ede9]">{missionTitle}</strong>
        </p>
      )}
      <ol className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {steps.map((step) => {
          const done = completedSteps.includes(step.id);
          return (
            <li
              key={step.id}
              aria-current={!done && currentStep === step.id ? 'step' : undefined}
              className={`rounded-xl border p-3 ${
                done
                  ? 'border-[#cbead9] dark:border-[#2d6a4f]/60 bg-[#cbead9]/30 dark:bg-[#1a382b]/50 text-[#16282d] dark:text-[#e5ede9]'
                  : currentStep === step.id
                  ? 'border-[#496457] dark:border-[#52b788] bg-white dark:bg-[#152327] text-[#16282d] dark:text-[#e5ede9]'
                  : 'border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec] dark:bg-[#152327]/60 text-[#16282d] dark:text-[#e5ede9]'
              }`}
            >
              <div className="mb-2 flex items-center justify-between text-xs font-bold text-[#496457] dark:text-[#95d5b2]">
                {step.name}
                {done ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-4 w-4" />}
              </div>
              <p className="text-xs text-[#424849] dark:text-[#c5d3cf]">{step.detail}</p>
              <p className="mt-1 text-xs text-[#73787a] dark:text-[#8ea5a0]">
                {done ? 'Selesai' : currentStep === step.id ? 'Tahap Aktif' : 'Belum Selesai'}
              </p>
            </li>
          );
        })}
      </ol>
      <div
        role="progressbar"
        aria-label={mode === 'evidence' ? 'Progres Bukti Karya' : 'Progres Tri-Nga'}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={count * 25}
        className="h-1.5 overflow-hidden rounded-full bg-[#e5e2db] dark:bg-white/10"
      >
        <div
          className="h-full bg-[#496457] dark:bg-[#52b788] transition-all"
          style={{ width: `${count * 25}%` }}
        />
      </div>
    </section>
  );
}
