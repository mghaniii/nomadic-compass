import { SocraticDialogView } from "@/components/inbox/socratic-dialog-view";

export default function InboxPage() {
  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#fcf9f2] dark:bg-[#0c1416] transition-colors duration-200">
      <SocraticDialogView />
    </div>
  );
}