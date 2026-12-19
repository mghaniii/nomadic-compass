'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/use-auth';
import { useTotalUnread } from '@/hooks/use-total-unread';
import {
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Crown,
  Layers,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Route,
  Settings,
  Shield,
  User,
  UserCog,
  UsersRound,
  X,
} from 'lucide-react';
import { ModeToggle } from '@/components/layout/mode-toggle';
import type { AccountRole } from '@/lib/auth/roles';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const ROLE_CHIP: Record<
  AccountRole,
  { icon: typeof Crown; label: string; className: string }
> = {
  owner: {
    icon: Crown,
    label: 'Owner',
    className:
      'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  admin: {
    icon: Shield,
    label: 'Admin',
    className:
      'border-primary/40 bg-primary/10 text-primary dark:text-[#52b788]',
  },
  agent: {
    icon: UserCog,
    label: 'Agent',
    className: 'border-border bg-muted text-foreground dark:text-slate-300',
  },
  viewer: {
    icon: User,
    label: 'Viewer',
    className:
      'border-border bg-card text-muted-foreground dark:text-slate-400',
  },
};

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  beta?: boolean;
}

const navItems: NavItem[] = [
  { href: '/dashboard', label: 'The Horizon', icon: LayoutDashboard },
  { href: '/learning-paths', label: 'Peta Langkah Belajar', icon: Route },
  { href: '/inbox', label: 'Dialog Sokratis', icon: MessageSquare },
  { href: '/pipelines', label: 'Papan Aksi Nyata', icon: Layers },
];

