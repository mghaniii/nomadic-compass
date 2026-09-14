"use client";

import { Flame, Search, Bell, Menu, User } from "lucide-react";

interface HorizonHeaderProps {
  userName?: string;
  whatsappNumber?: string | null;
  streakDays?: number;
  onSearchClick?: () => void;
  onOpenSidebar?: () => void;
}

export function HorizonHeader({
  userName = "Alex",
  whatsappNumber,
  streakDays = 5,
  onSearchClick,
  onOpenSidebar,
}: HorizonHeaderProps) {
  const triggerOpenSidebar = () => {
    if (onOpenSidebar) {
      onOpenSidebar();
    } else {
      window.dispatchEvent(new CustomEvent("open-sidebar"));
    }
  };

  const displayWaNumber = whatsappNumber || "+62 812-****-8821";

  return (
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
            <div
              className="h-8 w-8 rounded-full bg-[#16282d] flex items-center justify-center shadow-xs text-white shrink-0"
              title={userName}
            >
              <User className="h-4 w-4 text-[#cbead9]" />
            </div>
          </div>
        </div>

        {/* Mobile Row 2: Mindful Status Chips Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 w-full">
          <span className="inline-flex items-center gap-1.5 bg-[#cbead9]/70 text-[#4f6a5d] text-[10px] font-medium px-2.5 py-0.5 rounded-full border border-[#afcdbd]/50 shrink-0">
            <span className="h-1.5 w-1.5 rounded-full bg-[#496457] animate-pulse" />
            <span>Kondisi: Tenang</span>
          </span>
          <div className="inline-flex items-center gap-1.5 bg-[#cbead9]/40 border border-[#afcdbd] px-2.5 py-0.5 rounded-full text-[#496457] text-[10px] font-medium shrink-0">
            <span className="h-1.5 w-1.5 rounded-full bg-[#496457]" />
            <span>WA: {displayWaNumber}</span>
          </div>
          <div className="inline-flex items-center gap-1 bg-[#ffdbd0] px-2 py-0.5 rounded-full text-[#793019] text-[10px] font-semibold border border-[#ffb59f]/60 shrink-0">
            <Flame className="h-3 w-3 text-[#793019]" />
            <span>{streakDays} Hari Aksi</span>
          </div>
        </div>
      </div>

      {/* DESKTOP / TABLET LAYOUT (>= sm / >= 640px) - Exact Mockup Layout */}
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
              <span className="inline-flex items-center gap-1.5 bg-[#cbead9]/60 text-[#4f6a5d] text-[10.5px] font-medium px-2 py-0.5 rounded-full border border-[#afcdbd]/50 shrink-0">
                <span className="h-1.5 w-1.5 rounded-full bg-[#496457] animate-pulse" />
                <span>Kondisi: Tenang &amp; Fokus</span>
              </span>
            </div>
            <span className="text-[11px] text-[#424849] mt-0.5 truncate">
              Sesi eksplorasi mandiri • Ruang belajar berkesadaran
            </span>
          </div>
        </div>

        {/* Right: State Badges, Search & Profile (flush right aligned with grid below) */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Pill 1: WA Connected */}
          <div className="inline-flex items-center gap-1.5 bg-[#cbead9]/40 border border-[#afcdbd] px-2.5 py-1 rounded-full text-[#496457] text-[10.5px] font-medium shrink-0">
            <span className="h-2 w-2 rounded-full bg-[#496457]" />
            <span className="hidden md:inline">WA Connected: {displayWaNumber}</span>
            <span className="md:hidden">WA Connected</span>
          </div>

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

          {/* User Profile Avatar with Exact Grid Flush Alignment */}
          <div
            className="h-8 w-8 rounded-full bg-[#16282d] flex items-center justify-center shadow-xs text-white shrink-0 cursor-pointer hover:bg-[#203a42] transition-colors"
            title={userName}
          >
            <User className="h-4 w-4 text-[#cbead9]" />
          </div>
        </div>
      </div>
    </header>
  );
}
