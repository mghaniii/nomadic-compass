'use client';

import { useState, useRef, useEffect } from 'react';
import {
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
  ) => Promise<boolean>;
  isGenerating?: boolean;
  /** Unix ms kapan rate-limit reset; tombol menampilkan countdown selama ini. */
  rateLimitUntil?: number;
}

const ALLOWED_FILE_EXTENSIONS = ['pdf', 'txt', 'md'];
const MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB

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
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (successTimerRef.current) clearTimeout(successTimerRef.current);
    };
  }, []);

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
      setFileError('Ukuran berkas melebihi batas 4 MB.');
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

    if (successTimerRef.current) {
      clearTimeout(successTimerRef.current);
      successTimerRef.current = null;
    }
    setSuccessNotif(false);

    try {
      setGeneratingStep(1); // Validating
      await new Promise((r) => setTimeout(r, 400));
      setGeneratingStep(2); // AI Generating
      const ok = await onGenerate(prompt, mode, selectedFile);
      if (!ok) {
        setGeneratingStep(0);
        return;
      }
      setGeneratingStep(3); // Saving
      await new Promise((r) => setTimeout(r, 500));
      setSuccessNotif(true);
      successTimerRef.current = setTimeout(() => {
        successTimerRef.current = null;
        setSuccessNotif(false);
        setGeneratingStep(0);
      }, 3000);
      setPrompt('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      console.error(err);
      setSuccessNotif(false);
      setGeneratingStep(0);
    }
  };

  return (
    <section className="rounded-2xl bg-white dark:bg-[#101c1e] text-[#1c1c17] dark:text-[#e5ede9] p-5 sm:p-6 lg:p-7 relative overflow-hidden border border-[#e5e2db] dark:border-white/10 transition-colors">
      <form onSubmit={handleSubmit} className="relative flex flex-col gap-5">
        {/* Card Header with Icon Badge */}
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#cbead9] dark:bg-[#183830] border border-[#2d6a4f]/20 dark:border-[#52b788]/30 flex items-center justify-center text-[#2d6a4f] dark:text-[#95d5b2] shrink-0">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="flex flex-col gap-0.5">
            <h2 className="text-lg font-bold text-[#16282d] dark:text-[#f2f7f5] tracking-tight leading-snug">
              Buat target belajar
            </h2>
            <p className="text-xs sm:text-[13px] text-[#73787a] dark:text-[#8ea5a0]">
              Mulai dengan topik atau silabus. AI akan membaginya menjadi 3 modul Tri-Nga.
            </p>
          </div>
        </div>

        {/* Topic Input */}
        <div className="flex flex-col gap-2">
          <label
            htmlFor="prompt-input"
            className="text-xs font-semibold text-[#16282d] dark:text-[#d8e3e0]"
          >
            Topik atau tujuan belajar
          </label>
          <textarea
            id="prompt-input"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Contoh: Belajar Next.js App Router dari dasar hingga siap produksi."
            className="w-full rounded-xl bg-[#f6f3ec] dark:bg-[#142326] border border-[#e5e2db] dark:border-white/15 px-4 py-3 resize-none text-sm leading-relaxed text-[#16282d] dark:text-[#e5ede9] placeholder:text-[#73787a] dark:placeholder:text-[#7e9692] focus:outline-none focus:ring-2 focus:ring-[#2d6a4f]/30 focus:border-[#2d6a4f] dark:focus:border-[#52b788] transition-colors"
          />
          <p className="text-xs text-[#73787a] dark:text-[#8ea5a0]">
            Tulis topik di atas atau unggah PDF silabus di bawah.
          </p>

          {selectedFile && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#f6f3ec] dark:bg-[#152327] text-[12px] text-[#2d6a4f] dark:text-[#95d5b2] font-medium w-fit border border-[#cbead9] dark:border-[#52b788]/30">
              <FileText className="h-3.5 w-3.5" />
              <span>
                Berkas: {selectedFile.name} • {formatFileSize(selectedFile.size)}
              </span>
              <button
                type="button"
                onClick={handleRemoveFile}
                className="text-muted-foreground hover:text-red-500 ml-1 cursor-pointer"
                title="Hapus berkas"
              >
                ×
              </button>
            </div>
          )}

          {fileError && (
            <p
              role="alert"
              className="text-[12px] font-medium text-[#a44a36] dark:text-[#fca5a5]"
            >
              {fileError}
            </p>
          )}
        </div>

        {/* Learning Format + Upload Row */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-[#16282d] dark:text-[#d8e3e0]">
            Format belajar
          </span>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Segmented Mode Toggle */}
            <div
              className="inline-flex p-1 rounded-xl bg-[#f0eee6] dark:bg-[#0d191b] border border-[#e5e2db] dark:border-white/10 w-fit"
              id="mode-selector"
            >
              <button
                type="button"
                onClick={() => setMode('socratic')}
                className={cn(
                  'px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 transition-all text-xs font-semibold cursor-pointer border',
                  mode === 'socratic'
                    ? 'bg-[#cbead9] dark:bg-[#1d3f35] border-[#2d6a4f]/25 dark:border-[#52b788]/40 text-[#1d543c] dark:text-[#b7e4c7]'
                    : 'border-transparent text-[#424849] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-white'
                )}
              >
                {mode === 'socratic' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Landmark className="h-3.5 w-3.5 opacity-70" />
                )}
                <span>Teks / Sokratis</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('lecture')}
                className={cn(
                  'px-3.5 py-1.5 rounded-lg flex items-center gap-1.5 transition-all text-xs font-semibold cursor-pointer border',
                  mode === 'lecture'
                    ? 'bg-[#cbead9] dark:bg-[#1d3f35] border-[#2d6a4f]/25 dark:border-[#52b788]/40 text-[#1d543c] dark:text-[#b7e4c7]'
                    : 'border-transparent text-[#424849] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-white'
                )}
              >
                {mode === 'lecture' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <GraduationCap className="h-3.5 w-3.5 opacity-70" />
                )}
                <span>Kuliah langsung</span>
              </button>
            </div>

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
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-[#142326] text-[#16282d] dark:text-[#e5ede9] hover:bg-[#f6f3ec] dark:hover:bg-[#1c2f34] text-xs font-semibold border border-[#e5e2db] dark:border-white/15 transition-colors cursor-pointer w-fit"
            >
              <Paperclip className="h-3.5 w-3.5 text-[#73787a] dark:text-[#95d5b2]" />
              <span>Unggah PDF / silabus</span>
            </button>
          </div>
        </div>

        {/* Suggestion Chips (Wrapped Grid) */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-xs font-semibold text-[#16282d] dark:text-[#d8e3e0]">
              Inspirasi topik
            </span>
            <span className="text-xs text-[#73787a] dark:text-[#8ea5a0]">
              Pilih untuk mengisi kolom topik.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {INSPIRATION_CHIPS.slice(0, 10).map((chip) => {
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
                chip;

              return (
                <button
                  key={chip}
                  type="button"
                  onClick={() => handleChipClick(chip)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#f6f3ec] dark:bg-[#132124] text-[#424849] dark:text-[#d8e3e0] text-xs font-medium hover:bg-[#ebe8e1] dark:hover:bg-[#1d3236] hover:text-[#16282d] dark:hover:text-white transition-colors border border-[#e5e2db] dark:border-white/10 cursor-pointer"
                >
                  <span className="text-[#496457] dark:text-[#95d5b2] font-bold">+</span>
                  <span>{shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer Submit Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#f0eee6] dark:border-white/[0.08]">
          <span className="text-xs text-[#73787a] dark:text-[#8ea5a0]">
            {prompt.trim()
              ? 'Topik siap dipecah menjadi 3 modul Tri-Nga.'
              : 'Isi topik atau unggah silabus untuk melanjutkan.'}
          </span>

          <button
            type="submit"
            disabled={!prompt.trim() || isGenerating || isRateLimited}
            className={cn(
              'inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#16282d] dark:bg-[#18292c] border border-[#16282d] dark:border-white/15 text-white text-xs sm:text-[13px] font-semibold hover:bg-[#233a41] dark:hover:bg-[#1f3b35] dark:hover:border-[#52b788]/40 transition-all disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer',
              successNotif && 'bg-[#2d6a4f] border-[#2d6a4f]'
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
                <Sparkles className="h-4 w-4 text-[#95d5b2]" />
                <span>Buat 3 modul Tri-Nga</span>
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
