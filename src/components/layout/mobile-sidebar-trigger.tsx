'use client';

import { Menu } from 'lucide-react';

export function MobileSidebarTrigger() {
  return (
    <button
      type="button"
      onClick={() => {
        window.dispatchEvent(new CustomEvent('open-sidebar'));
      }}
      aria-label="Buka navigasi"
      className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#e5e2db] bg-white text-[#424849] hover:bg-[#f6f3ec] active:bg-[#e5e2db] lg:hidden shrink-0 shadow-2xs cursor-pointer"
    >
      <Menu className="h-4 w-4" />
    </button>
  );
}
