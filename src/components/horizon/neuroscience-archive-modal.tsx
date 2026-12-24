"use client";

import { useState } from "react";
import { BookOpen, X, Check, Brain, Clock, XCircle, Lightbulb, ExternalLink } from "lucide-react";
import { NEUROSCIENCE_MYTH_FACTS } from "@/lib/horizon/neuroscience-content";

interface NeuroscienceArchiveModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function NeuroscienceArchiveModal({
  isOpen,
  onClose,
}: NeuroscienceArchiveModalProps) {
  const [selectedId, setSelectedId] = useState<string>(
    NEUROSCIENCE_MYTH_FACTS[0].id
  );

  if (!isOpen) return null;

  const activeArticle =
    NEUROSCIENCE_MYTH_FACTS.find((a) => a.id === selectedId) ||
    NEUROSCIENCE_MYTH_FACTS[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-stone-900/60 backdrop-blur-md transition-opacity duration-200"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-3xl rounded-2xl border border-[#e5e2db] bg-white shadow-2xl animate-in zoom-in-95 duration-200 flex flex-col max-h-[85vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#f0eee6] p-5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#cbead9] text-[#496457]">
              <Brain className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-[#16282d]">
                Arsip Eksplorasi Neurosains
              </h3>
              <p className="text-[11px] text-[#73787a]">
                Mitos vs Fakta Belajar — Disertai Sumber Ilmiah yang Jelas
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup arsip"
            className="rounded-lg p-1.5 text-[#73787a] hover:bg-[#f6f3ec] hover:text-[#16282d] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content Split: List on left, Detail on right */}
        <div className="grid grid-cols-1 md:grid-cols-12 flex-1 overflow-hidden">
          {/* Article List Sidebar */}
          <div className="md:col-span-5 border-r border-[#f0eee6] p-3 overflow-y-auto dialectic-scrollbar space-y-2 bg-[#fcf9f2]">
            <span className="text-[10px] font-bold text-[#73787a] uppercase tracking-wider px-2 block">
              Daftar Mitos vs Fakta
            </span>
            {NEUROSCIENCE_MYTH_FACTS.map((art) => {
              const isSelected = art.id === selectedId;
              return (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => setSelectedId(art.id)}
                  className={`w-full text-left p-3 rounded-xl transition-all cursor-pointer flex flex-col gap-1 border ${
                    isSelected
                      ? "bg-white border-[#496457]/40 shadow-xs"
                      : "bg-transparent border-transparent hover:bg-white/60 text-[#424849]"
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-semibold text-[#69250f] uppercase">
                      {art.category}
                    </span>
                    <span className="text-[#73787a] flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {art.readDuration}
                    </span>
                  </div>
                  <h4 className="text-xs font-bold text-[#16282d] leading-snug">
                    {art.title}
                  </h4>
                </button>
              );
            })}
          </div>

          {/* Article Detail View */}
          <div className="md:col-span-7 p-6 overflow-y-auto dialectic-scrollbar flex flex-col gap-4 bg-white">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#ffdbd0] text-[#793019] text-[10px] font-bold uppercase">
                {activeArticle.category}
              </span>
              <span className="text-[11px] text-[#73787a]">
                Waktu Baca: {activeArticle.readDuration}
              </span>
            </div>

            <h2 className="text-lg font-bold text-[#16282d] tracking-tight">
              {activeArticle.title}
            </h2>

            {/* Myth */}
            <div className="rounded-xl border border-[#e6b3a3]/60 bg-[#faece6]/60 p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#793019]">
                <XCircle className="h-3.5 w-3.5" />
                <span>Mitos</span>
              </div>
              <p className="text-xs text-[#793019]/90 leading-relaxed">
                {activeArticle.myth}
              </p>
            </div>

            {/* Fact */}
            <div className="rounded-xl border border-[#e5e2db] bg-[#f6f3ec]/50 p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#16282d]">
                <Lightbulb className="h-3.5 w-3.5 text-[#496457]" />
                <span>Faktanya</span>
              </div>
              <p className="text-xs text-[#424849] leading-relaxed">
                {activeArticle.fact}
              </p>
            </div>

            {/* Nglakoni Action */}
            <div className="rounded-xl border border-[#afcdbd] bg-[#cbead9]/40 p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#496457]">
                <Check className="h-3.5 w-3.5" />
                <span>Aksi Nyata Hari Ini (Nglakoni)</span>
              </div>
              <p className="text-xs text-[#496457] leading-relaxed font-medium">
                {activeArticle.action}
              </p>
            </div>

            {/* Sources */}
            <div className="rounded-xl border border-[#e5e2db] bg-[#f6f3ec]/50 p-3.5 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#16282d]">
                <BookOpen className="h-3.5 w-3.5 text-[#69250f]" />
                <span>Sumber</span>
              </div>
              <ul className="space-y-2">
                {activeArticle.sources.map((source, idx) => (
                  <li
                    key={idx}
                    className="text-[11px] leading-relaxed text-[#424849]"
                  >
                    {source.url ? (
                      <a
                        href={source.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-start gap-1 underline decoration-dotted underline-offset-2 hover:text-[#496457]"
                      >
                        <span>{source.citation}</span>
                        <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      <span>{source.citation}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end p-4 border-t border-[#f0eee6] bg-[#fcf9f2]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#16282d] text-white hover:bg-[#2c3e43] text-xs font-semibold shadow-xs transition-colors cursor-pointer"
          >
            Selesai Membaca
          </button>
        </div>
      </div>
    </div>
  );
}
