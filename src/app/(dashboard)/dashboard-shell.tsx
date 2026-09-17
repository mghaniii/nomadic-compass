"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";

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

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <p className="text-sm text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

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
      className="flex h-screen overflow-hidden bg-[#fcf9f2] text-[#1c1c17]"
    >
      <Sidebar
        open={sidebarOpen}
        onClose={closeSidebar}
        compact={isCompactNav}
      />
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* On /dashboard, /learning-paths, /inbox, and /pipelines, custom page layout handles header cleanly */}
        {!hideGlobalHeader && <Header onOpenSidebar={() => setSidebarOpen(true)} />}
        <main
          className={cn(
            "flex-1 overflow-y-auto no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden bg-[#fcf9f2]",
            pathname === "/inbox"
              ? "p-0 overflow-hidden h-full"
              : isCompactNav
                ? "p-4 sm:p-5 lg:px-6 xl:px-8"
                : "p-4 sm:p-6",
          )}
        >
          {children}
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
