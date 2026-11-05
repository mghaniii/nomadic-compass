'use client';

import { useState, useRef, useEffect } from 'react';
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
  Timer,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface CurriculumBreakdownGeneratorProps {
  onGenerate: (
    prompt: string,
    mode: 'socratic' | 'lecture',
    file?: File | null
  ) => Promise<boolean | void>;
  isGenerating?: boolean;
  /** Unix ms kapan rate-limit reset; tombol menampilkan countdown selama ini. */
  rateLimitUntil?: number;
}

const ALLOWED_FILE_EXTENSIONS = ['pdf', 'txt', 'md'];
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const INSPIRATION_CHIPS = [
  'Dasar Pemrograman Sistem Rust dan Memory Safety',
  'Optimasi PostgreSQL Indexing dan EXPLAIN ANALYZE',
  'TypeScript Generics & Type Guards untuk Codebase Scalable',
  'Revolusi Industri 4.0 dan Dampak Sosial Ekonomi',
  'Filsafat Eksistensialisme (Sartre, Camus, Nietzsche)',
  'Psikologi Kognitif & Proses Pembelajaran Manusia',
  'Sosiologi Urban & Dinamika Masyarakat Kota',
  'Analisis Media & Literasi Digital di Era Informasi',
  'Etika Bisnis & Tanggung Jawab Sosial Perusahaan',
  'Sejarah Pemikiran Ekonomi (Adam Smith hingga Keynes)',
  'Antropologi Budaya & Studi Masyarakat Tradisional',
  'Linguistik: Struktur Bahasa & Teori Saussure',
  'Hak Asasi Manusia & Hukum Internasional',
  'Politik Global & Diplomasi Modern',
  'Ekologi & Konservasi Lingkungan Berkelanjutan',
  'Kesehatan Mental & Psikoterapi Modern',
  'Seni Rupa Kontemporer & Teori Kritik Seni',
  'Musikologi: Struktur & Sejarah Musik Klasik',
  'Pendidikan Inklusif & Metodologi Pengajaran',
  'Kewirausahaan Sosial & Bisnis Berdampak',
];

