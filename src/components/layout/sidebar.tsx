"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { useTotalUnread } from "@/hooks/use-total-unread";
import {
  Compass,
  Crown,
  GitBranch,
  Layers,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Radio,
  Route,
  Settings,
  Shield,
  User,
  UserCog,
  Users,
  UsersRound,
  Workflow,
  X,
  Zap,
} from "lucide-react";
import type { AccountRole } from "@/lib/auth/roles";

// Per-role chip metadata used in the sidebar's account strip + the
// Members tab roster. Keeping this near both consumers in a single
// place avoids drift between the two surfaces — when a designer
// wants to recolour "agent" rows, this is the one diff.
const ROLE_CHIP: Record<
  AccountRole,
  { icon: typeof Crown; label: string; className: string }
> = {
  owner: {
    icon: Crown,
    label: "Owner",
    // Amber: scarce, immutable, "the boss" — gets visual emphasis.
    className:
      "border-amber-500/40 bg-amber-500/10 text-amber-300",
  },
  admin: {
    icon: Shield,
    label: "Admin",
    // Primary-tinted: significant but not as scarce as owner.
    className:
      "border-primary/40 bg-primary/10 text-primary",
  },
  agent: {
    icon: UserCog,
    label: "Agent",
    // Neutral slate: the operational default.
    className:
      "border-border bg-muted text-foreground",
  },
  viewer: {
    icon: User,
    label: "Viewer",
    // Muted slate: read-only role; visually quieter than agent.
    className:
      "border-border bg-card text-muted-foreground",
  },
};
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

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  /**
   * When true, the nav row renders a small "Beta" chip after the label.
   * Purely informational — doesn't affect routing or access.
   */
  beta?: boolean;
}

const navItems: NavItem[] = [
  { href: "/dashboard", label: "The Horizon", icon: LayoutDashboard },
  { href: "/learning-paths", label: "Peta Langkah Belajar", icon: Route },
  { href: "/inbox", label: "Dialog Sokratis", icon: MessageSquare },
  { href: "/pipelines", label: "Papan Aksi Nyata", icon: Layers },
  { href: "/contacts", label: "Jejaring Belajar", icon: Users },
  { href: "/broadcasts", label: "Spaced Broadcast", icon: Radio },
  { href: "/automations", label: "Otomasi Belajar", icon: Zap },
  { href: "/flows", label: "Alur Materi", icon: Workflow, beta: true },
];

const bottomNavItems = [
  { href: "/settings", label: "Ritme & Preferensi", icon: Settings },
];

interface SidebarProps {
  /** Controlled on mobile by the Header's hamburger button. Ignored on lg+. */
  open?: boolean;
  onClose?: () => void;
  /** When true, renders a sleek 80px (w-20) icon rail on desktop (The Horizon Bento Grid design) */
  compact?: boolean;
}

