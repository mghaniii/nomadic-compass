'use client';

import { useState, useRef } from 'react';
import {
  Zap,
  Paperclip,
  Landmark,
  GraduationCap,
  Sparkles,
  Loader2,
  Check,
  FileText,
  Brain,
  Database,
  Cpu,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface CurriculumBreakdownGeneratorProps {
  onGenerate: (prompt: string, mode: 'socratic' | 'lecture') => Promise<boolean | void>;
  isGenerating?: boolean;
}

const INSPIRATION_CHIPS = [
  'Dasar Pemrograman Sistem Rust dan Memory Safety',
  'Optimasi PostgreSQL Indexing dan EXPLAIN ANALYZE',
  'System Design Redis Caching Strategy under high throughput',
];

export function CurriculumBreakdownGenerator({
  onGenerate,
  isGenerating = false,
}: CurriculumBreakdownGeneratorProps) {
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState<'socratic' | 'lecture'>('socratic');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [successNotif, setSuccessNotif] = useState(false);
  const [generatingStep, setGeneratingStep] = useState<0 | 1 | 2 | 3>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleChipClick = (chipText: string) => {
    setPrompt(chipText);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setUploadedFileName(file.name);
      if (!prompt.trim()) {
        setPrompt(`Silabus materi dari file ${file.name}: pelajari modul bertahap dari pemahaman konsep ke verifikasi kode.`);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || isGenerating) return;

    try {
      setGeneratingStep(1); // Validating
      await new Promise((r) => setTimeout(r, 400));
      setGeneratingStep(2); // AI Generating
      await onGenerate(prompt, mode);
      setGeneratingStep(3); // Saving
      await new Promise((r) => setTimeout(r, 500));
      setSuccessNotif(true);
      setTimeout(() => {
        setSuccessNotif(false);
        setGeneratingStep(0);
      }, 3000);
      setPrompt('');
      setUploadedFileName(null);
    } catch (err) {
      console.error(err);
      setGeneratingStep(0);
    }
  };

  return (
    <section className="rounded-xl bg-[#ffffff] p-5 sm:p-6 lg:p-8 shadow-xs relative overflow-hidden border border-[#ebe8e1]">
      {/* Ambient background glow */}
      <div className="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-[#cbead9]/30 blur-3xl pointer-events-none" />
      <div className="absolute right-40 -bottom-20 w-48 h-48 rounded-full bg-[#ffdbd0]/30 blur-2xl pointer-events-none" />

      <form onSubmit={handleSubmit} className="relative flex flex-col gap-4">
        {/* Section Tag & Explanatory Context */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 bg-[#ffdbd0] px-3 py-1 rounded-full text-[#793019] text-[11px] font-semibold tracking-wide w-fit">
            <Zap className="h-3.5 w-3.5 text-[#793019]" />
            <span>Minta AI Potong Modul Belajar Baru</span>
          </div>
          <span className="text-[11px] font-semibold tracking-wide text-[#73787a]">
            Metode Nglakoni • Reduksi Beban Kognitif
          </span>
        </div>

        {/* Main Input Wrapper */}
        <div className="flex flex-col rounded-xl bg-[#f6f3ec] p-4 transition-all shadow-inner border border-[#e5e2db] focus-within:ring-2 focus-within:ring-[#496457]/30 focus-within:border-[#496457]">
          <label className="sr-only" htmlFor="prompt-input">
            Topik atau kurikulum yang ingin dipelajari
          </label>
          <textarea
            id="prompt-input"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Contoh: Belajar Next.js App Router dari Nol sampai produksi, atau tempel silabus silang dari PDF materi..."
            className="w-full bg-transparent border-0 resize-none text-[15px] leading-relaxed text-[#16282d] placeholder:text-[#73787a] focus:outline-none"
          />

          {uploadedFileName && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#ffffff] text-[12px] text-[#496457] font-medium w-fit my-1 border border-[#cbead9]">
              <FileText className="h-3.5 w-3.5" />
              <span>Berkas: {uploadedFileName}</span>
              <button
                type="button"
                onClick={() => setUploadedFileName(null)}
                className="text-muted-foreground hover:text-red-600 ml-1"
                title="Hapus berkas"
              >
                ×
              </button>
            </div>
          )}

          {/* Inner Action Dock */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 mt-1 border-t border-[#f0eee6]">
            {/* Left Utilities */}
            <div className="flex items-center gap-2 flex-wrap">
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept=".pdf,.txt,.md"
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ffffff] text-[#424849] hover:text-[#16282d] hover:bg-[#ebe8e1] text-[12px] font-medium shadow-2xs border border-[#e5e2db] transition-colors cursor-pointer"
              >
                <Paperclip className="h-3.5 w-3.5 text-[#73787a]" />
                <span>Unggah PDF/Silabus</span>
              </button>

              {/* Mode Selector Segmented Pill */}
              <div
                className="inline-flex p-0.5 rounded-lg bg-[#ebe8e1] text-[#424849] text-[11px] font-semibold"
                id="mode-selector"
              >
                <button
                  type="button"
                  onClick={() => setMode('socratic')}
                  className={cn(
                    'px-2.5 py-1 rounded-md flex items-center gap-1.5 transition-all text-xs cursor-pointer',
                    mode === 'socratic'
                      ? 'bg-[#ffffff] text-[#16282d] shadow-2xs font-semibold'
                      : 'text-[#424849] hover:text-[#16282d]'
                  )}
                >
                  <Landmark className="h-3.5 w-3.5 text-[#496457]" />
                  <span>Teks / Sokratis</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('lecture')}
                  className={cn(
                    'px-2.5 py-1 rounded-md flex items-center gap-1.5 transition-all text-xs cursor-pointer',
                    mode === 'lecture'
                      ? 'bg-[#ffffff] text-[#16282d] shadow-2xs font-semibold'
                      : 'text-[#424849] hover:text-[#16282d]'
                  )}
                >
                  <GraduationCap className="h-3.5 w-3.5 text-[#496457]" />
                  <span>Direct Lecture</span>
                </button>
              </div>
            </div>

            {/* Primary CTA Button */}
            <button
              type="submit"
              disabled={!prompt.trim() || isGenerating}
              className={cn(
                'inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#16282d] text-white text-[13px] font-semibold shadow-xs hover:bg-[#2c3e43] transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
                successNotif && 'bg-[#496457]'
              )}
            >
              {isGenerating && generatingStep === 1 ? (
                <>
                  <Cpu className="h-4 w-4 animate-pulse text-[#cbead9]" />
                  <span>Memvalidasi Topik...</span>
                </>
              ) : isGenerating && generatingStep === 2 ? (
                <>
                  <Brain className="h-4 w-4 animate-bounce text-[#cbead9]" />
                  <span>AI Merancang Modul Tri-Nga...</span>
                </>
              ) : isGenerating && generatingStep === 3 ? (
                <>
                  <Database className="h-4 w-4 animate-pulse text-[#cbead9]" />
                  <span>Menyimpan Kurikulum...</span>
                </>
              ) : successNotif ? (
                <>
                  <Check className="h-4 w-4 text-[#cbead9]" />
                  <span>3 Modul AI Siap Dieksekusi!</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4 text-[#cbead9]" />
                  <span>Potong Modul via AI</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Quick Inspiration Chips */}
        <div className="flex items-center gap-2 flex-wrap pt-1">
          <span className="text-[11px] font-semibold tracking-wide text-[#73787a]">
            Inspirasi Cepat:
          </span>
          {INSPIRATION_CHIPS.map((chip) => {
            const shortLabel = chip.includes('Rust')
              ? 'Dasar Pemrograman Rust'
              : chip.includes('Indexing')
              ? 'Optimasi SQL Indexing'
              : 'System Design Redis Cache';

            return (
              <button
                key={chip}
                type="button"
                onClick={() => handleChipClick(chip)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#f0eee6] text-[#424849] text-[11px] font-medium hover:bg-[#ebe8e1] hover:text-[#16282d] transition-colors border border-[#e5e2db]"
              >
                <span className="text-[#496457] font-bold">+</span>
                <span>{shortLabel}</span>
              </button>
            );
          })}
        </div>
      </form>
    </section>
  );
}
