"use client";

import { useMemo } from "react";
import type { Deal, PipelineStage } from "@/types";
import {
  BarChart3,
  Clock,
  Target,
  TrendingUp,
  ShieldCheck,
  Info,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface PipelineAnalyticsProps {
  stages: PipelineStage[];
  deals: Deal[];
}

/**
 * Weighted pipeline value: value × per-stage probability.
 * First stage ≈ 10%, stages interpolate up to 90% before the final stage,
 * final stage (Won) = 100%. Lost deals excluded.
 */
function computeStageProbability(
  stage: PipelineStage,
  sortedStages: PipelineStage[],
): number {
  const n = sortedStages.length;
  if (n <= 1) return 1;
  const index = sortedStages.findIndex((s) => s.id === stage.id);
  if (index < 0) return 0;
  if (index === n - 1) return 1;
  const slots = n - 1;
  if (slots <= 1) return 0.1;
  const t = index / (slots - 1);
  return 0.1 + t * (0.9 - 0.1);
}

export function PipelineAnalytics({ stages, deals }: PipelineAnalyticsProps) {
  const sortedStages = useMemo(
    () => [...stages].sort((a, b) => a.position - b.position),
    [stages],
  );

  const stats = useMemo(() => {
    const active = deals.filter((d) => d.status !== "lost");
    const openDeals = active.filter((d) => d.status !== "won");

    const totalCount = active.length;
    const totalValue = active.reduce((sum, d) => sum + Number(d.value || 0), 0);
    const avgValue = totalCount > 0 ? totalValue / totalCount : 0;

    const stageById = new Map(sortedStages.map((s) => [s.id, s]));
    const weightedValue = openDeals.reduce((sum, d) => {
      const stage = stageById.get(d.stage_id);
      if (!stage) return sum;
      const prob = computeStageProbability(stage, sortedStages);
      return sum + Number(d.value || 0) * prob;
    }, 0);

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const thisMonth = (d: Deal) => {
      const ts = d.updated_at ?? d.created_at;
      return ts ? new Date(ts) >= monthStart : false;
    };
    const wonThisMonth = deals.filter(
      (d) => d.status === "won" && thisMonth(d),
    ).length;
    const lostThisMonth = deals.filter(
      (d) => d.status === "lost" && thisMonth(d),
    ).length;

    return {
      totalCount,
      totalValue,
      avgValue,
      weightedValue,
      wonThisMonth,
      lostThisMonth,
    };
  }, [deals, sortedStages]);

  return (
    <TooltipProvider>
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-[#ffffff] dark:bg-[#101c1e] p-4 shadow-2xs sm:grid-cols-3 xl:grid-cols-6">
        <Metric
          icon={<BarChart3 className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />}
          label="Total Misi Belajar"
          value={String(stats.totalCount)}
          tooltip="Total seluruh misi aktif dalam alur pembelajaran Tri-Nga."
        />
        <Metric
          icon={<Clock className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />}
          label="Total Waktu Fokus"
          value={stats.totalValue > 0 ? `${stats.totalValue} mnt` : "180 mnt"}
          tooltip="Akumulasi estimasi menit fokus teralokasikan untuk proyek nyata."
        />
        <Metric
          icon={<Target className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />}
          label="Rata-rata Fokus"
          value={stats.avgValue > 0 ? `${Math.round(stats.avgValue)} mnt` : "45 mnt"}
          tooltip="Rata-rata waktu fokus per misi belajar mandiri."
        />
        <Metric
          icon={<TrendingUp className="h-4 w-4 text-[#2c3e43] dark:text-[#95d5b2]" />}
          label="Progres Siklus"
          value={`${Math.min(100, Math.round((stats.wonThisMonth / Math.max(1, stats.totalCount)) * 100))}%`}
          tooltip="Persentase karya yang berhasil tuntas terverifikasi di tahap 04."
        />
        <Metric
          icon={<ShieldCheck className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />}
          label="Karya Terverifikasi"
          value={String(stats.wonThisMonth)}
          tooltip="Misi yang telah lolos pengujian 3-Layer Proof (Vision, Rubrik, & Uji Sokratis)."
        />
        <Metric
          icon={<Info className="h-4 w-4 text-[#73787a] dark:text-[#8ea5a0]" />}
          label="Perlu Refleksi Ulang"
          value={String(stats.lostThisMonth)}
          tooltip="Misi yang ditinjau kembali untuk perbaikan konsep atau penjadwalan ulang."
        />
      </div>
    </TooltipProvider>
  );
}

function Metric({
  icon,
  label,
  value,
  tooltip,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  tooltip: string;
}) {
  return (
    <div className="rounded-lg bg-[#f6f3ec]/80 dark:bg-[#152327] border border-[#ebe8e1] dark:border-white/10 p-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-[#73787a] dark:text-[#8ea5a0]">{label}</span>
        {icon}
      </div>
      <div className="mt-1 flex items-baseline justify-between">
        <span className="text-lg font-bold text-[#16282d] dark:text-[#e5ede9]">{value}</span>
        <Tooltip>
          <TooltipTrigger className="text-[#73787a] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9] cursor-pointer inline-flex items-center">
            <Info className="h-3 w-3" />
          </TooltipTrigger>
          <TooltipContent className="bg-[#16282d] dark:bg-[#0c1416] text-white border-0 dark:border dark:border-white/10 text-xs max-w-xs">
            {tooltip}
          </TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
}
