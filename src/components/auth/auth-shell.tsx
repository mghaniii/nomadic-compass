'use client';

import React, { ReactNode } from 'react';
import Link from 'next/link';
import { Compass, ShieldCheck, ArrowLeft, Lock } from 'lucide-react';

interface AuthShellProps {
  children: ReactNode;
  title: string;
  description: string;
  icon?: ReactNode;
  backLink?: string;
  backText?: string;
}

export function AuthShell({
  children,
  title,
  description,
  icon,
  backLink = '/login',
  backText = 'Kembali ke Masuk',
}: AuthShellProps) {
  return (
    <div className="min-h-screen flex flex-col bg-[#fcf9f2] text-[#16282d] selection:bg-[#2d6a4f]/15 selection:text-[#16282d]">
      {/* Background Ambient Glow */}
      <div className="fixed inset-0 pointer-events-none -z-10 overflow-hidden">
        <div className="absolute -top-[20%] left-1/2 -translate-x-1/2 w-[680px] h-[480px] bg-gradient-to-b from-[#e8ebe4]/50 via-[#f4efe4]/30 to-transparent rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-10 w-80 h-80 bg-[#2d6a4f]/5 rounded-full blur-3xl" />
      </div>

      {/* Top Navigation & Brand Bar */}
      <header className="w-full px-6 lg:px-12 py-5 flex items-center justify-between border-b border-[#16282d]/06">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#16282d] text-[#fcf9f2] flex items-center justify-center shadow-sm">
            <Compass className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#16282d] tracking-tight text-base">Nomadic Compass</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#e6ede9] text-[#2d6a4f] border border-[#2d6a4f]/15 tracking-wide uppercase">
                Auth Gateway
              </span>
            </div>
            <p className="text-xs text-[#16282d]/60 font-normal">
              Personal Learning Command Center &bull; Kedaulatan Data
            </p>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-[#16282d]/08 text-xs text-[#16282d]/80 shadow-xs">
          <ShieldCheck className="w-4 h-4 text-[#2d6a4f]" />
          <span className="font-medium text-[#16282d]">Protokol Handshake Enkripsi</span>
          <span className="text-[#16282d]/30">&bull;</span>
          <span className="font-mono text-[11px] text-[#16282d]/60">HMAC SHA-256</span>
        </div>

        <Link
          href={backLink}
          className="text-xs font-medium text-[#16282d]/70 hover:text-[#16282d] flex items-center gap-1.5 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {backText}
        </Link>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center px-4 py-8 lg:py-12">
        <div className="w-full max-w-md">
          {/* Icon Header */}
          <div className="text-center mb-6">
            <div className="w-10 h-10 rounded-xl bg-[#16282d]/05 text-[#16282d] flex items-center justify-center mx-auto mb-3">
              {icon || <Lock className="w-5 h-5" />}
            </div>
            <h2 className="text-xl font-bold text-[#16282d]">{title}</h2>
            <p className="text-xs text-[#16282d]/60 mt-1">{description}</p>
          </div>

          {/* Card Container */}
          <div className="bg-white border border-[#16282d]/08 rounded-2xl p-6 sm:p-8 shadow-sm">
            {children}
          </div>
        </div>
      </main>

      {/* Grounding Minimal Footer */}
      <footer className="w-full px-6 lg:px-12 py-5 border-t border-[#16282d]/06 text-xs text-[#16282d]/60 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-[#2d6a4f]" />
          <span>Nomadic Compass Security Engine &bull; Arsitektur Desentralisasi Pembelajar</span>
        </div>
      </footer>
    </div>
  );
}