export function CurriculumBreakdownGenerator({
  onGenerate,
  isGenerating = false,
  rateLimitUntil,
}: CurriculumBreakdownGeneratorProps) {
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState<'socratic' | 'lecture'>('socratic');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [successNotif, setSuccessNotif] = useState(false);
  const [generatingStep, setGeneratingStep] = useState<0 | 1 | 2 | 3>(0);
  const [now, setNow] = useState(() => Date.now());
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Countdown rate-limit: setState hanya terjadi dalam callback interval
  // (bukan sinkron di body effect), mengikuti pola langganan sumber eksternal.
  useEffect(() => {
    if (!rateLimitUntil) return;
    const interval = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= rateLimitUntil) clearInterval(interval);
    }, 500);
    return () => clearInterval(interval);
  }, [rateLimitUntil]);

  const countdownSeconds = Math.max(0, Math.ceil(((rateLimitUntil ?? 0) - now) / 1000));
  const isRateLimited = countdownSeconds > 0;

  const handleChipClick = (chipText: string) => {
    setPrompt(chipText);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!ALLOWED_FILE_EXTENSIONS.includes(ext)) {
      setFileError(
        `Format ".${ext || 'tanpa-ekstensi'}" tidak didukung. Gunakan ${ALLOWED_FILE_EXTENSIONS.map((x) => `.${x.toUpperCase()}`).join(' / ')}.`
      );
      e.target.value = '';
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFileError('Ukuran berkas melebihi batas 10 MB.');
      e.target.value = '';
      return;
    }

    setFileError(null);
    setSelectedFile(file);
    // Judul target otomatis dari nama berkas (bukan kalimat templat) hanya jika
    // pengguna belum menulis topik sendiri; tetap bisa diedit di textarea.
    if (!prompt.trim()) {
      const baseName = file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      setPrompt(baseName || `Silabus ${file.name}`);
    }
  };

  const handleRemoveFile = () => {
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || isGenerating || isRateLimited) return;

    try {
      setGeneratingStep(1); // Validating
      await new Promise((r) => setTimeout(r, 400));
      setGeneratingStep(2); // AI Generating
      await onGenerate(prompt, mode, selectedFile);
      setGeneratingStep(3); // Saving
      await new Promise((r) => setTimeout(r, 500));
      setSuccessNotif(true);
      setTimeout(() => {
        setSuccessNotif(false);
        setGeneratingStep(0);
      }, 3000);
      setPrompt('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      console.error(err);
      setGeneratingStep(0);
    }
  };

  return (
    <section className="rounded-xl bg-[#ffffff] dark:bg-[#101c1e] text-[#1c1c17] dark:text-[#e5ede9] p-5 sm:p-6 lg:p-8 shadow-xs relative overflow-hidden border border-[#ebe8e1] dark:border-white/10 transition-colors">
      {/* Ambient background glow */}
      <div className="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-[#cbead9]/30 dark:bg-[#2d6a4f]/20 blur-3xl pointer-events-none" />
      <div className="absolute right-40 -bottom-20 w-48 h-48 rounded-full bg-[#ffdbd0]/30 dark:bg-[#422218]/20 blur-2xl pointer-events-none" />

      <form onSubmit={handleSubmit} className="relative flex flex-col gap-4">
        {/* Section Tag & Explanatory Context */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 bg-[#ffdbd0] dark:bg-[#5c2419] px-3 py-1 rounded-full text-[#793019] dark:text-[#fca5a5] text-[11px] font-semibold tracking-wide w-fit">
            <Zap className="h-3.5 w-3.5 text-[#793019] dark:text-[#fca5a5]" />
            <span>Minta AI Potong Modul Belajar Baru</span>
          </div>
          <span className="text-[11px] font-semibold tracking-wide text-[#73787a] dark:text-[#8ea5a0]">
            Metode Nglakoni • Reduksi Beban Kognitif
          </span>
        </div>

        {/* Main Input Wrapper */}
        <div className="flex flex-col rounded-xl bg-[#f6f3ec] dark:bg-[#152327] p-4 transition-all shadow-inner border border-[#e5e2db] dark:border-white/10 focus-within:ring-2 focus-within:ring-[#496457]/30 focus-within:border-[#496457]">
          <label className="sr-only" htmlFor="prompt-input">
            Topik atau kurikulum yang ingin dipelajari
          </label>
          <textarea
            id="prompt-input"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Contoh: Belajar Next.js App Router dari Nol sampai produksi, atau tempel silabus silang dari PDF materi..."
            className="w-full bg-transparent border-0 resize-none text-[15px] leading-relaxed text-[#16282d] dark:text-[#e5ede9] placeholder:text-[#73787a] dark:placeholder:text-[#8ea5a0] focus:outline-none"
          />

          {selectedFile && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#ffffff] dark:bg-[#101c1e] text-[12px] text-[#496457] dark:text-[#95d5b2] font-medium w-fit my-1 border border-[#cbead9] dark:border-white/10">
              <FileText className="h-3.5 w-3.5" />
              <span>
                Berkas: {selectedFile.name} • {formatFileSize(selectedFile.size)}
              </span>
              <button
                type="button"
                onClick={handleRemoveFile}
                className="text-muted-foreground hover:text-red-600 ml-1"
                title="Hapus berkas"
              >
                ×
              </button>
            </div>
          )}

          {fileError && (
            <p
              role="alert"
              className="text-[12px] font-medium text-[#a44a36] dark:text-[#fca5a5] -mt-2"
            >
              {fileError}
            </p>
          )}

          {/* Inner Action Dock */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 mt-1 border-t border-[#f0eee6] dark:border-white/10">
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ffffff] dark:bg-[#101c1e] text-[#424849] dark:text-[#e5ede9] hover:text-[#16282d] hover:bg-[#ebe8e1] dark:hover:bg-[#1f373d] text-[12px] font-medium shadow-2xs border border-[#e5e2db] dark:border-white/10 transition-colors cursor-pointer"
              >
                <Paperclip className="h-3.5 w-3.5 text-[#73787a] dark:text-[#8ea5a0]" />
                <span>Unggah PDF/Silabus</span>
              </button>

              {/* Mode Selector Segmented Pill */}
              <div
                className="inline-flex p-0.5 rounded-lg bg-[#ebe8e1] dark:bg-[#101c1e] text-[#424849] dark:text-[#8ea5a0] text-[11px] font-semibold border border-[#e5e2db] dark:border-white/10"
                id="mode-selector"
              >
                <button
                  type="button"
                  onClick={() => setMode('socratic')}
                  className={cn(
                    'px-2.5 py-1 rounded-md flex items-center gap-1.5 transition-all text-xs cursor-pointer',
                    mode === 'socratic'
                      ? 'bg-[#ffffff] dark:bg-[#1a2e34] text-[#16282d] dark:text-[#e5ede9] shadow-2xs font-semibold'
                      : 'text-[#424849] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9]'
                  )}
                >
                  <Landmark className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
                  <span>Teks / Sokratis</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('lecture')}
                  className={cn(
                    'px-2.5 py-1 rounded-md flex items-center gap-1.5 transition-all text-xs cursor-pointer',
                    mode === 'lecture'
                      ? 'bg-[#ffffff] dark:bg-[#1a2e34] text-[#16282d] dark:text-[#e5ede9] shadow-2xs font-semibold'
                      : 'text-[#424849] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9]'
                  )}
                >
                  <GraduationCap className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
                  <span>Direct Lecture</span>
                </button>
              </div>
            </div>

            {/* Primary CTA Button */}
            <button
              type="submit"
              disabled={!prompt.trim() || isGenerating || isRateLimited}
              className={cn(
                'inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#16282d] dark:bg-[#1f4048] text-white text-[13px] font-semibold shadow-xs hover:bg-[#2c3e43] dark:hover:bg-[#27525d] transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
                successNotif && 'bg-[#496457]'
              )}
            >
              {isRateLimited ? (
                <>
                  <Timer className="h-4 w-4 animate-pulse text-[#cbead9]" />
                  <span>Coba lagi dalam {countdownSeconds} detik</span>
                </>
              ) : isGenerating && generatingStep === 1 ? (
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
              ) : isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-[#cbead9]" />
                  <span>Menghubungkan ke Hermes...</span>
                </>
              ) : successNotif ? (
                <>
                  <Check className="h-4 w-4 text-[#cbead9]" />
                  <span>Kurikulum Terbit!</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4 text-[#cbead9]" />
                  <span>Potong Jadi 3 Modul Tri-Nga</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Suggestion Chips */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
          <span className="text-[11px] font-semibold text-[#73787a] dark:text-[#8ea5a0] whitespace-nowrap shrink-0">
            Inspirasi Topik:
          </span>
          {INSPIRATION_CHIPS.map((chip) => {
            const shortLabel = 
              chip.includes('Rust') ? 'Dasar Pemrograman Rust' :
              chip.includes('Indexing') ? 'Optimasi SQL Indexing' :
              chip.includes('TypeScript') ? 'TypeScript Generics' :
              chip.includes('Revolusi Industri') ? 'Revolusi Industri 4.0' :
              chip.includes('Filsafat') ? 'Eksistensialisme' :
              chip.includes('Psikologi') ? 'Psikologi Kognitif' :
              chip.includes('Sosiologi') ? 'Sosiologi Urban' :
              chip.includes('Media & Literasi') ? 'Literasi Digital' :
              chip.includes('Etika Bisnis') ? 'Etika Bisnis & CSR' :
              chip.includes('Sejarah Pemikiran Ekonomi') ? 'Sejarah Ekonomi' :
              chip.includes('Antropologi') ? 'Antropologi Budaya' :
              chip.includes('Linguistik') ? 'Linguistik & Bahasa' :
              chip.includes('Hak Asasi') ? 'Hak Asasi Manusia' :
              chip.includes('Politik Global') ? 'Politik & Diplomasi' :
              chip.includes('Ekologi') ? 'Ekologi & Konservasi' :
              chip.includes('Kesehatan Mental') ? 'Kesehatan Mental' :
              chip.includes('Seni Rupa') ? 'Seni Rupa Kontemporer' :
              chip.includes('Musikologi') ? 'Sejarah Musik Klasik' :
              chip.includes('Pendidikan') ? 'Metodologi Pengajaran' :
              chip.includes('Kewirausahaan') ? 'Kewirausahaan Sosial' :
              'Topik Kurikulum';

            return (
              <button
                key={chip}
                type="button"
                onClick={() => handleChipClick(chip)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#f0eee6] dark:bg-[#152327] text-[#424849] dark:text-[#e5ede9] text-[11px] font-medium hover:bg-[#ebe8e1] dark:hover:bg-[#1f373d] hover:text-[#16282d] transition-colors border border-[#e5e2db] dark:border-white/10"
              >
                <span className="text-[#496457] dark:text-[#95d5b2] font-bold">+</span>
                <span>{shortLabel}</span>
              </button>
            );
          })}
        </div>
      </form>
    </section>
  );
}
