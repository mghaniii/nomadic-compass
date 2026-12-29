"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { CircadianTimerProvider } from "@/contexts/circadian-timer-context";

// Auth-gated dashboard shell. Extracted from the layout so the layout
// itself can stay a server component and export metadata (noindex) —
// client components can't export Next's metadata object.

function DashboardShellInner({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  // Sidebar drawer state — only used on mobile. On lg+ the sidebar is
  // always visible and this stays at `false` (ignored by the component).
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  // Desktop sidebar collapsed (icon-only) state with localStorage persistence
  const [isCollapsed, setIsCollapsed] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("wacrm:sidebar:collapsed");
      if (saved !== null) {
        setIsCollapsed(saved === "true");
      }
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, []);

  const handleToggleCollapse = useCallback(() => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("wacrm:sidebar:collapsed", String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!loading && !user) {
      router.push("/login");
    }
  }, [user, loading, router]);

  useEffect(() => {
    const handleOpen = () => setSidebarOpen(true);
    window.addEventListener("open-sidebar", handleOpen);
    return () => window.removeEventListener("open-sidebar", handleOpen);
  }, []);

  // Auth gate: the shell (sidebar, header, background) always renders so the
  // persistent layout survives a hard load — the saccadic-masking property
  // the app depends on. Only the content area waits for the session: page
  // content is never mounted before the user is confirmed.
  const isContentLoaded = !loading && !!user;

  const isCompactNav =
    pathname === "/dashboard" ||
    pathname === "/learning-paths" ||
    pathname === "/inbox" ||
    pathname === "/pipelines";
  const hideGlobalHeader =
    pathname === "/dashboard" ||
    pathname === "/learning-paths" ||
    pathname === "/inbox" ||
    pathname === "/pipelines";

  return (
    <div
      className="flex h-screen overflow-hidden bg-[#fcf9f2] dark:bg-[#0c1416] text-[#1c1c17] dark:text-[#e5ede9] transition-colors duration-200"
    >
      <Sidebar
        open={sidebarOpen}
        onClose={closeSidebar}
        compact={isCompactNav}
        collapsed={isCollapsed}
        onToggleCollapse={handleToggleCollapse}
      />
      <div
        className={cn(
          "flex flex-1 flex-col overflow-hidden transition-all duration-300 ease-in-out",
          isCollapsed ? "lg:pl-[6.5rem]" : "lg:pl-[17rem]"
        )}
      >
        {/* On /dashboard, /learning-paths, /inbox, and /pipelines, custom page layout handles header cleanly */}
        {!hideGlobalHeader && <Header onOpenSidebar={() => setSidebarOpen(true)} />}
        <main
          className={cn(
            "flex-1 overflow-y-auto no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden bg-[#fcf9f2] dark:bg-[#0c1416] text-[#1c1c17] dark:text-[#e5ede9]",
            pathname === "/inbox"
              ? "p-0 overflow-hidden h-full"
              : isCompactNav
                ? "p-4 sm:p-5 lg:px-6 xl:px-8"
                : "p-4 sm:p-6",
          )}
        >
          {isContentLoaded ? (
            <CircadianTimerProvider>{children}</CircadianTimerProvider>
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <div className="flex flex-col items-center gap-3">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#2d6a4f] dark:border-[#52b788] border-t-transparent" />
                <p className="text-sm font-medium text-[#16282d]/70 dark:text-[#8ea5a0]">
                  Memuat...
                </p>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <DashboardShellInner>{children}</DashboardShellInner>
    </AuthProvider>
  );
}
