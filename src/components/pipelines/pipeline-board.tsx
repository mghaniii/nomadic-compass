"use client";

import { useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
  useDraggable,
  closestCorners,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import type { Deal, PipelineStage } from "@/types";
import { DealCard } from "./deal-card";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";

interface PipelineBoardProps {
  stages: PipelineStage[];
  deals: Deal[];
  onDealMoved: (dealId: string, newStageId: string) => void;
  onAddDeal: (stageId: string) => void;
  onEditDeal: (deal: Deal) => void;
  onVerifyProof?: (deal: Deal) => void;
}

export function PipelineBoard({
  stages,
  deals,
  onDealMoved,
  onAddDeal,
  onEditDeal,
  onVerifyProof,
}: PipelineBoardProps) {
  const { defaultCurrency } = useAuth();
  const [activeDealId, setActiveDealId] = useState<string | null>(null);

  const sortedStages = useMemo(
    () => [...stages].sort((a, b) => a.position - b.position),
    [stages],
  );

  const dealsByStage = useMemo(() => {
    const map = new Map<string, Deal[]>();
    for (const stage of sortedStages) map.set(stage.id, []);
    for (const deal of deals) {
      const bucket = map.get(deal.stage_id);
      if (bucket) bucket.push(deal);
    }
    return map;
  }, [sortedStages, deals]);

  const sensors = useSensors(
    // 5px activation distance avoids clicks being interpreted as drags.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    // Keyboard drag support: focus a card, Space to pick up, arrows to move,
    // Space to drop, Escape to cancel.
    useSensor(KeyboardSensor),
  );

  const activeDeal = activeDealId
    ? deals.find((d) => d.id === activeDealId) ?? null
    : null;

  function handleDragStart(event: DragStartEvent) {
    setActiveDealId(String(event.active.id));
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveDealId(null);
    const { active, over } = event;
    if (!over) return;
    const dealId = String(active.id);
    const targetStageId = String(over.id);

    const deal = deals.find((d) => d.id === dealId);
    if (!deal || deal.stage_id === targetStageId) return;
    if (!sortedStages.some((s) => s.id === targetStageId)) return;

    const targetStage = sortedStages.find((s) => s.id === targetStageId);
    const isStageKarya =
      targetStage?.name?.toLowerCase().includes("karya") ||
      targetStage?.name?.toLowerCase().includes("terverifikasi") ||
      targetStage?.position === 3;

    // If moved directly to Karya Terverifikasi, verify physical proof first
    if (isStageKarya && onVerifyProof && deal.status !== "won") {
      onVerifyProof(deal);
      return;
    }

    onDealMoved(dealId, targetStageId);
  }

  function handleDragCancel() {
    setActiveDealId(null);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div className="pipeline-scroll flex gap-4 overflow-x-auto pb-6 pt-2 snap-x snap-mandatory lg:snap-none">
        {sortedStages.map((stage) => {
          const stageDeals = dealsByStage.get(stage.id) ?? [];
          const totalValue = stageDeals.reduce((sum, d) => sum + (d.value || 0), 0);
          return (
            <StageColumn
              key={stage.id}
              stage={stage}
              deals={stageDeals}
              totalValue={totalValue}
              currency={defaultCurrency}
              onAddDeal={onAddDeal}
              onEditDeal={onEditDeal}
              onVerifyProof={onVerifyProof}
            />
          );
        })}
      </div>

      <DragOverlay>
        {activeDeal && (
          <div className="w-[280px]">
            <DealCard
              deal={activeDeal}
              stage={sortedStages.find((s) => s.id === activeDeal.stage_id) ?? null}
              onEdit={() => {}}
              onVerifyProof={onVerifyProof}
              isOverlay
            />
          </div>
        )}
      </DragOverlay>

      <style jsx global>{`
        @media (hover: none), (pointer: coarse) {
          .pipeline-scroll::-webkit-scrollbar {
            height: 0;
            display: none;
          }
          .pipeline-scroll {
            scrollbar-width: none;
          }
        }
        @media (hover: hover) and (pointer: fine) {
          .pipeline-scroll {
            scrollbar-width: thin;
            scrollbar-color: #e5e2db transparent;
          }
          .pipeline-scroll::-webkit-scrollbar {
            height: 6px;
          }
          .pipeline-scroll::-webkit-scrollbar-track {
            background: transparent;
          }
          .pipeline-scroll::-webkit-scrollbar-thumb {
            background-color: #e5e2db;
            border-radius: 9999px;
          }
          .pipeline-scroll::-webkit-scrollbar-thumb:hover {
            background-color: #c2c7c9;
          }
        }
      `}</style>
    </DndContext>
  );
}

function StageColumn({
  stage,
  deals,
  totalValue,
  currency,
  onAddDeal,
  onEditDeal,
  onVerifyProof,
}: {
  stage: PipelineStage;
  deals: Deal[];
  totalValue: number;
  currency: string;
  onAddDeal: (stageId: string) => void;
  onEditDeal: (deal: Deal) => void;
  onVerifyProof?: (deal: Deal) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });

  return (
    <div className="flex w-[85vw] min-w-[260px] max-w-[320px] shrink-0 snap-start flex-col rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec]/80 dark:bg-[#152327] p-4 shadow-2xs lg:w-auto lg:max-w-none lg:flex-1 lg:basis-[260px] lg:shrink lg:snap-none">
      {/* 3px colored top border */}
      <div
        className="-mx-4 -mt-4 h-[3px] rounded-t-xl"
        style={{ backgroundColor: stage.color }}
      />
      <div className="flex items-center justify-between pt-3">
        <h3 className="truncate text-sm font-semibold text-[#16282d] dark:text-[#e5ede9]">
          {stage.name}
        </h3>
        <span className="shrink-0 rounded-full bg-[#ffffff] dark:bg-[#101c1e] border border-[#e5e2db] dark:border-white/10 px-2 py-0.5 text-[11px] font-semibold text-[#424849] dark:text-[#8ea5a0]">
          {deals.length}
        </span>
      </div>
      <p className="text-[11px] text-[#73787a] dark:text-[#8ea5a0] mt-0.5">
        {deals.length > 0 ? `${deals.length} Misi Aktif` : "Belum ada misi"}
      </p>

      <div
        ref={setNodeRef}
        className={`mt-3 flex flex-1 flex-col gap-2 rounded-lg transition-all min-h-[140px] ${
          isOver
            ? "bg-[#496457]/5 outline outline-2 outline-dashed outline-[#496457] outline-offset-2"
            : ""
        }`}
      >
        {deals.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-lg border-2 border-dashed border-[#e5e2db] dark:border-white/10 py-10 text-xs text-[#73787a] dark:text-[#8ea5a0]">
            Tarik misi ke sini
          </div>
        ) : (
          deals.map((deal) => (
            <DraggableDealCard
              key={deal.id}
              deal={deal}
              stage={stage}
              onEdit={onEditDeal}
              onVerifyProof={onVerifyProof}
            />
          ))
        )}
      </div>

      <Button
        variant="ghost"
        size="sm"
        onClick={() => onAddDeal(stage.id)}
        className="mt-3 w-full justify-start border border-dashed border-[#e5e2db] dark:border-white/10 bg-[#ffffff] dark:bg-[#101c1e] text-[#424849] dark:text-[#8ea5a0] hover:border-[#cbead9] dark:hover:border-[#52b788]/40 hover:bg-[#ffffff] dark:hover:bg-[#152327] hover:text-[#16282d] dark:hover:text-[#e5ede9] text-xs font-medium"
      >
        <Plus className="mr-1.5 h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
        <span>Tambah Misi</span>
      </Button>
    </div>
  );
}

function DraggableDealCard({
  deal,
  stage,
  onEdit,
  onVerifyProof,
}: {
  deal: Deal;
  stage: PipelineStage;
  onEdit: (deal: Deal) => void;
  onVerifyProof?: (deal: Deal) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: deal.id,
  });

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      style={{ opacity: isDragging ? 0.3 : 1, touchAction: "none" }}
    >
      <DealCard
        deal={deal}
        stage={stage}
        onEdit={onEdit}
        onVerifyProof={onVerifyProof}
      />
    </div>
  );
}
