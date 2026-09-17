"use client";

import { useState, memo } from "react";
import { Flame, Search, Bell, Menu, User, Phone, Plus } from "lucide-react";
import { WaIdentityDialog } from "@/components/horizon/wa-identity-dialog";

import type { MentalHealthStatus } from "@/lib/horizon/types";

interface HorizonHeaderProps {
  userName?: string;
  whatsappNumber?: string | null;
  streakDays?: number;
  mentalStatus?: MentalHealthStatus;
  onSearchClick?: () => void;
  onOpenSidebar?: () => void;
  onOpenReflect?: () => void;
}

function formatWaNumber(phone?: string | null): string {
  if (!phone) return "Belum Ditautkan";
  const clean = phone.replace(/\s+/g, "");
  if (clean.length >= 10) {
    return clean.replace(/(\+?\d{2,4})(\d{3,4})\d{3,4}(\d{3,4})/, "$1 $2-****-$4");
  }
  return phone;
}

export const HorizonHeader = memo(function HorizonHeader({
  userName = "Pembelajar",
  whatsappNumber,
  streakDays = 1,
  mentalStatus,
  onSearchClick,
  onOpenSidebar,
  onOpenReflect,
}: HorizonHeaderProps) {
  const [isWaDialogOpen, setIsWaDialogOpen] = useState(false);

  const triggerOpenSidebar = () => {
    if (onOpenSidebar) {
      onOpenSidebar();
    } else {
      window.dispatchEvent(new CustomEvent("open-sidebar"));
    }
  };

  const isLinked = !!whatsappNumber && whatsappNumber.trim().length > 5;
  const displayWaNumber = isLinked ? formatWaNumber(whatsappNumber) : "Belum Ditautkan";

  const isFatigued = mentalStatus?.frictionState === "Lelah" || (mentalStatus?.energyLevel ?? 4) <= 2;
  const isOverwhelmed = mentalStatus?.frictionState === "Overwhelmed";
  const isStuck = mentalStatus?.frictionState === "Stuck";

  const badgeBg = isFatigued
    ? "bg-[#fef3c7] text-[#92400e] border-[#fde68a]"
    : isOverwhelmed
    ? "bg-[#ffedd5] text-[#c2410c] border-[#fed7aa]"
    : isStuck
    ? "bg-[#e0e7ff] text-[#4338ca] border-[#c7d2fe]"
    : "bg-[#cbead9]/60 text-[#4f6a5d] border-[#afcdbd]/50";

  const dotBg = isFatigued
    ? "bg-[#d97706]"
    : isOverwhelmed
    ? "bg-[#ea580c]"
    : isStuck
    ? "bg-[#6366f1]"
    : "bg-[#496457]";

  const conditionText = mentalStatus?.conditionLabel || "Kondisi: Tenang & Fokus";

  return (
    <>
      <header className="flex flex-col gap-2 pb-1 w-full transition-all">
        {/* MOBILE LAYOUT (< sm / < 640px) */}
        <div className="flex sm:hidden flex-col gap-2 w-full">
          {/* Mobile Row 1: Nav Toggle, Sapaan & Quick Action Icons */}
          <div className="flex items-center justify-between w-full">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={triggerOpenSidebar}
                aria-label="Buka menu navigasi"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#e5e2db] bg-[#f6f3ec] text-[#424849] hover:bg-[#ebe8e1] active:bg-[#e5e2db] shrink-0"
              >
                <Menu className="h-4 w-4" />
              </button>
              <span className="text-[15px] font-semibold tracking-tight text-[#1c1c17] truncate">
                Selamat Datang, {userName}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onSearchClick}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-[#424849] hover:bg-[#ebe8e1] active:bg-[#e5e2db] border border-[#e5e2db] bg-[#f6f3ec]"
                title="Cari"
              >
                <Search className="h-4 w-4 text-[#73787a]" />
              </button>
              <button
                type="button"
                className="h-8 w-8 rounded-lg flex items-center justify-center text-[#424849] hover:bg-[#ebe8e1] relative border border-[#e5e2db] bg-[#f6f3ec]"
                title="Notifikasi"
              >
                <Bell className="h-4 w-4" />
                <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#69250f]" />
              </button>
              <button
                type="button"
                onClick={() => setIsWaDialogOpen(true)}
                className="h-8 w-8 rounded-full bg-[#16282d] flex items-center justify-center shadow-xs text-white shrink-0 cursor-pointer"
                title={`${userName} (Klik untuk kelola WhatsApp)`}
              >
                <User className="h-4 w-4 text-[#cbead9]" />
              </button>
            </div>
          </div>

          {/* Mobile Row 2: Mindful Status Chips Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 w-full">
            <button
              type="button"
              onClick={onOpenReflect}
              className={`inline-flex items-center gap-1.5 text-[10px] font-medium px-2.5 py-0.5 rounded-full border shrink-0 transition-colors ${badgeBg}`}
              title="Klik untuk Refleksi Batin"
            >
              <span className={`h-1.5 w-1.5 rounded-full animate-pulse ${dotBg}`} />
              <span>{conditionText}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsWaDialogOpen(true)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium shrink-0 transition-colors ${
                isLinked
                  ? "bg-[#cbead9]/40 border border-[#afcdbd] text-[#496457]"
                  : "bg-[#fef3c7] border border-[#fde68a] text-[#92400e]"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${isLinked ? "bg-[#496457]" : "bg-[#d97706]"}`} />
              <span>{isLinked ? `WA: ${displayWaNumber}` : "+ Tautkan WA"}</span>
            </button>

            <div className="inline-flex items-center gap-1 bg-[#ffdbd0] px-2 py-0.5 rounded-full text-[#793019] text-[10px] font-semibold border border-[#ffb59f]/60 shrink-0">
              <Flame className="h-3 w-3 text-[#793019]" />
              <span>{streakDays} Hari Aksi</span>
            </div>
          </div>
        </div>

        {/* DESKTOP / TABLET LAYOUT (>= sm / >= 640px) */}
        <div className="hidden sm:flex sm:items-center sm:justify-between w-full gap-2">
          {/* Left: Greeting & Status */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={triggerOpenSidebar}
              aria-label="Buka menu navigasi"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#e5e2db] bg-[#f6f3ec] text-[#424849] hover:bg-[#ebe8e1] lg:hidden shrink-0"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[15px] xl:text-[16px] font-semibold tracking-tight text-[#1c1c17] truncate">
                  Selamat Datang, {userName}
                </span>
                <button
                  type="button"
                  onClick={onOpenReflect}
                  className={`inline-flex items-center gap-1.5 text-[10.5px] font-medium px-2 py-0.5 rounded-full border shrink-0 transition-colors ${badgeBg} hover:opacity-90`}
                  title="Klik untuk Refleksi Batin"
                >
                  <span className={`h-1.5 w-1.5 rounded-full animate-pulse ${dotBg}`} />
                  <span>{conditionText}</span>
                </button>
              </div>
              <span className="text-[11px] text-[#424849] mt-0.5 truncate">
                Sesi eksplorasi mandiri • Ruang belajar berkesadaran
              </span>
            </div>
          </div>

          {/* Right: State Badges, Search & Profile */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Pill 1: WA Connected / Tautkan WA */}
            <button
              type="button"
              onClick={() => setIsWaDialogOpen(true)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-medium shrink-0 transition-all ${
                isLinked
                  ? "bg-[#cbead9]/40 border border-[#afcdbd] text-[#496457] hover:bg-[#cbead9]/60"
                  : "bg-[#fef3c7] border border-[#fde68a] text-[#92400e] hover:bg-[#fde68a]"
              }`}
              title="Klik untuk mengelola nomor WhatsApp"
            >
              <span className={`h-2 w-2 rounded-full ${isLinked ? "bg-[#496457]" : "bg-[#d97706]"}`} />
              <span className="hidden md:inline">
                {isLinked ? `WA Terhubung: ${displayWaNumber}` : "+ Tautkan Nomor WhatsApp"}
              </span>
              <span className="md:hidden">
                {isLinked ? displayWaNumber : "+ Tautkan WA"}
              </span>
            </button>

            {/* Pill 2: Aksi Nyata */}
            <div className="inline-flex items-center gap-1 bg-[#ffdbd0] px-2.5 py-1 rounded-full text-[#793019] text-[10.5px] font-semibold border border-[#ffb59f]/60 shrink-0">
              <Flame className="h-3.5 w-3.5 text-[#793019] shrink-0" />
              <span>Aksi Nyata: {streakDays} Hari</span>
            </div>

            {/* Subtle Vertical Divider */}
            <div className="h-5 w-px bg-[#e5e2db] mx-0.5 hidden md:block shrink-0" />

            {/* Search Command Bar (⌘K) */}
            <button
              type="button"
              onClick={onSearchClick}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#f6f3ec] text-[#424849] hover:bg-[#f0eee6] hover:text-[#1c1c17] transition-colors border border-[#e5e2db] text-[11px] shrink-0 shadow-2xs"
            >
              <Search className="h-3.5 w-3.5 text-[#73787a] shrink-0" />
              <span className="pr-1 hidden lg:inline text-[#73787a] truncate max-w-[140px]">
                Cari berkas...
              </span>
              <kbd className="hidden xl:inline-block text-[9.5px] font-mono text-[#73787a] bg-[#e5e2db] px-1 py-0.2 rounded font-semibold shrink-0">
                ⌘K
              </kbd>
            </button>

            {/* Mindful Notification Bell */}
            <button
              type="button"
              className="h-8 w-8 rounded-lg flex items-center justify-center text-[#424849] hover:bg-[#ebe8e1] hover:text-[#1c1c17] transition-colors relative border border-[#e5e2db] bg-[#f6f3ec] shrink-0"
              title="Notifikasi Sadar"
            >
              <Bell className="h-4 w-4" />
              <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#69250f]" />
            </button>

            {/* User Profile Avatar */}
            <button
              type="button"
              onClick={() => setIsWaDialogOpen(true)}
              className="h-8 w-8 rounded-full bg-[#16282d] flex items-center justify-center shadow-xs text-white shrink-0 cursor-pointer hover:bg-[#203a42] transition-colors"
              title={`${userName} (Kelola Identitas WhatsApp)`}
            >
              <User className="h-4 w-4 text-[#cbead9]" />
            </button>
          </div>
        </div>
      </header>

      {/* WhatsApp Identity Dialog Modal */}
      <WaIdentityDialog
        isOpen={isWaDialogOpen}
        onClose={() => setIsWaDialogOpen(false)}
        currentName={userName}
        currentPhone={whatsappNumber}
      />
    </>
  );
});


