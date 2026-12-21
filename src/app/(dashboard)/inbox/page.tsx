import { SocraticDialogView } from "@/components/inbox/socratic-dialog-view";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default function InboxPage() {
  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#fcf9f2] dark:bg-[#0c1416] transition-colors duration-200">
      <SocraticDialogView />
    </div>
  );
}