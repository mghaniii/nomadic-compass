"use client";

import { memo } from "react";

interface FooterNoteProps {
  hermesStatusLabel?: string;
  telemetryLabel?: string;
}

export const HorizonFooterNote = memo(function HorizonFooterNote({
  hermesStatusLabel,
  telemetryLabel = "Stabil",
}: FooterNoteProps) {
  const bridgeLabel = hermesStatusLabel || "Aktif";

  return (
    <footer className="flex flex-col gap-2 py-6 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-[12px] font-normal text-[#64748B]">
        © 2025 Nomadic Compass • Sistem Pendamping Belajar Mandiri Berlandaskan Tri-Nga.
      </p>
      <p className="flex items-center gap-4 text-[12px] font-normal text-[#64748B]">
        <span>Telemetry: {telemetryLabel}</span>
        <span className="text-[#64748B]">•</span>
        <span>WhatsApp Bridge: {bridgeLabel}</span>
      </p>
    </footer>
  );
});