export function Sidebar({ open = false, onClose, compact = false }: SidebarProps) {
  const pathname = usePathname();
  const { profile, profileLoading, account, accountRole, signOut } = useAuth();
  const totalUnread = useTotalUnread();
  // Only surface the account-name strip when it actually carries
  // information. A solo user's personal account is named after them
  // (the 017 signup trigger seeds it from `full_name`), so showing it
  // here would just duplicate the user name in the footer below. Once
  // the account is renamed or the user joins a shared account, the
  // name diverges and the strip becomes meaningful — that's the signal
  // we gate on. Wait for the profile fetch to settle first, otherwise
  // the strip flashes in once the row resolves (a layout jump).
  const showAccountStrip =
    !profileLoading &&
    !!account?.name &&
    account.name !== profile?.full_name;

  // Close the drawer when route changes — users opened it to navigate,
  // so once they pick a destination the drawer should get out of the way.
  useEffect(() => {
    onClose?.();
    // Only pathname drives this — onClose identity doesn't need to re-run it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Lock body scroll and allow Escape to close while the drawer is open on
  // mobile. No-ops on desktop because the sidebar isn't positioned there.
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
      {/* Backdrop — only exists on mobile and only when open. Clicking
          it closes the drawer. Hidden from lg+ since the sidebar is
          part of the main flex row there. */}
      <button
        type="button"
        aria-label="Close menu"
        onClick={onClose}
        className={cn(
          "fixed inset-0 z-30 bg-background/70 backdrop-blur-sm transition-opacity lg:hidden",
          open
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0",
        )}
      />

      <aside
        className={cn(
          // Mobile: fixed drawer that slides in from the left.
          "fixed inset-y-0 left-0 z-40 flex h-full flex-col border-r border-[#16282d]/08 bg-[#fcf9f2]",
          "transition-transform duration-200 ease-out will-change-transform",
          open ? "translate-x-0" : "-translate-x-full",
          // Desktop: static, always visible — 80px (w-20) when compact, or 240px (w-60) when full
          compact
            ? "w-64 lg:static lg:z-0 lg:w-20 lg:translate-x-0 lg:transition-none"
            : "w-64 lg:static lg:z-0 lg:w-60 lg:translate-x-0 lg:transition-none",
        )}
        aria-label="Primary"
      >
        {/* Logo row */}
        <div
          className={cn(
            "flex h-16 shrink-0 items-center border-b border-[#16282d]/08 px-4",
            compact ? "lg:justify-center lg:px-0" : "justify-between",
          )}
        >
          <Link
            href="/dashboard"
            className="flex items-center gap-3"
            title="Nomadic Compass: The Horizon"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#16282d] text-white shadow-xs hover:bg-[#203a42] transition-colors">
              <Compass className="h-5 w-5 text-[#cbead9]" />
            </div>
            <div className={cn("flex flex-col", compact && "lg:hidden")}>
              <span className="text-sm font-bold text-[#16282d] tracking-tight leading-none">
                Nomadic Compass
              </span>
              <span className="text-[10px] text-[#2d6a4f] font-medium mt-1 uppercase tracking-wider">
                Heutagogy Center
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Main navigation */}
        <nav
          className={cn(
            "flex-1 overflow-y-auto no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden",
            compact ? "py-4 px-2 lg:px-0 flex flex-col items-center" : "py-4 px-3"
          )}
        >
          <ul className={cn("flex flex-col gap-1.5", compact && "lg:w-full lg:items-center")}>
            {navItems.map((item) => {
              const isActive =
                pathname === item.href ||
                (item.href !== "/dashboard" && pathname.startsWith(item.href));

              const showUnreadDot =
                item.href === "/inbox" && totalUnread > 0 && !isActive;

              return (
                <li key={item.href} className={cn(compact && "lg:flex lg:justify-center")}>
                  <Link
                    href={item.href}
                    title={item.label}
                    className={cn(
                      "flex items-center rounded-xl transition-all duration-150 relative group",
                      compact
                        ? "gap-3 px-3 py-2.5 lg:h-11 lg:w-11 lg:justify-center lg:p-0"
                        : "gap-3 px-3 py-2.5 lg:py-2",
                      isActive
                        ? "bg-[#cbead9] text-[#2d6a4f] font-semibold shadow-xs"
                        : "text-[#424849] hover:bg-[#ebe8e1] hover:text-[#16282d]",
                    )}
                  >
                    <item.icon className="h-5 w-5 shrink-0" />
                    <span className={cn("text-xs font-medium flex-1", compact && "lg:hidden")}>
                      {item.label}
                    </span>
                    {item.beta && (
                      <span
                        aria-label="Beta feature"
                        className={cn(
                          "rounded-full border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-amber-700",
                          compact && "lg:hidden",
                        )}
                      >
                        Beta
                      </span>
                    )}
                    {showUnreadDot && (
                      <span
                        aria-label={`${totalUnread} unread conversation${totalUnread === 1 ? "" : "s"}`}
                        className="relative flex h-2 w-2 shrink-0"
                      >
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>

          <div
            className={cn(
              "my-3 border-t border-[#16282d]/08",
              compact ? "lg:w-8 lg:mx-auto" : "w-full"
            )}
          />

          <ul className={cn("flex flex-col gap-1.5", compact && "lg:w-full lg:items-center")}>
            {bottomNavItems.map((item) => {
              const isActive = pathname.startsWith(item.href);
              return (
                <li key={item.href} className={cn(compact && "lg:flex lg:justify-center")}>
                  <Link
                    href={item.href}
                    title={item.label}
                    className={cn(
                      "flex items-center rounded-xl transition-all duration-150",
                      compact
                        ? "gap-3 px-3 py-2.5 lg:h-11 lg:w-11 lg:justify-center lg:p-0"
                        : "gap-3 px-3 py-2.5 lg:py-2",
                      isActive
                        ? "bg-[#cbead9] text-[#2d6a4f] font-semibold shadow-xs"
                        : "text-[#424849] hover:bg-[#ebe8e1] hover:text-[#16282d]",
                    )}
                  >
                    <item.icon className="h-5 w-5 shrink-0" />
                    <span className={cn("text-xs font-medium", compact && "lg:hidden")}>
                      {item.label}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* User section */}
        <div className={cn("shrink-0 border-t border-[#16282d]/08 p-3", compact && "lg:p-3 lg:flex lg:flex-col lg:items-center")}>
          {!compact && showAccountStrip && account?.name ? (
            <div className="mb-2 flex items-center gap-2 px-3 text-xs text-muted-foreground">
              <UsersRound className="size-3.5 shrink-0" />
              <span className="truncate" title={account.name}>
                {account.name}
              </span>
              {accountRole ? (
                (() => {
                  const meta = ROLE_CHIP[accountRole];
                  const Icon = meta.icon;
                  return (
                    <span
                      className={`ml-auto inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${meta.className}`}
                    >
                      <Icon className="size-3" />
                      {meta.label}
                    </span>
                  );
                })()
              ) : null}
            </div>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger className={cn("flex w-full items-center rounded-xl text-left transition-colors hover:bg-[#ebe8e1]/60 focus:outline-none", compact ? "gap-3 px-3 py-2 lg:h-11 lg:w-11 lg:justify-center lg:p-0" : "gap-3 px-3 py-2")}>
              <Avatar className="size-8 shrink-0">
                {profile?.avatar_url ? (
                  <AvatarImage
                    src={profile.avatar_url}
                    alt={profile.full_name ?? "Avatar"}
                  />
                ) : null}
                <AvatarFallback className="bg-[#16282d] text-xs font-semibold text-white">
                  {(
                    profile?.full_name?.charAt(0) ||
                    (!profile?.email?.startsWith("anon-") ? profile?.email?.charAt(0) : "") ||
                    "P"
                  ).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className={cn("min-w-0 flex-1", compact && "lg:hidden")}>
                <p className="truncate text-xs font-semibold text-[#16282d]">
                  {profile?.full_name?.trim() || "Pembelajar Mandiri"}
                </p>
                <p className="truncate text-[11px] text-stone-500">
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
              sideOffset={6}
              className="min-w-56 bg-popover text-popover-foreground ring-border"
            >
              <DropdownMenuItem
                render={
                  <Link
                    href="/settings?tab=profile"
                    onClick={onClose}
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
                    onClick={onClose}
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
                className="text-popover-foreground focus:bg-accent focus:text-accent-foreground"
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
