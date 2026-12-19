"use client";

import { memo } from "react";
import { Quote, Sunrise } from "lucide-react";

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
  // Strip outer quotes first
  text = text.replace(/^[“"']+|[”"']+$/g, "").trim();
  // Repeatedly strip all leading bracket tags like [Calm: 40%], [Emosi: ...], [Analisis Hermes Web]
  text = text.replace(/^(\[[^\]]+\]\s*)+:?\s*/i, "").trim();
  // Strip remaining labels like "Analisis Hermes Web:" or "Refleksi Suara Sokratis:"
  text = text.replace(/^(?:Analisis Hermes(?: Web| WA)?|Refleksi Suara Sokratis|Dialog Sokratis):\s*/i, "").trim();
  // Strip any remaining quotation marks
  text = text.replace(/^[“"']+|[”"']+$/g, "").trim();
  return text ? `“${text}”` : rawQuote;
}

export const InnerHorizonQuoteCard = memo(function InnerHorizonQuoteCard({
  quote = "“Di bawah langit yang tak bertepi, belajarlah bukan untuk mengalahkan dunia, melainkan untuk menemukan pijakan diri.”",
  attribution = "Catatan Peziarah Pengetahuan • Ruang Hening",
  timeWib = "05:42 WIB",
  cognitivePhase = "Fajar Kognitif: Siap menerima sintesis",
  isLoading = false,
}: QuoteCardProps) {
  const displayQuote = cleanUserFacingQuote(quote);
  return (
    <div className="relative flex-1 w-full overflow-hidden rounded-3xl bg-[#16282d] text-white p-8 flex flex-col justify-between shadow-md min-h-[240px]">
      {/* Gradients and subtle glow */}
      <div className="absolute inset-0 bg-gradient-to-tr from-[#16282d] via-[#2c3e43]/80 to-[#4f6167]/20 pointer-events-none" />
      <div className="absolute -right-10 -bottom-16 w-64 h-64 rounded-full bg-[#496457]/15 blur-2xl pointer-events-none" />

      {/* Astronomical orbital line-art */}
      <div className="absolute right-4 top-4 opacity-20 pointer-events-none">
        <svg
          className="text-[#cbead9]"
          fill="none"
          height="120"
          viewBox="0 0 200 200"
          width="120"
        >
          <circle
            cx="100"
            cy="100"
            r="96"
            stroke="currentColor"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
          <circle
            cx="100"
            cy="100"
            r="64"
            stroke="currentColor"
            strokeWidth="0.75"
          />
          <ellipse
            cx="100"
            cy="100"
            rx="96"
            ry="24"
            stroke="currentColor"
            strokeWidth="0.5"
          />
          <circle cx="140" cy="70" fill="currentColor" r="3" />
          <line
            stroke="currentColor"
            strokeDasharray="2 4"
            strokeWidth="0.5"
            x1="100"
            x2="100"
            y1="4"
            y2="196"
          />
        </svg>
      </div>

      {/* Top Header Badge */}
      <div className="relative z-10 flex items-center justify-between">
        <div className="inline-flex items-center gap-1.5 bg-white/10 backdrop-blur-md px-2 py-0.5 rounded-full text-[#d2e6ec]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#cbead9]" />
          <span className="text-[10px] uppercase tracking-wider font-semibold">
            Cakrawala Batin
          </span>
        </div>
        <span className="text-[10px] text-[#d2e6ec]/60 font-mono">
          {timeWib}
        </span>
      </div>

      {/* Philosophical Quote */}
      {isLoading ? (
        <div className="relative z-10 my-2 space-y-3 animate-pulse">
          <div className="h-8 bg-white/10 rounded-md w-11/12 backdrop-blur-xs" />
          <div className="h-8 bg-white/10 rounded-md w-4/5 backdrop-blur-xs" />
          <div className="mt-2 flex items-center gap-1.5 pt-1">
            <span className="w-4 h-px bg-[#b6cad0]/40" />
            <span className="text-[11px] text-[#b6cad0]/70 font-medium tracking-wide">
              Menyelaraskan kompas batin...
            </span>
          </div>
        </div>
      ) : (
        <div className="relative z-10 my-2 animate-in fade-in duration-300">
          <Quote className="mb-4 h-[18px] w-6 text-[#34D399]/80" aria-hidden="true" />
          <p className="text-[24px] sm:text-[28px] lg:text-[36px] lg:leading-[40px] leading-[1.25] font-normal text-[#F1F5F9]">
            {displayQuote}
          </p>
          <div className="mt-1.5 flex items-center gap-1.5 text-[#b6cad0] text-[11px]">
            <span className="w-4 h-px bg-[#b6cad0]/40" />
            <span>{attribution}</span>
          </div>
        </div>
      )}

      {/* Footer Strip */}
      <div className="relative z-10 pt-2 flex items-center border-t border-white/10">
        <div className="flex items-center gap-1 text-white">
          <Sunrise className="h-4 w-4 text-[#cbead9] shrink-0" />
          <span className="text-[11px] text-[#d2e6ec]">
            {cognitivePhase}
          </span>
        </div>
      </div>
    </div>
  );
});
