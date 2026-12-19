"use client";

import { useState, memo } from "react";
import Link from "next/link";
import { Flame, Search, Bell, Menu, MessageSquare, Disc, User, Settings, LogOut } from "lucide-react";
import { WaIdentityDialog } from "@/components/horizon/wa-identity-dialog";
import { useAuth } from "@/hooks/use-auth";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Avatar,
  AvatarImage,
  AvatarFallback,
} from "@/components/ui/avatar";

import type { MentalHealthStatus } from "@/lib/horizon/types";

interface HorizonHeaderProps {
  userName?: string;
  whatsappNumber?: string | null;
  streakDays?: number;
  mentalStatus?: MentalHealthStatus;
  onSearchClick?: () => void;
  onOpenSidebar?: () => void;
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
}: HorizonHeaderProps) {
  const { profile, signOut } = useAuth();
  const [isWaDialogOpen, setIsWaDialogOpen] = useState(false);

  const displayName = profile?.full_name?.trim() || userName || "Pembelajar";
  const initial = displayName.charAt(0).toUpperCase();

  // Detect anonymous email (same logic as sidebar)
  const isAnonymousEmail =
    !profile?.email ||
    profile.email.startsWith("anon-") ||
    profile.email.startsWith("anon@") ||
    profile.email.endsWith("@nomadic-compass.internal");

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
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#e5e2db] dark:border-white/10 bg-[#f6f3ec] dark:bg-[#152327] text-[#424849] dark:text-[#e5ede9] hover:bg-[#ebe8e1] dark:hover:bg-[#1e3238] active:bg-[#e5e2db] shrink-0"
              >
                <Menu className="h-4 w-4" />
              </button>
              <span className="text-[15px] font-semibold tracking-tight text-[#1c1c17] dark:text-[#e5ede9] truncate">
                Selamat Datang, {userName}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onSearchClick}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-[#424849] dark:text-[#e5ede9] hover:bg-[#ebe8e1] dark:hover:bg-[#1e3238] active:bg-[#e5e2db] border border-[#e5e2db] dark:border-white/10 bg-[#f6f3ec] dark:bg-[#152327]"
                title="Cari"
              >
                <Search className="h-4 w-4 text-[#73787a] dark:text-[#8ea5a0]" />
              </button>
              <button
                type="button"
                className="h-8 w-8 rounded-lg flex items-center justify-center text-[#424849] dark:text-[#e5ede9] hover:bg-[#ebe8e1] dark:hover:bg-[#1e3238] relative border border-[#e5e2db] dark:border-white/10 bg-[#f6f3ec] dark:bg-[#152327]"
                title="Notifikasi"
              >
                <Bell className="h-4 w-4" />
                <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#69250f]" />
              </button>

              <DropdownMenu>
                <DropdownMenuTrigger
                  className="h-8 w-8 rounded-full bg-[#16282d] dark:bg-[#1f373d] flex items-center justify-center shadow-xs text-white shrink-0 cursor-pointer hover:bg-[#203a42] dark:hover:bg-[#27454c] transition-colors"
                  title={`${displayName} (Profil & Pengaturan)`}
                >
                  <Avatar className="size-8">
                    {profile?.avatar_url && (
                      <AvatarImage src={profile.avatar_url} alt={displayName} />
                    )}
                    <AvatarFallback className="bg-primary/10 text-sm font-medium text-primary">
                      {initial}
                    </AvatarFallback>
                  </Avatar>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" sideOffset={6} className="min-w-56 bg-popover text-popover-foreground ring-border">
                  <div className="px-2 py-1.5">
                    <p className="truncate text-sm font-medium text-foreground">
                      {displayName}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {isAnonymousEmail ? "Sesi Mandiri" : (profile?.email ?? "")}
                    </p>
                  </div>
                  <DropdownMenuSeparator className="bg-border" />
                  <DropdownMenuItem
                    render={
                      <Link
                        href="/settings?tab=profile"
                        className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
                      />
                    }
                  >
                    <User className="size-4" />
                    Profile
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    render={
                      <Link
                        href="/settings?tab=whatsapp"
                        className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
                      />
                    }
                  >
                    <Settings className="size-4" />
                    Settings
                  </DropdownMenuItem>
                  <DropdownMenuSeparator className="bg-border" />
                  <DropdownMenuItem
                    onClick={signOut}
                    className="text-popover-foreground focus:bg-accent focus:text-accent-foreground text-rose-600 dark:text-rose-400"
                  >
                    <LogOut className="size-4" />
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {/* Mobile Row 2: Mindful Status Chips Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 w-full">
            <div
              className={`inline-flex items-center gap-1.5 text-[10px] font-medium px-2.5 py-0.5 rounded-full border shrink-0 ${badgeBg}`}
              title="Pemantau kondisi mental (layar refleksi sedang dinonaktifkan)"
            >
              <span className={`h-1.5 w-1.5 rounded-full animate-pulse ${dotBg}`} />
              <span>{conditionText}</span>
            </div>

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
        <div className="hidden sm:flex sm:flex-col gap-3 w-full">
          {/* Row 1: Eyebrow + Greeting on left; Search pill + Bell on right */}
          <div className="flex items-start justify-between gap-4 w-full">
            <div className="flex items-start gap-2.5 min-w-0">
              <button
                type="button"
                onClick={triggerOpenSidebar}
                aria-label="Buka menu navigasi"
                className="mt-1 flex h-8 w-8 items-center justify-center rounded-lg border border-[#e5e2db] dark:border-white/10 bg-white dark:bg-[#101c1e] text-[#424849] dark:text-[#e5ede9] hover:bg-[#f6f3ec] dark:hover:bg-[#1e3238] lg:hidden shrink-0"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex flex-col min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#2d6a4f] dark:text-[#95d5b2]">
                  The Horizon
                </span>
                <h1 className="text-[26px] xl:text-[30px] font-bold tracking-[-0.02em] text-[#16282d] dark:text-[#f2f7f5] truncate leading-tight">
                  Selamat datang, {userName}
                </h1>
                <p className="text-xs sm:text-[13px] text-[#64748b] dark:text-[#8ea5a0] truncate mt-0.5">
                  Sesi eksplorasi mandiri
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 pt-2">
              <button
                type="button"
                onClick={onSearchClick}
                className="flex h-9 items-center gap-2 rounded-xl border border-[#e5e2db] bg-white px-3.5 text-xs text-[#64748b] transition-colors hover:bg-[#f6f3ec] hover:text-[#16282d] dark:border-white/10 dark:bg-[#101c1e] dark:text-[#8ea5a0] dark:hover:bg-[#152327] dark:hover:text-[#e5ede9] cursor-pointer"
              >
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span className="pr-2">Cari berkas...</span>
              </button>

              <button
                type="button"
                className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#e5e2db] bg-white text-[#424849] transition-colors hover:bg-[#f6f3ec] hover:text-[#16282d] dark:border-white/10 dark:bg-[#101c1e] dark:text-[#e5ede9] dark:hover:bg-[#152327] cursor-pointer"
                title="Notifikasi Sadar"
              >
                <Bell className="h-4 w-4" />
                <span className="absolute top-2 right-2 h-1.5 w-1.5 rounded-full bg-[#b45309]" />
              </button>
            </div>
          </div>

          {/* Row 2: Compact Status Pills & WA Link */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold shrink-0 ${badgeBg}`}
              title="Pemantau kondisi mental"
            >
              <Disc className="h-3 w-3 shrink-0" />
              <span className="truncate max-w-[200px]">{conditionText}</span>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#ffb59f]/60 bg-[#ffdbd0]/80 px-3 py-1 text-[11px] font-semibold text-[#793019] shrink-0 dark:border-[#ee8b6d]/30 dark:bg-[#422218]/60 dark:text-[#fca5a5]">
              <Flame className="h-3 w-3 shrink-0" />
              <span>Aksi nyata: {streakDays} hari</span>
            </div>

            <button
              type="button"
              onClick={() => setIsWaDialogOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1d543c] transition-colors hover:text-[#2d6a4f] hover:underline underline-offset-4 dark:text-[#95d5b2] dark:hover:text-[#b7e4c7] cursor-pointer"
              title="Klik untuk mengelola nomor WhatsApp"
            >
              <MessageSquare className="h-3.5 w-3.5 shrink-0" />
              <span>
                {isLinked ? `WA: ${displayWaNumber}` : "Tautkan nomor WhatsApp"}
              </span>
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