const bottomNavItems = [
  { href: '/settings', label: 'Ritme & Preferensi', icon: Settings },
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
    !profileLoading && !!account?.name && account.name !== profile?.full_name;

  useEffect(() => {
    onClose?.();
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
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
          'fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity duration-300 lg:hidden',
          open
            ? 'pointer-events-auto opacity-100'
            : 'pointer-events-none opacity-0'
        )}
      />

      {/* Full-height Docked Sidebar Rail */}
      <aside
        className={cn(
          'fixed z-50 flex flex-col justify-between',
          // Light theme
          'bg-[#f6f3ec] text-[#16282d] border-r border-[#e5e2db]',
          // Dark theme matching sleek deep teal rail
          'dark:bg-[#0d191b] dark:text-[#c7d3d1] dark:border-white/[0.08]',
          'transition-all duration-300 ease-in-out will-change-transform',
          // Desktop: permanent full-height docked rail
          'lg:top-0 lg:bottom-0 lg:left-0 lg:translate-x-0 lg:rounded-none',
          collapsed ? 'lg:w-20 lg:px-2.5 lg:py-4' : 'lg:w-60 lg:px-3 lg:py-5',
          // Mobile (< lg): off-screen slide-in drawer
          'max-lg:top-0 max-lg:bottom-0 max-lg:left-0 max-lg:w-[calc(100vw-3rem)] max-lg:max-w-[270px] max-lg:px-3 max-lg:py-4 max-lg:shadow-2xl',
          open ? 'max-lg:translate-x-0' : 'max-lg:-translate-x-full'
        )}
        aria-label="Primary"
      >
        {/* Logo row + Collapse toggle */}
        <div
          className={cn(
            'flex shrink-0 items-center pb-3',
            collapsed
              ? 'justify-between lg:flex-col lg:gap-2'
              : 'justify-between'
          )}
        >
          <Link
            href="/dashboard"
            className={cn(
              'group flex items-center gap-3',
              collapsed && 'lg:justify-center'
            )}
            title="Nomadic Compass: The Horizon"
            onClick={onClose}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#2d6a4f]/20 bg-[#1b4332] shadow-xs transition-all group-hover:brightness-110 dark:border-[#52b788]/30 dark:bg-[#16362c]">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-4.5 w-4.5 stroke-[#95d5b2] transition-colors"
                role="img"
                aria-label="Nomadic Compass L1"
              >
                <path
                  id="open-ring"
                  d="M11.216 3.034 A9 9 0 1 0 20.966 12.784"
                  strokeWidth="2"
                />
                <path
                  id="direction-needle"
                  d="M8 16 L10 9 L20 4 L15 14 Z"
                  strokeWidth="1.8"
                  fill="none"
                />
              </svg>
            </div>
            <div
              className={cn('flex min-w-0 flex-col', collapsed && 'lg:hidden')}
            >
              <span className="text-sm leading-none font-bold tracking-tight text-[#16282d] transition-colors group-hover:text-[#2d6a4f] dark:text-slate-100 dark:group-hover:text-emerald-300">
                Nomadic Compass
              </span>
              <span className="mt-1 text-[10px] font-medium tracking-wider text-[#2d6a4f] uppercase dark:text-emerald-400">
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
                aria-label={collapsed ? 'Lebarkan menu' : 'Ciutkan menu'}
                title={
                  collapsed
                    ? 'Lebarkan menu (Tampilkan teks)'
                    : 'Ciutkan menu (Hanya ikon)'
                }
                className="hidden h-8 w-8 items-center justify-center rounded-xl text-[#424849] transition-colors hover:bg-[#ebe8e1] hover:text-[#16282d] lg:flex dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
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
              className="flex h-8 w-8 items-center justify-center rounded-xl text-[#424849] transition-colors hover:bg-[#ebe8e1] hover:text-[#16282d] lg:hidden dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Main navigation */}
        <nav className="no-scrollbar flex-1 [scrollbar-width:none] overflow-y-auto py-3 [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          <ul className="flex flex-col gap-1">
            {navItems.map((item) => {
              const isActive =
                pathname === item.href ||
                (item.href !== '/dashboard' && pathname.startsWith(item.href));

              const showUnreadDot =
                item.href === '/inbox' && totalUnread > 0 && !isActive;

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    title={item.label}
                    onClick={onClose}
                    className={cn(
                      'group relative flex items-center rounded-xl border text-[13px] font-medium transition-all duration-150',
                      collapsed
                        ? 'gap-3 px-3 py-2.5 lg:mx-auto lg:h-11 lg:w-11 lg:justify-center lg:px-0'
                        : 'gap-3 px-3 py-2.5',
                      isActive
                        ? 'border-[#2d6a4f]/25 bg-[#cbead9] font-semibold text-[#1d543c] dark:border-[#52b788]/40 dark:bg-[#183430] dark:text-[#d8f3e5]'
                        : 'border-transparent text-[#424849] hover:bg-[#ebe8e1] hover:text-[#16282d] dark:text-[#a3b5b2] dark:hover:bg-white/10 dark:hover:text-white'
                    )}
                  >
                    <item.icon
                      className={cn(
                        'h-4 w-4 shrink-0',
                        isActive && 'text-[#2d6a4f] dark:text-[#95d5b2]'
                      )}
                    />
                    <span
                      className={cn(
                        'flex-1 truncate',
                        collapsed && 'lg:hidden'
                      )}
                    >
                      {item.label}
                    </span>
                    {isActive && !collapsed && (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#2d6a4f] dark:text-[#95d5b2]" />
                    )}
                    {item.beta && !collapsed && (
                      <span
                        aria-label="Beta feature"
                        className="rounded-full border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-amber-700 uppercase dark:border-amber-400/40 dark:bg-amber-400/10 dark:text-amber-300"
                      >
                        Beta
                      </span>
                    )}
                    {showUnreadDot && (
                      <span
                        aria-label={`${totalUnread} unread messages`}
                        className={cn(
                          'h-2 w-2 rounded-full bg-[#2d6a4f] shadow-xs ring-2 ring-white dark:bg-emerald-400 dark:ring-slate-900',
                          collapsed && 'absolute top-1.5 right-1.5'
                        )}
                      />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Settings — pinned at bottom, separated from main nav by thin border */}
        <div className="shrink-0 border-t border-[#e5e2db] pt-3 pb-2 dark:border-white/[0.08]">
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
                      'group relative flex items-center rounded-xl border text-[13px] font-medium transition-all duration-150',
                      collapsed
                        ? 'gap-3 px-3 py-2.5 lg:mx-auto lg:h-11 lg:w-11 lg:justify-center lg:px-0'
                        : 'gap-3 px-3 py-2.5',
                      isActive
                        ? 'border-[#2d6a4f]/25 bg-[#cbead9] font-semibold text-[#1d543c] dark:border-[#52b788]/40 dark:bg-[#183430] dark:text-[#d8f3e5]'
                        : 'border-transparent text-[#424849] hover:bg-[#ebe8e1] hover:text-[#16282d] dark:text-[#a3b5b2] dark:hover:bg-white/10 dark:hover:text-white'
                    )}
                  >
                    <item.icon
                      className={cn(
                        'h-4 w-4 shrink-0',
                        isActive && 'text-[#2d6a4f] dark:text-[#95d5b2]'
                      )}
                    />
                    <span
                      className={cn(
                        'flex-1 truncate',
                        collapsed && 'lg:hidden'
                      )}
                    >
                      {item.label}
                    </span>
                    {isActive && !collapsed && (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#2d6a4f] dark:text-[#95d5b2]" />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        {/* User section & Mode toggle */}
        <div
          className={cn(
            'flex shrink-0 flex-col gap-2 pt-3',
            collapsed && 'lg:items-center'
          )}
        >
          {/* Quick Mode Toggle Bar in Sidebar */}
          <div
            className={cn(
              'flex items-center justify-between',
              collapsed ? 'px-0 py-1 lg:justify-center' : 'px-2 py-1'
            )}
          >
            <span
              className={cn(
                'text-[11px] font-medium text-[#424849] dark:text-slate-400',
                collapsed && 'lg:hidden'
              )}
            >
              Mode Tampilan
            </span>
            <ModeToggle className="h-8 w-8 rounded-xl border border-[#16282d]/10 bg-[#ebe8e1] text-[#16282d] transition-colors hover:bg-[#e5e2db] dark:border-white/10 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20" />
          </div>

          {showAccountStrip && account?.name && !collapsed ? (
            <div className="flex items-center gap-2 px-2 py-1 text-xs text-[#424849] dark:text-slate-400">
              <UsersRound className="size-3.5 shrink-0 text-[#2d6a4f] dark:text-emerald-400" />
              <span className="truncate text-[11px]" title={account.name}>
                {account.name}
              </span>
              {accountRole
                ? (() => {
                    const meta = ROLE_CHIP[accountRole];
                    const Icon = meta.icon;
                    return (
                      <span
                        className={`ml-auto inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-medium tracking-wider uppercase ${meta.className}`}
                      >
                        <Icon className="size-2.5" />
                        {meta.label}
                      </span>
                    );
                  })()
                : null}
            </div>
          ) : null}

          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                'flex w-full items-center gap-3 rounded-2xl text-left transition-colors hover:bg-[#ebe8e1]/60 focus:outline-none dark:hover:bg-white/10',
                collapsed ? 'px-2 py-2 lg:justify-center lg:p-0' : 'px-2 py-2'
              )}
            >
              <Avatar className="size-8 shrink-0 ring-1 ring-[#16282d]/10 dark:ring-white/20">
                {profile?.avatar_url ? (
                  <AvatarImage
                    src={profile.avatar_url}
                    alt={profile.full_name ?? 'Avatar'}
                  />
                ) : null}
                <AvatarFallback className="bg-[#16282d] text-xs font-semibold text-white dark:bg-emerald-950 dark:text-emerald-300">
                  {(
                    profile?.full_name?.charAt(0) ||
                    (!profile?.email?.startsWith('anon-')
                      ? profile?.email?.charAt(0)
                      : '') ||
                    'P'
                  ).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className={cn('min-w-0 flex-1', collapsed && 'lg:hidden')}>
                <p className="truncate text-xs font-semibold text-[#16282d] dark:text-slate-200">
                  {profile?.full_name?.trim() || 'Pembelajar Mandiri'}
                </p>
                <p className="truncate text-[10px] text-[#424849] dark:text-slate-400">
                  {!profile?.email ||
                  profile.email.startsWith('anon-') ||
                  profile.email.startsWith('anon@') ||
                  profile.email.endsWith('@nomadic-compass.internal')
                    ? 'Sesi Mandiri'
                    : profile.email}
                </p>
              </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              side="top"
              sideOffset={8}
              className="min-w-56 rounded-2xl border-[#e5e2db] bg-[#fcf9f2] text-[#16282d] shadow-2xl ring-0 backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/95 dark:text-slate-200"
            >
              <DropdownMenuItem
                render={
                  <Link
                    href="/settings?tab=profile"
                    onClick={onClose}
                    className="text-[#16282d] hover:text-black focus:bg-black/5 dark:text-slate-200 dark:hover:text-white dark:focus:bg-white/10"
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
                    className="text-[#16282d] hover:text-black focus:bg-black/5 dark:text-slate-200 dark:hover:text-white dark:focus:bg-white/10"
                  />
                }
              >
                <Settings className="size-4 text-[#424849] dark:text-slate-400" />
                Settings
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-[#e5e2db] dark:bg-white/10" />
              <DropdownMenuItem
                onClick={signOut}
                className="text-rose-600 hover:text-rose-700 focus:bg-rose-500/10 dark:text-rose-400 dark:hover:text-rose-300 dark:focus:bg-rose-500/20"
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
