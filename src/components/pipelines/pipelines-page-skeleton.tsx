/**
 * Kerangka pemuatan (skeleton) untuk rute /pipelines.
 *
 * Dipakai oleh `loading.tsx` (saat navigasi ke rute) dan sebagai fallback
 * `<Suspense>` di dalam halaman. Tujuannya agar pengguna langsung melihat
 * struktur halaman dan tidak merasa aplikasi "lambat" atau kosong.
 */

function WorkspaceSkeletonBars() {
  return (
    <div aria-hidden="true" className="flex w-full flex-col gap-6">
      <div className="h-16 w-full animate-pulse rounded-2xl bg-[#e5e2db]/50 dark:bg-white/10" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-7">
          <div className="h-64 animate-pulse rounded-2xl bg-[#e5e2db]/40 dark:bg-white/10" />
          <div className="h-80 animate-pulse rounded-2xl bg-[#e5e2db]/40 dark:bg-white/10" />
        </div>
        <div className="flex flex-col gap-6 lg:col-span-5">
          <div className="h-44 animate-pulse rounded-2xl bg-[#e5e2db]/40 dark:bg-white/10" />
          <div className="h-96 animate-pulse rounded-2xl bg-[#e5e2db]/40 dark:bg-white/10" />
        </div>
      </div>
    </div>
  );
}

/** Fallback Suspense di dalam halaman /pipelines (header sudah tampil). */
export function PipelinesWorkspaceSkeleton() {
  return (
    <div role="status" aria-live="polite" className="flex w-full flex-col">
      <span className="sr-only">Memuat Papan Aksi Nyata...</span>
      <WorkspaceSkeletonBars />
    </div>
  );
}

/** Skeleton penuh untuk `src/app/(dashboard)/pipelines/loading.tsx`. */
export function PipelinesPageSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto flex w-full max-w-7xl flex-col gap-4 pt-1 pb-12 text-[#16282d] sm:pt-2 dark:text-[#edf5f3]"
    >
      <span className="sr-only">Memuat Papan Aksi Nyata...</span>

      <div aria-hidden="true" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="h-4 w-44 animate-pulse rounded-md bg-[#e5e2db]/60 dark:bg-white/10" />
          <div className="h-8 w-28 animate-pulse rounded-lg bg-[#e5e2db]/60 dark:bg-white/10" />
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="h-9 w-56 animate-pulse rounded-lg bg-[#e5e2db]/60 dark:bg-white/10" />
          <div className="h-6 w-28 animate-pulse rounded-full bg-[#e5e2db]/60 dark:bg-white/10" />
        </div>
        <div className="h-4 w-full max-w-xl animate-pulse rounded-md bg-[#e5e2db]/50 dark:bg-white/10" />
      </div>

      <div
        aria-hidden="true"
        className="flex items-center gap-1 border-b border-[#dce4df] dark:border-[#233235]"
      >
        <div className="h-9 w-44 animate-pulse rounded-t-md bg-[#e5e2db]/50 dark:bg-white/10" />
        <div className="h-9 w-52 animate-pulse rounded-t-md bg-[#e5e2db]/50 dark:bg-white/10" />
      </div>

      <WorkspaceSkeletonBars />
    </div>
  );
}
