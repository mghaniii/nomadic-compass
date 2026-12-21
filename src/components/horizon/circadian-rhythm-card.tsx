"use client";

import { memo, useMemo } from "react";
import { Clock } from "lucide-react";
import type { CircadianFocusLevel } from "@/hooks/use-circadian-timer";
import { SCREEN_TIME_LIMIT_MINUTES, formatSecondsToScreenTime } from "@/hooks/use-circadian-timer";
import type { ActiveCircadianPlan } from "@/lib/horizon/types";

interface CircadianProps {
  screenTimeFormatted?: string;
  focusLevel?: CircadianFocusLevel;
  focusBadgeLabel?: string;
  lastBreakFormatted?: string | null;
  sessionSeconds?: number;
  activeCircadianPlan?: ActiveCircadianPlan | null;
  onTakeBreak?: () => void;
}

export const CircadianRhythmCard = memo(function CircadianRhythmCard({
  screenTimeFormatted = "0j 00m",
  focusLevel = "normal",
  focusBadgeLabel = "Fokus sehat",
  lastBreakFormatted = null,
  sessionSeconds = 0,
  activeCircadianPlan = null,
  onTakeBreak,
}: CircadianProps) {
  const badgeStyle =
    focusLevel === "limit"
      ? "bg-[#ffdbd0] text-[#793019] dark:bg-[#422218]/60 dark:text-[#fca5a5]"
      : focusLevel === "warning"
      ? "bg-[#fef3c7] text-[#92400e] dark:bg-[#3d2c12] dark:text-[#fbbf24]"
      : "bg-[#dcebe0] text-[#1d543c] dark:bg-[#1d3f35] dark:text-[#95d5b2]";

  const FOCUS_BLOCK_MINUTES = 50;
  const remainingMinutes = Math.max(0, FOCUS_BLOCK_MINUTES - Math.ceil(sessionSeconds / 60));
  const breakCountdownLabel = remainingMinutes === 0 ? "Waktunya jeda" : `${remainingMinutes} menit lagi`;
  const screenTimeLimitLabel = formatSecondsToScreenTime(SCREEN_TIME_LIMIT_MINUTES * 60);

  // Waktu sekarang (WIB) — dihitung sekali per mount. Null di server agar
  // tidak menebak zona waktu; slot dari Analisa Kesibukan hanya tampil
  // pasca-mount (data datang dari fetch), jadi tidak ada hydration mismatch.
  const currentWibTime = useMemo(() => {
    if (typeof window === "undefined") return null;
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date());
  }, []);

  const nextSession = useMemo(() => {
    const plan = activeCircadianPlan;
    if (!plan || plan.recommendedSlots.length === 0) return null;
    const upcoming = plan.recommendedSlots.find(
      (slot) => currentWibTime === null || slot.start >= currentWibTime
    );
    return upcoming ?? plan.recommendedSlots[0];
  }, [activeCircadianPlan, currentWibTime]);

  return (
    <div
      className={`flex flex-col justify-between gap-4 rounded-2xl border bg-white p-6 text-[#16282d] transition-colors dark:bg-[#101c1e] dark:text-[#e5ede9] ${
        focusLevel === "warning" || focusLevel === "limit"
          ? "border-[#fde68a] dark:border-amber-600/40"
          : "border-[#e5e2db] dark:border-white/10"
      }`}
    >
      <div className="flex flex-col gap-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#73787a] dark:text-[#8ea5a0]">
          Ritme Sirkadian
        </span>

        {/* Metric Row */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-[#64748b] dark:text-[#8ea5a0]">
              Paparan layar hari ini
            </span>
            <span className="text-[26px] font-bold leading-tight tracking-[-0.02em] tabular-nums text-[#16282d] dark:text-[#f2f7f5]">
              {screenTimeFormatted}
            </span>
          </div>
          <div className="flex flex-col items-end gap-1 pt-0.5">
            <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badgeStyle}`}>
              {focusBadgeLabel}
            </span>
            <span className="text-[11px] text-[#73787a] dark:text-[#8ea5a0]">
              Batas: {screenTimeLimitLabel}
            </span>
          </div>
        </div>

        {/* Micro-Learning Session from Analisa Kesibukan AI */}
        {activeCircadianPlan && nextSession && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#e5e2db] bg-[#f6f3ec] px-3.5 py-2.5 dark:border-white/10 dark:bg-[#152327]">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#73787a] dark:text-[#8ea5a0]">
                Sesi Belajar Mikro · Analisa Kesibukan
              </span>
              <span className="text-[14px] font-bold tabular-nums text-[#16282d] dark:text-[#e5ede9]">
                {nextSession.start} – {nextSession.end} WIB
              </span>
              {nextSession.note && (
                <span className="line-clamp-2 text-[11px] leading-snug text-[#73787a] dark:text-[#8ea5a0]">
                  {nextSession.note}
                </span>
              )}
            </div>
            <span className="shrink-0 rounded-full bg-[#2d6a4f]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#2d6a4f] dark:bg-[#2d6a4f]/30 dark:text-[#95d5b2]">
              {activeCircadianPlan.microDurationMinutes} Menit
            </span>
          </div>
        )}

        {/* Soft Amber Break Notice */}
        <div
          className={`flex flex-col gap-1 rounded-xl px-3.5 py-3 transition-colors ${
            focusLevel === "warning" || focusLevel === "limit"
              ? "bg-[#fef3c7] dark:bg-[#3d2c12]"
              : "bg-[#f9efd8] dark:bg-[#2a2417]"
          }`}
        >
          <span className="text-xs font-bold text-[#78350f] dark:text-[#fbbf24]">
            {focusLevel === "limit"
              ? "Batas harian tercapai"
              : `Jeda Kognitif · ${breakCountdownLabel}`}
          </span>
          <p className="text-[11.5px] leading-snug text-[#78350f]/85 dark:text-[#fde68a]/80">
            {focusLevel === "limit"
              ? "Otot siliaris mata butuh istirahat penuh."
              : "Tahan fokus hingga blok ini selesai, lalu rehat 10 menit sepenuhnya."}
          </p>
        </div>

        <p className="text-[11px] leading-snug text-[#73787a] dark:text-[#8ea5a0]">
          Saat jeda: terapkan aturan 20-20-20 — tatap objek sejauh 6 meter selama 20 detik.
        </p>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="truncate text-xs text-[#64748b] dark:text-[#8ea5a0]">
          {lastBreakFormatted
            ? `Jeda terakhir: ${lastBreakFormatted}`
            : "Pomodoro Kognitif (50/10)"}
        </span>
        <button
          type="button"
          onClick={onTakeBreak}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#16282d] transition-colors hover:text-[#2d6a4f] dark:text-[#d8e3e0] dark:hover:text-[#95d5b2]"
        >
          <Clock className="h-3.5 w-3.5" />
          <span>Ambil jeda sekarang</span>
        </button>
      </div>
    </div>
  );
});
