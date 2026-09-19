"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { useTotalUnread } from "@/hooks/use-total-unread";
import {
  ChevronsLeft,
  ChevronsRight,
  Compass,
  Crown,
  GitBranch,
  Layers,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Route,
  Settings,
  Shield,
  User,
  UserCog,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { ModeToggle } from "@/components/layout/mode-toggle";
import type { AccountRole } from "@/lib/auth/roles";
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

const ROLE_CHIP: Record<
  AccountRole,
  { icon: typeof Crown; label: string; className: string }
> = {
  owner: {
    icon: Crown,
    label: "Owner",
    className:
      "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  admin: {
    icon: Shield,
    label: "Admin",
    className:
      "border-primary/40 bg-primary/10 text-primary dark:text-[#52b788]",
  },
  agent: {
    icon: UserCog,
    label: "Agent",
    className:
      "border-border bg-muted text-foreground dark:text-slate-300",
  },
  viewer: {
    icon: User,
    label: "Viewer",
    className:
      "border-border bg-card text-muted-foreground dark:text-slate-400",
  },
};

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  beta?: boolean;
}

const navItems: NavItem[] = [
  { href: "/dashboard", label: "The Horizon", icon: LayoutDashboard },
  { href: "/learning-paths", label: "Peta Langkah Belajar", icon: Route },
  { href: "/inbox", label: "Dialog Sokratis", icon: MessageSquare },
  { href: "/pipelines", label: "Papan Aksi Nyata", icon: Layers },
];

const bottomNavItems = [
  { href: "/settings", label: "Ritme & Preferensi", icon: Settings },
];

interface SidebarProps {
  open?: boolean;
  onClose?: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  compact?: boolean;
}

