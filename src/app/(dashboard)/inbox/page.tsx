import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { SocraticDialogView } from "@/components/inbox/socratic-dialog-view";

// DashboardShell menahan mount `{children}` hingga sesi `useAuth()` terkonfirmasi,
// sehingga validasi instant navigation Next.js melihat segmen ini sebagai dropped.
// `<Suspense>` dan `await connection()` tetap berjalan normal.
export const instant = false;

export const metadata: Metadata = {
  title: "Ruang Dialog Sokratis | Nomadic Compass",
  description:
    "Ruang dialog Sokratis dan obrolan web untuk mendalami materi kurikulum bersama AI Pamong.",
};

interface InboxPageProps {
  searchParams?: Promise<{
    topicId?: string;
    refContext?: string;
    openQuiz?: string;
    mode?: string;
  }>;
}

export default function InboxPage({ searchParams }: InboxPageProps) {
  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#fcf9f2] transition-colors duration-200 dark:bg-[#0c1416]">
      <Suspense fallback={<InboxLoading />}>
        <InboxWithParams searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function InboxWithParams({ searchParams }: InboxPageProps) {
  await connection();
  const params = searchParams ? await searchParams : {};

  return (
    <SocraticDialogView
      initialTopicId={params?.topicId}
      initialRefContext={params?.refContext}
      initialOpenQuiz={params?.openQuiz === "1"}
      initialQuizMode={params?.mode === "active-recall" ? "active-recall" : "zen"}
    />
  );
}

function InboxLoading() {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#2d6a4f] border-t-transparent dark:border-[#52b788]" />
        <p className="text-sm font-medium text-[#16282d]/70 dark:text-[#8ea5a0]">
          Memuat ruang dialog...
        </p>
      </div>
    </div>
  );
}
