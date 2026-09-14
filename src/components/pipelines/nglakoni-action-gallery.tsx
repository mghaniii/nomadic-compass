"use client";

import { useState, useEffect } from "react";
import {
  Sparkles,
  CheckCircle2,
  Terminal,
  FileText,
  Layers,
  Image as ImageIcon,
} from "lucide-react";
import type { VerifiedActionEntry } from "./nglakoni-proof-uploader";

interface NglakoniActionGalleryProps {
  items?: VerifiedActionEntry[];
}

const DEFAULT_GALLERY_ITEMS: VerifiedActionEntry[] = [
  {
    id: "gallery-1",
    title: "Sketsa Arsitektur Webhook (Kertas HVS)",
    category: "sketch",
    categoryLabel: "Sketsa Fisik",
    xp: 150,
    date: "10 Sep 2026",
    verifiedLabel: "Verified Vision AI",
    imageUrl:
      "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=500&auto=format&fit=crop&q=80",
    insightText:
      "Deteksi Vision AI: Topologi Nginx + Docker tersketsa akurat dengan penomoran port manual.",
  },
  {
    id: "gallery-2",
    title: "Container FastAPI Live di VPS 4GB",
    category: "terminal",
    categoryLabel: "Server Terminal",
    xp: 200,
    date: "08 Sep 2026",
    verifiedLabel: "Verified Vision AI",
    terminalCode: ["$ docker ps", "Up 4 hours", "0.0.0.0:3000", "status: healthy"],
    insightText:
      "Validasi: SSL Let's Encrypt aktif & reverse proxy port 3000 terkonfirmasi publik.",
  },
  {
    id: "gallery-3",
    title: "Kartu Diskusi Sokratis dengan Mentor",
    category: "essay",
    categoryLabel: "Dialektika",
    xp: 100,
    date: "05 Sep 2026",
    verifiedLabel: "Verified Vision AI",
    imageUrl:
      "https://images.unsplash.com/photo-1455390582262-044cdead277a?w=500&auto=format&fit=crop&q=80",
    insightText:
      "Analisis Dokumen: 3 Pertanyaan reflektif terisi tangan dan tervalidasi via foto autentik.",
  },
];