export function Sidebar({
  open = false,
  onClose,
  collapsed = false,
  onToggleCollapse,
}: SidebarProps) {
  const pathname = usePathname();
  const { profile, profileLoading, account, accountRole, signOut } = useAuth();
  const totalUnread = useTotalUnread();

  const showAccountStrip =
    !profileLoading &&
    !!account?.name &&
    account.name !== profile?.full_name;

  useEffect(() => {
    onClose?.();
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  return (
    <>
      {/* Backdrop for mobile drawer */}
      <button
        type="button"
        aria-label="Close menu"
        onClick={onClose}
        className={cn(
          "fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity duration-300 lg:hidden",
          open
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0",
        )}
      />

      {/* Floating Glass Dock */}
      <aside
        className={cn(
          // Floating Glass Dock container
          "fixed z-50 flex flex-col justify-between rounded-3xl",
          // Light theme from design/ (surface-container-low: #f6f3ec, border: #e5e2db, text: #16282d)
          "bg-[#f6f3ec]/90 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)] text-[#16282d]",
          // Dark theme (Obsidian slate glass)
          "dark:bg-slate-900/60 dark:shadow-[0_2px_20px_-4px_rgba(0,0,0,0.5)] dark:text-slate-200",
          "transition-all duration-300 ease-in-out will-change-transform",
          // Desktop: permanent floating dock with dynamic width (w-60 vs w-20)
          "lg:left-4 lg:top-4 lg:bottom-4 lg:translate-x-0",
          collapsed ? "lg:w-20 lg:p-3" : "lg:w-60 lg:p-4",
          // Mobile (< lg): off-screen slide-in floating drawer
          "max-lg:p-4 max-lg:top-3 max-lg:bottom-3 max-lg:left-3 max-lg:w-[calc(100vw-3rem)] max-lg:max-w-[270px] max-lg:rounded-3xl max-lg:bg-[#f6f3ec]/98 dark:max-lg:bg-slate-900/95",
          open ? "max-lg:translate-x-0" : "max-lg:-translate-x-[120%]"
        )}
        aria-label="Primary"
      >
        {/* Logo row + Collapse toggle */}
        <div
          className={cn(
            "flex items-center pb-3 shrink-0",
            collapsed ? "lg:flex-col lg:gap-2 justify-between" : "justify-between"
          )}
        >
          <Link
            href="/dashboard"
            className={cn(
              "flex items-center gap-3 group",
              collapsed && "lg:justify-center"
            )}
            title="Nomadic Compass: The Horizon"
            onClick={onClose}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 shadow-xs group-hover:bg-emerald-500/20 transition-all">
              <Compass className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className={cn("flex flex-col min-w-0", collapsed && "lg:hidden")}>
              <span className="text-sm font-bold text-[#16282d] dark:text-slate-100 tracking-tight leading-none group-hover:text-[#2d6a4f] dark:group-hover:text-emerald-300 transition-colors">
                Nomadic Compass
              </span>
              <span className="text-[10px] text-[#2d6a4f] dark:text-emerald-400 font-medium mt-1 uppercase tracking-wider">
                Heutagogy Center
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-1">
            {/* Desktop collapse/expand toggle button */}
            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label={collapsed ? "Lebarkan menu" : "Ciutkan menu"}
                title={collapsed ? "Lebarkan menu (Tampilkan teks)" : "Ciutkan menu (Hanya ikon)"}
                className="hidden lg:flex h-8 w-8 items-center justify-center rounded-xl text-[#424849] dark:text-slate-400 hover:bg-[#ebe8e1] dark:hover:bg-white/10 hover:text-[#16282d] dark:hover:text-white transition-colors"
              >
                {collapsed ? (
                  <ChevronsRight className="h-4 w-4" />
                ) : (
                  <ChevronsLeft className="h-4 w-4" />
                )}
              </button>
            )}

            {/* Mobile drawer close button */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="flex h-8 w-8 items-center justify-center rounded-xl text-[#424849] dark:text-slate-400 hover:bg-[#ebe8e1] dark:hover:bg-white/10 hover:text-[#16282d] dark:hover:text-white lg:hidden transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Main navigation */}
        <nav className="flex-1 overflow-y-auto no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden py-3">
          <ul className="flex flex-col gap-1">
            {navItems.map((item) => {
              const isActive =
                pathname === item.href ||
                (item.href !== "/dashboard" && pathname.startsWith(item.href));

              const showUnreadDot =
                item.href === "/inbox" && totalUnread > 0 && !isActive;

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    title={item.label}
                    onClick={onClose}
                    className={cn(
                      "flex items-center rounded-2xl transition-all duration-150 relative group text-xs font-medium",
                      collapsed
                        ? "lg:justify-center lg:mx-auto lg:px-0 lg:h-11 lg:w-11 gap-3 px-3 py-2.5"
                        : "gap-3 px-3 py-2.5",
                      isActive
                        ? "bg-[#cbead9] dark:bg-emerald-500/20 text-[#2d6a4f] dark:text-emerald-300 font-semibold shadow-sm"
                        : "text-[#424849] dark:text-slate-300 hover:bg-[#ebe8e1] dark:hover:bg-white/08 hover:text-[#16282d] dark:hover:text-white",
                    )}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span className={cn("flex-1 truncate", collapsed && "lg:hidden")}>
                      {item.label}
                    </span>
                    {item.beta && !collapsed && (
                      <span
                        aria-label="Beta feature"
                        className="rounded-full border border-amber-500/40 dark:border-amber-400/40 bg-amber-500/10 dark:bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300"
                      >
                        Beta
                      </span>
                    )}
                    {showUnreadDot && (
                      <span
                        aria-label={`${totalUnread} unread messages`}
                        className={cn(
                          "h-2 w-2 rounded-full bg-[#2d6a4f] dark:bg-emerald-400 shadow-xs ring-2 ring-white dark:ring-slate-900",
                          collapsed && "absolute top-1.5 right-1.5"
                        )}
                      />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Settings — pinned at bottom, separated from main nav by whitespace */}
        <div className="shrink-0 pb-3">
          <ul className="flex flex-col gap-1">
            {bottomNavItems.map((item) => {
              const isActive = pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    title={item.label}
                    onClick={onClose}
                    className={cn(
                      "flex items-center rounded-2xl transition-all duration-150 relative group text-xs font-medium",
                      collapsed
                        ? "lg:justify-center lg:mx-auto lg:px-0 lg:h-11 lg:w-11 gap-3 px-3 py-2.5"
                        : "gap-3 px-3 py-2.5",
                      isActive
                        ? "bg-[#cbead9] dark:bg-emerald-500/20 text-[#2d6a4f] dark:text-emerald-300 font-semibold shadow-sm"
                        : "text-[#424849] dark:text-slate-300 hover:bg-[#ebe8e1] dark:hover:bg-white/08 hover:text-[#16282d] dark:hover:text-white",
                    )}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span className={cn("flex-1 truncate", collapsed && "lg:hidden")}>
                      {item.label}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        {/* User section & Mode toggle */}
        <div
          className={cn(
            "shrink-0 pt-3 flex flex-col gap-2",
            collapsed && "lg:items-center"
          )}
        >
          {/* Quick Mode Toggle Bar in Sidebar */}
          <div
            className={cn(
              "flex items-center justify-between",
              collapsed ? "lg:justify-center px-0 py-1" : "px-2 py-1"
            )}
          >
            <span
              className={cn(
                "text-[11px] font-medium text-[#424849] dark:text-slate-400",
                collapsed && "lg:hidden"
              )}
            >
              Mode Tampilan
            </span>
            <ModeToggle className="h-8 w-8 rounded-xl bg-[#ebe8e1] dark:bg-white/10 hover:bg-[#e5e2db] dark:hover:bg-white/20 text-[#16282d] dark:text-slate-200 border border-[#16282d]/10 dark:border-white/10 transition-colors" />
          </div>

          {showAccountStrip && account?.name && !collapsed ? (
            <div className="flex items-center gap-2 px-2 py-1 text-xs text-[#424849] dark:text-slate-400">
              <UsersRound className="size-3.5 shrink-0 text-[#2d6a4f] dark:text-emerald-400" />
              <span className="truncate text-[11px]" title={account.name}>
                {account.name}
              </span>
              {accountRole ? (
                (() => {
                  const meta = ROLE_CHIP[accountRole];
                  const Icon = meta.icon;
                  return (
                    <span
                      className={`ml-auto inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider ${meta.className}`}
                    >
                      <Icon className="size-2.5" />
                      {meta.label}
                    </span>
                  );
                })()
              ) : null}
            </div>
          ) : null}

          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                "flex w-full items-center gap-3 rounded-2xl text-left transition-colors hover:bg-[#ebe8e1]/60 dark:hover:bg-white/08 focus:outline-none",
                collapsed ? "lg:justify-center lg:p-0 px-2 py-2" : "px-2 py-2"
              )}
            >
              <Avatar className="size-8 shrink-0 ring-1 ring-[#16282d]/10 dark:ring-white/20">
                {profile?.avatar_url ? (
                  <AvatarImage
                    src={profile.avatar_url}
                    alt={profile.full_name ?? "Avatar"}
                  />
                ) : null}
                <AvatarFallback className="bg-[#16282d] dark:bg-emerald-950 text-white dark:text-emerald-300 text-xs font-semibold">
                  {(
                    profile?.full_name?.charAt(0) ||
                    (!profile?.email?.startsWith("anon-") ? profile?.email?.charAt(0) : "") ||
                    "P"
                  ).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className={cn("min-w-0 flex-1", collapsed && "lg:hidden")}>
                <p className="truncate text-xs font-semibold text-[#16282d] dark:text-slate-200">
                  {profile?.full_name?.trim() || "Pembelajar Mandiri"}
                </p>
                <p className="truncate text-[10px] text-[#424849] dark:text-slate-400">
                  {(!profile?.email ||
                    profile.email.startsWith("anon-") ||
                    profile.email.startsWith("anon@") ||
                    profile.email.endsWith("@nomadic-compass.internal"))
                    ? "Sesi Mandiri"
                    : profile.email}
                </p>
              </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              side="top"
              sideOffset={8}
              className="min-w-56 bg-[#fcf9f2] dark:bg-slate-900/95 backdrop-blur-xl text-[#16282d] dark:text-slate-200 border-[#e5e2db] dark:border-white/10 rounded-2xl shadow-2xl ring-0"
            >
              <DropdownMenuItem
                render={
                  <Link
                    href="/settings?tab=profile"
                    onClick={onClose}
                    className="text-[#16282d] dark:text-slate-200 hover:text-black dark:hover:text-white focus:bg-black/5 dark:focus:bg-white/10"
                  />
                }
              >
                <User className="size-4 text-[#424849] dark:text-slate-400" />
                Profile
              </DropdownMenuItem>
              <DropdownMenuItem
                render={
                  <Link
                    href="/settings?tab=whatsapp"
                    onClick={onClose}
                    className="text-[#16282d] dark:text-slate-200 hover:text-black dark:hover:text-white focus:bg-black/5 dark:focus:bg-white/10"
                  />
                }
              >
                <Settings className="size-4 text-[#424849] dark:text-slate-400" />
                Settings
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-[#e5e2db] dark:bg-white/10" />
              <DropdownMenuItem
                onClick={signOut}
                className="text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 focus:bg-rose-500/10 dark:focus:bg-rose-500/20"
              >
                <LogOut className="size-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>
    </>
  );
}
