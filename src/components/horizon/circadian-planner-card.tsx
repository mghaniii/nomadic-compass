"use client";

import { memo, useMemo, useState } from "react";
import { Calendar } from "lucide-react";
import type { ActiveCircadianPlan } from "@/lib/horizon/types";

interface CircadianPlannerCardProps {
  activeCircadianPlan?: ActiveCircadianPlan | null;
  onPrimaryAction?: () => void;
  onPrefetch?: () => void;
}

export const CircadianPlannerCard = memo(function CircadianPlannerCard({
  activeCircadianPlan = null,
  onPrimaryAction,
  onPrefetch,
}: CircadianPlannerCardProps) {
  const slotOptions = useMemo(
    () => (activeCircadianPlan?.recommendedSlots ?? []).slice(0, 3),
    [activeCircadianPlan]
  );
  const [selectedIndex, setSelectedIndex] = useState(0);
  const safeIndex = Math.min(selectedIndex, Math.max(0, slotOptions.length - 1));
  const selectedSlot = slotOptions[safeIndex];

  return (
    <article className="flex flex-1 flex-col gap-3.5 rounded-2xl border border-[#e5e2db] bg-white p-6 text-[#16282d] transition-colors dark:border-white/10 dark:bg-[#101c1e] dark:text-[#e5ede9]">
      <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#2d6a4f] dark:text-[#95d5b2]">
        Perencana Sirkadian
      </span>

      <h2 className="text-[18px] leading-[1.3] font-bold tracking-[-0.01em] text-[#16282d] dark:text-[#f2f7f5]">
        Cermin Kesadaran Diri &amp; Penjaga Sirkadian
      </h2>

      <p className="text-xs leading-relaxed text-[#64748b] dark:text-[#8ea5a0]">
        Petakan rutinitasmu agar AI Hermes bisa menyarankan waktu belajar tanpa
        mengganggu jam istirahat.
      </p>

      <div className="flex flex-col gap-2 pt-1">
        <span className="flex items-center justify-between text-xs font-semibold text-[#16282d] dark:text-[#d8e3e0]">
          <span>Jendela fokus hari ini</span>
          {activeCircadianPlan && (
            <span className="text-[10px] font-medium text-[#2d6a4f] dark:text-[#95d5b2]">
              dari rencana tersimpanmu
            </span>
          )}
        </span>
        {activeCircadianPlan && slotOptions.length > 0 ? (
          <div
            role="group"
            aria-label="Pilih jendela fokus"
            className="flex flex-wrap gap-1.5"
          >
            {slotOptions.map((slot, index) => {
              const isActive = index === safeIndex;
              return (
                <button
                  key={`${slot.start}-${slot.end}`}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setSelectedIndex(index)}
                  className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold tabular-nums transition-colors border ${
                    isActive
                      ? "border-[#2d6a4f]/25 bg-[#dcebe0] text-[#1d543c] dark:border-[#52b788]/40 dark:bg-[#1d3f35] dark:text-[#95d5b2]"
                      : "border-[#e5e2db] bg-[#f6f3ec] text-[#424849] hover:bg-[#ebe8e1] dark:border-white/10 dark:bg-[#152327] dark:text-[#cbd5d1] dark:hover:bg-[#1d3236]"
                  }`}
                >
                  {slot.start}–{slot.end}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-[#dbe3de] bg-[#f6f3ec]/60 px-3 py-2.5 text-[11px] leading-snug text-[#64748b] dark:border-white/15 dark:bg-[#152327] dark:text-[#8ea5a0]">
            <span className="font-semibold text-[#16282d] dark:text-[#e5ede9]">
              Belum ada jendela fokus.
            </span>{" "}
            Atur rutinitas harianmu dahulu — Hermes akan menemukan jendela
            belajar yang paling sesuai dengan ritmemu.
          </p>
        )}
        {selectedSlot && (
          <div className="rounded-lg bg-[#f6f3ec] px-3 py-2 text-[11px] leading-snug text-[#64748b] dark:bg-[#152327] dark:text-[#8ea5a0]">
            <span className="font-semibold text-[#16282d] dark:text-[#e5ede9]">
              {selectedSlot.label}
            </span>
            {selectedSlot.note && <span> — {selectedSlot.note}</span>}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onPrimaryAction}
        onMouseEnter={onPrefetch}
        onFocus={onPrefetch}
        className="mt-auto inline-flex w-fit cursor-pointer items-center gap-2 rounded-xl border border-[#d6d3cb] bg-white px-4 py-2 text-xs font-semibold text-[#16282d] transition-colors hover:bg-[#f6f3ec] dark:border-white/15 dark:bg-[#142326] dark:text-[#e5ede9] dark:hover:bg-[#1c2f34]"
      >
        <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{activeCircadianPlan ? "Perbarui jadwal belajar" : "Atur jadwal belajar"}</span>
      </button>
    </article>
  );
});