export function NglakoniActionGallery({
  items = [],
}: NglakoniActionGalleryProps) {
  const [activeFilter, setActiveFilter] = useState<
    "all" | "sketch" | "terminal" | "essay"
  >("all");
  const [dbItems, setDbItems] = useState<VerifiedActionEntry[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/horizon/proof");
        if (res.ok) {
          const json = await res.json();
          if (json.data?.gallery && !cancelled) {
            setDbItems(json.data.gallery);
          }
        }
      } catch (err) {
        console.warn("[action-gallery] Fetch note:", err);
      }
    })();

    const handleNewProof = (e: Event) => {
      const customEvent = e as CustomEvent<VerifiedActionEntry>;
      if (customEvent.detail) {
        setDbItems((prev) => [customEvent.detail, ...prev]);
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener("horizon-proof-verified", handleNewProof);
    }
    return () => {
      cancelled = true;
      if (typeof window !== "undefined") {
        window.removeEventListener("horizon-proof-verified", handleNewProof);
      }
    };
  }, []);

  const combinedItems = [...items, ...dbItems, ...DEFAULT_GALLERY_ITEMS].filter(
    (item, index, self) => index === self.findIndex((t) => t.id === item.id)
  );

  const filteredItems = combinedItems.filter((item) => {
    if (activeFilter === "all") return true;
    return item.category === activeFilter;
  });

  const sketchCount = combinedItems.filter((i) => i.category === "sketch").length;
  const terminalCount = combinedItems.filter((i) => i.category === "terminal").length;
  const essayCount = combinedItems.filter((i) => i.category === "essay").length;

  return (
    <section className="bg-white p-6 sm:p-7 rounded-2xl border border-[#ebe8e1] shadow-2xs flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-bold text-[#16282d] flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#496457]" />
            <span>Galeri Karya Terverifikasi</span>
          </h2>
          <span className="text-[11px] font-semibold bg-[#f6f3ec] text-[#424849] px-2 py-0.5 rounded-md">
            Arsip Aktif
          </span>
        </div>
        <p className="text-xs text-[#73787a]">
          Wall of Real-World Action • Arsip Bukti Otentik Portofolio
        </p>
      </div>

      {/* Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setActiveFilter("all")}
          className={`px-3 py-1 rounded-full text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
            activeFilter === "all"
              ? "bg-[#496457] text-white shadow-2xs"
              : "bg-[#f6f3ec] text-[#424849] hover:bg-[#ebe8e1]"
          }`}
        >
          Semua ({combinedItems.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveFilter("sketch")}
          className={`px-3 py-1 rounded-full text-xs font-medium shrink-0 transition-colors cursor-pointer ${
            activeFilter === "sketch"
              ? "bg-[#496457] text-white shadow-2xs font-semibold"
              : "bg-[#f6f3ec] text-[#424849] hover:bg-[#ebe8e1]"
          }`}
        >
          Sketsa Fisik ({sketchCount})
        </button>
        <button
          type="button"
          onClick={() => setActiveFilter("terminal")}
          className={`px-3 py-1 rounded-full text-xs font-medium shrink-0 transition-colors cursor-pointer ${
            activeFilter === "terminal"
              ? "bg-[#496457] text-white shadow-2xs font-semibold"
              : "bg-[#f6f3ec] text-[#424849] hover:bg-[#ebe8e1]"
          }`}
        >
          Terminal & Kode ({terminalCount})
        </button>
        <button
          type="button"
          onClick={() => setActiveFilter("essay")}
          className={`px-3 py-1 rounded-full text-xs font-medium shrink-0 transition-colors cursor-pointer ${
            activeFilter === "essay"
              ? "bg-[#496457] text-white shadow-2xs font-semibold"
              : "bg-[#f6f3ec] text-[#424849] hover:bg-[#ebe8e1]"
          }`}
        >
          Esai & Refleksi ({essayCount})
        </button>
      </div>

      {/* Verified Action Cards Stack */}
      <div className="flex flex-col gap-3.5 mt-1">
        {filteredItems.map((item) => (
          <article
            key={item.id}
            className="bg-[#f6f3ec]/80 border border-[#ebe8e1] rounded-xl p-3.5 flex flex-col gap-2.5 hover:bg-[#f6f3ec] transition-colors"
          >
            <div className="flex items-start gap-3">
              {/* Media Thumbnail */}
              {item.imageUrl ? (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg overflow-hidden shrink-0 bg-[#ebe8e1] relative border border-[#ebe8e1]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : item.terminalCode ? (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg overflow-hidden shrink-0 bg-[#16282d] p-2 flex flex-col justify-center font-mono text-[9px] text-[#cbead9] leading-tight border border-[#2c3e43]">
                  {item.terminalCode.map((line, idx) => (
                    <span
                      key={idx}
                      className={`truncate ${
                        idx === 0
                          ? "text-white font-bold"
                          : idx === 1
                          ? "text-[#cbead9]"
                          : "text-[#95a9af]"
                      }`}
                    >
                      {line}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg bg-[#dedacf] flex items-center justify-center text-[#16282d] shrink-0">
                  <FileText className="h-6 w-6" />
                </div>
              )}

              {/* Text Info */}
              <div className="flex flex-col flex-1 min-w-0 gap-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#496457] font-bold">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{item.verifiedLabel}</span>
                  </span>
                  <span className="text-[11px] text-[#73787a]">{item.date}</span>
                </div>
                <h3 className="text-xs sm:text-sm font-bold text-[#16282d] truncate">
                  {item.title}
                </h3>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold text-[#496457] bg-[#cbead9] px-1.5 py-0.5 rounded">
                    +{item.xp} XP Nglakoni
                  </span>
                  <span className="text-[11px] text-[#73787a] truncate">
                    {item.categoryLabel}
                  </span>
                </div>
              </div>
            </div>

            {/* AI Insight Box */}
            <div className="bg-white p-2 rounded-lg border border-[#ebe8e1]">
              <p className="text-[11px] text-[#424849] flex items-start gap-1.5 leading-relaxed">
                <Sparkles className="h-3.5 w-3.5 text-[#496457] shrink-0 mt-0.5" />
                <span>{item.insightText}</span>
              </p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
