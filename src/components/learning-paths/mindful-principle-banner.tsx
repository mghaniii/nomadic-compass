'use client';

import { Sparkles } from 'lucide-react';

interface MindfulPrincipleBannerProps {
  quoteText?: string;
  consistencyLabel?: string;
}

export function MindfulPrincipleBanner({
  quoteText = '“Ilmu iku kelakone kanthi laku — Pemahaman mendalam tidak lahir dari menimbun bacaan, melainkan dari mengeksekusi aksi nyata terkecil.”',
  consistencyLabel = 'Konsistensi: 14 Hari Beruntun',
}: MindfulPrincipleBannerProps) {
  return (
    <aside className="rounded-xl bg-[#f6f3ec] dark:bg-[#101c1e] p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4 border border-[#e5e2db] dark:border-white/10 text-[#424849] dark:text-[#8ea5a0]">
      <div className="flex items-center gap-4">
        <div className="w-10 h-10 rounded-xl bg-[#ffffff] dark:bg-[#152327] flex items-center justify-center text-[#496457] dark:text-[#95d5b2] shrink-0 shadow-2xs border border-[#ebe8e1] dark:border-white/10">
          <Sparkles className="h-5 w-5" />
        </div>
        <div className="flex flex-col">
          <span className="text-[11px] uppercase tracking-wider text-[#73787a] dark:text-[#8ea5a0] font-semibold">
            Prinsip Belajar Hari Ini
          </span>
          <p className="text-[13px] text-[#16282d] dark:text-[#e5ede9] italic leading-relaxed">
            {quoteText}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <span className="text-xs text-[#73787a] dark:text-[#8ea5a0] font-medium bg-[#ebe8e1] dark:bg-[#152327] px-3 py-1 rounded-full border border-[#e5e2db] dark:border-white/10">
          {consistencyLabel}
        </span>
      </div>
    </aside>
  );
}
