export default function InboxLoading() {
  return (
    <div className="flex h-full w-full items-center justify-center bg-[#fcf9f2] dark:bg-[#0c1416]">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#2d6a4f] border-t-transparent dark:border-[#52b788]" />
        <p className="text-sm font-medium text-[#16282d]/70 dark:text-[#8ea5a0]">
          Memuat ruang dialog...
        </p>
      </div>
    </div>
  );
}
