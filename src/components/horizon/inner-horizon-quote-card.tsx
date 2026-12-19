"use client";

import { memo } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

interface QuoteCardProps {
  quote?: string;
  attribution?: string;
  timeWib?: string;
  cognitivePhase?: string;
  isLoading?: boolean;
}

export function cleanUserFacingQuote(rawQuote?: string): string {
  if (!rawQuote) {
    return "“Di bawah langit yang tak bertepi, belajarlah bukan untuk mengalahkan dunia, melainkan untuk menemukan pijakan diri.”";
  }
  let text = rawQuote.trim();
  text = text.replace(/^[“"']+|[”"']+$/g, "").trim();
  text = text.replace(/^(\[[^\]]+\]\s*)+:?\s*/i, "").trim();
  text = text.replace(/^(?:Analisis Hermes(?: Web| WA)?|Refleksi Suara Sokratis|Dialog Sokratis):\s*/i, "").trim();
  text = text.replace(/^[“"']+|[”"']+$/g, "").trim();
  return text ? `“${text}”` : rawQuote;
}

export const InnerHorizonQuoteCard = memo(function InnerHorizonQuoteCard({
  quote = "“Di bawah langit yang tak bertepi, belajarlah bukan untuk mengalahkan dunia, melainkan untuk menemukan pijakan diri.”",
  attribution = "Belum ada catatan refleksi",
  timeWib = "18.45 WIB",
  cognitivePhase = "Senja Sintesis",
  isLoading = false,
}: QuoteCardProps) {
  const displayQuote = cleanUserFacingQuote(quote);

  return (
    <div className="relative flex w-full flex-1 flex-col justify-between rounded-2xl bg-[#102629] p-6 sm:p-7 text-white min-h-[250px] border border-[#1a383c] dark:bg-[#0d2023] dark:border-white/10">
      {/* Top Row */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#a6c2bf]">
          Cakrawala Batin
        </span>
        <span className="text-[11px] font-medium text-[#a6c2bf]/80 tabular-nums">
          {timeWib}
        </span>
      </div>

      {/* Main Quote */}
      {isLoading ? (
        <div className="my-5 space-y-3 animate-pulse">
          <div className="h-7 bg-white/10 rounded-md w-11/12" />
          <div className="h-7 bg-white/10 rounded-md w-4/5" />
          <div className="h-4 bg-white/10 rounded-md w-44 mt-2" />
        </div>
      ) : (
        <div className="my-4 flex flex-col gap-3">
          <p className="text-[22px] sm:text-[26px] lg:text-[28px] leading-[1.28] font-bold tracking-[-0.015em] text-white">
            {displayQuote}
          </p>
          <span className="text-xs text-[#9cb7b4]">
            {attribution}
          </span>
        </div>
      )}

      {/* Footer Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <Link
          href="/inbox"
          className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-[#102629] transition-colors hover:bg-[#e8f0ee]"
        >
          <span>Tulis refleksi pertama</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
        <span className="text-xs font-medium text-[#a6c2bf]">
          {cognitivePhase}
        </span>
      </div>
    </div>
  );
});
