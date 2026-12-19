'use client';

import { Compass } from 'lucide-react';

interface MindfulPrincipleBannerProps {
  quoteText?: string;
  consistencyLabel?: string;
}

export function MindfulPrincipleBanner({
  quoteText = '“Ilmu iku kelakone kanthi laku — Pemahaman mendalam tidak lahir dari menimbun bacaan, melainkan dari mengeksekusi aksi nyata terkecil.”',
  consistencyLabel = 'Konsistensi: 14 Hari Beruntun',
}: MindfulPrincipleBannerProps) {
  return (
    <aside className="rounded-2xl bg-[#f6f3ec] dark:bg-[#0f1c1e] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-[#e5e2db] dark:border-white/10 text-[#424849] dark:text-[#8ea5a0]">
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="w-9 h-9 rounded-full bg-[#cbead9] dark:bg-[#17352c] border border-[#2d6a4f]/20 dark:border-[#52b788]/30 flex items-center justify-center text-[#2d6a4f] dark:text-[#95d5b2] shrink-0">
          <Compass className="h-4.5 w-4.5" />
        </div>
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="text-[10px] uppercase tracking-[0.08em] text-[#73787a] dark:text-[#8ea5a0] font-semibold">
            Prinsip Belajar Hari Ini
          </span>
          <p className="text-[13px] text-[#16282d] dark:text-[#d8e3e0] italic leading-relaxed">
            {quoteText}
          </p>
        </div>
      </div>

      <div className="flex items-center shrink-0 self-start sm:self-center">
        <span className="text-[11px] text-[#424849] dark:text-[#c7d3d1] font-semibold bg-[#ebe8e1] dark:bg-[#1a2c2f] px-3.5 py-1.5 rounded-full border border-[#e5e2db] dark:border-white/10 whitespace-nowrap">
          {consistencyLabel}
        </span>
      </div>
    </aside>
  );
}
