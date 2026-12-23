"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

export default function InboxError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[Inbox Error]", error);
  }, [error]);

  return (
    <div className="flex h-full w-full items-center justify-center bg-[#fcf9f2] px-4 dark:bg-[#0c1416]">
      <div className="flex max-w-sm flex-col items-center gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/10 p-6 text-center">
        <AlertTriangle className="h-6 w-6 text-amber-600" />
        <h2 className="text-sm font-bold text-[#16282d] dark:text-[#e5ede9]">
          Gagal memuat ruang dialog
        </h2>
        <p className="text-xs leading-relaxed text-[#16282d]/70 dark:text-[#8ea5a0]">
          Terjadi kendala saat menampilkan halaman ini. Coba muat ulang ruang
          dialog.
        </p>
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#16282d] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#2d6a4f] dark:bg-[#2d6a4f] dark:hover:bg-[#388e68]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Coba Lagi</span>
        </button>
      </div>
    </div>
  );
}
