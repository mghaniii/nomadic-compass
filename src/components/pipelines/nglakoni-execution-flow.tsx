'use client';

import { CheckCircle2, Circle } from 'lucide-react';
import type { Step } from '@/lib/nglakoni/domain';

interface NglakoniExecutionFlowProps {
  currentStep: Step;
  missionTitle?: string;
  completedSteps: Step[];
}
export function NglakoniExecutionFlow({ currentStep, missionTitle, completedSteps }: NglakoniExecutionFlowProps) {
  const steps = [
    { id: 1 as const, name: '01 Paham', detail: 'Evaluasi Modul 01' },
    { id: 2 as const, name: '02 Refleksi', detail: 'Refleksi Topik' },
    { id: 3 as const, name: '03 Aksi Fisik', detail: 'Bukti Tersimpan' },
    { id: 4 as const, name: '04 Karya', detail: 'Verifikasi Server' },
  ];
  const count = steps.filter(step => completedSteps.includes(step.id)).length;
  return <section className="flex flex-col gap-4 rounded-2xl border border-[#ebe8e1] bg-white p-5 shadow-xs">
    <div className="flex justify-between gap-3">
      <h2 className="font-semibold text-[#16282d]">Alur Manifestasi Nglakoni</h2>
      <span className="text-xs text-[#496457]">{count === 4 ? 'Siklus Selesai' : `${count}/4 selesai`}</span>
    </div>
    {missionTitle && <p className="rounded-lg bg-[#f6f3ec] p-3 text-sm">Misi Aktif: <strong>{missionTitle}</strong></p>}
    <ol className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {steps.map(step => {
        const done = completedSteps.includes(step.id);
        return <li key={step.id} aria-current={!done && currentStep === step.id ? 'step' : undefined}
          className={`rounded-xl border p-3 ${done ? 'border-[#cbead9] bg-[#cbead9]/30' : currentStep === step.id ? 'border-[#496457] bg-white' : 'border-[#ebe8e1] bg-[#f6f3ec]'}`}>
          <div className="mb-2 flex items-center justify-between text-xs font-bold text-[#496457]">{step.name}{done ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-4 w-4" />}</div>
          <p className="text-xs">{step.detail}</p>
          <p className="mt-1 text-xs text-[#73787a]">{done ? 'Selesai' : currentStep === step.id ? 'Tahap Aktif' : 'Belum Selesai'}</p>
        </li>;
      })}
    </ol>
    <div role="progressbar" aria-label="Progres Tri-Nga" aria-valuemin={0} aria-valuemax={100} aria-valuenow={count * 25} className="h-1.5 overflow-hidden rounded-full bg-[#e5e2db]">
      <div className="h-full bg-[#496457] transition-all" style={{ width: `${count * 25}%` }} />
    </div>
  </section>;
}
