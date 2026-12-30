"use client";

import Link from "next/link";
import { Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { SECTION_META, resolveSection } from "@/components/settings/settings-sections";
import { useAuth } from "@/hooks/use-auth";
import { ChevronDown, ChevronRight, LogOut, Menu, Settings as SettingsIcon, User } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ModeToggle } from "@/components/layout/mode-toggle";

const pageTitles: Record<string, string> = {
  "/dashboard": "The Horizon",
  "/inbox": "Dialog Sokratis",
  "/pipelines": "Alur Misi & Praktik",
  "/settings": "Ritme & Preferensi",
};

function getPageTitle(pathname: string): string {
  if (pageTitles[pathname]) return pageTitles[pathname];
  const match = Object.entries(pageTitles).find(([path]) =>
    pathname.startsWith(path),
  );
  return match ? match[1] : "The Horizon";
}

interface HeaderProps {
  /** Wired to the shell's drawer state. Used only on mobile — the
   *  hamburger button is hidden on lg+. */
  onOpenSidebar?: () => void;
}

function SettingsBreadcrumb() {
  const section = resolveSection(useSearchParams().get("tab"));
  return (
    <div className="flex min-w-0 items-center gap-3 text-[15px] tracking-tight">
      <Link href="/settings" className="hidden text-[#60716e] hover:underline sm:block dark:text-slate-300">Ritme &amp; Preferensi</Link>
      <ChevronRight className="hidden size-4 text-[#879894] sm:block" />
      <span className="truncate font-semibold">{SECTION_META[section].label}</span>
    </div>
  );
}

export function Header({ onOpenSidebar }: HeaderProps) {
  const pathname = usePathname();
  const settings = pathname === "/settings";
  const { profile, learner, signOut } = useAuth();
  const displayName = (settings && learner?.display_name) || profile?.full_name;
  const title = getPageTitle(pathname);

  const initial =
    displayName?.charAt(0)?.toUpperCase() ??
    profile?.email?.charAt(0)?.toUpperCase() ??
    "U";

  return (
    <header className={cn(
      "flex shrink-0 items-center justify-between gap-3 text-[#16282d] dark:text-slate-200 transition-colors duration-200",
      settings
        ? "mx-4 h-16 border-b border-[#ebe8e1] sm:px-6 dark:border-white/8 print:hidden"
        : "h-14 rounded-2xl mx-3 mt-3 border border-[#e5e2db] dark:border-white/10 bg-[#f6f3ec]/80 dark:bg-slate-900/60 backdrop-blur-xl shadow-sm px-4 lg:px-6",
    )}>
      <div className="flex min-w-0 items-center gap-2">
        {/* Hamburger — mobile only. 44×44 hit target per Apple HIG. */}
        <button
          type="button"
          onClick={onOpenSidebar}
          aria-label="Open menu"
          className="flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        {settings ? (
          <Suspense fallback={<span>{title}</span>}>
            <SettingsBreadcrumb />
          </Suspense>
        ) : <h1 className="truncate text-base font-semibold text-foreground sm:text-lg">
          {title}
        </h1>}
      </div>

      <div className="flex items-center gap-1 sm:gap-2">
        <ModeToggle />

        <DropdownMenu>
        <DropdownMenuTrigger
          className="flex items-center gap-2 rounded-md px-1 py-1 transition-colors hover:bg-muted/70 focus:bg-muted/70 focus:outline-none data-popup-open:bg-muted/70 sm:gap-3 sm:pl-1 sm:pr-3"
          aria-label="Open account menu"
        >
          <Avatar className={settings ? "size-9" : "size-8"}>
            {profile?.avatar_url ? (
              <AvatarImage
                src={profile.avatar_url}
                alt={profile.full_name ?? "Avatar"}
              />
            ) : null}
            <AvatarFallback className={settings ? "bg-[#dff5ec] text-base font-bold text-[#00785b]" : "bg-primary/10 text-sm font-medium text-primary"}>
              {initial}
            </AvatarFallback>
          </Avatar>
          <span className="hidden max-w-36 truncate text-sm font-medium text-foreground sm:inline">
            {displayName ?? "User"}
          </span>
          {settings && <ChevronDown className="hidden size-4 sm:block" />}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={6}
          className="min-w-56 bg-popover text-popover-foreground ring-border"
        >
          <div className="px-2 py-1.5">
            <p className="truncate text-sm font-medium text-foreground">
              {displayName ?? "User"}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {profile?.email ?? ""}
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
            {settings ? "Profil Saya" : "Profile"}
          </DropdownMenuItem>
          <DropdownMenuItem
            render={
              <Link
                href="/settings?tab=whatsapp"
                className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
              />
            }
          >
            <SettingsIcon className="size-4" />
            {settings ? "WhatsApp" : "Settings"}
          </DropdownMenuItem>
          <DropdownMenuSeparator className="bg-border" />
          <DropdownMenuItem
            onClick={signOut}
            className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
          >
            <LogOut className="size-4" />
            {settings ? "Keluar" : "Sign out"}
          </DropdownMenuItem>
        </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
