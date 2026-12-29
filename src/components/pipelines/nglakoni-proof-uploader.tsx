'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import {
  Upload,
  CheckCircle2,
  Check,
  AlertCircle,
  MessageSquare,
  FileImage,
  Loader2,
  Sparkles,
  ArrowRight,
  ShieldAlert,
} from 'lucide-react';
import { PROOF_BUCKET, validateProofFile, type ProofAttempt } from '@/lib/nglakoni/domain';
import { NglakoniEvidenceUploader } from './nglakoni-evidence-uploader';

export interface VerifiedActionEntry {
  id: string;
  title: string;
  category: 'sketch' | 'terminal' | 'essay';
  categoryLabel: string;
  date: string;
  verifiedLabel: string;
  imageUrl?: string;
  fileUrl?: string;
  sourceUrl?: string;
  evidenceKind?: 'image' | 'pdf' | 'link';
  terminalCode?: string[];
  insightText: string;
}

interface NglakoniProofUploaderProps {
  missionId: string;
  missionTitle: string;
  canUpload: boolean;
  proof: ProofAttempt | null;
  onChanged: () => void;
  mode?: 'socratic' | 'evidence';
}

async function request(body: unknown, method = 'POST') {
  const response = await fetch('/api/horizon/proof', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await response.json();
  if (!response.ok || !json.success) {
    throw new Error(json.error || 'Bukti gagal diproses.');
  }
  return json.data;
}

export function NglakoniProofUploader(props: NglakoniProofUploaderProps) {
  if (props.mode === 'evidence') {
    return (
      <NglakoniEvidenceUploader
        missionId={props.missionId}
        missionTitle={props.missionTitle}
        canUpload={props.canUpload}
        proof={props.proof}
        onChanged={props.onChanged}
      />
    );
  }
  return <NglakoniSocraticProofUploader {...props} />;
}

function NglakoniSocraticProofUploader({
  missionId,
  missionTitle,
  canUpload,
  proof,
  onChanged,
}: NglakoniProofUploaderProps) {
  const [file, setFile] = useState<File | null>(null);
  const [localPreview, setLocalPreview] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isReuploading, setIsReuploading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const objectUrl = useRef<string | null>(null);
  const prepared = useRef<{ uploadId: string; path: string; token: string } | null>(null);
  const uploadKey = useRef<string | null>(null);
  const uploaded = useRef(false);

  useEffect(() => {
    const preventGlobalDrop = (e: DragEvent) => {
      e.preventDefault();
    };
    window.addEventListener('dragover', preventGlobalDrop);
    window.addEventListener('drop', preventGlobalDrop);
    return () => {
      window.removeEventListener('dragover', preventGlobalDrop);
      window.removeEventListener('drop', preventGlobalDrop);
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    };
  }, []);

  function handleFileSelect(value: File | undefined) {
    if (!value || busy) return;
    try {
      validateProofFile(value.size, value.type);
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = URL.createObjectURL(value);
      setLocalPreview(objectUrl.current);
      setFile(value);
      setError('');
      prepared.current = null;
      uploadKey.current = crypto.randomUUID();
      uploaded.current = false;
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function handleStartReupload() {
    setBusy(true);
    setError('');
    try {
      await request({ action: 'reopen', missionId });
      setIsReuploading(true);
      setFile(null);
      setLocalPreview('');
      prepared.current = null;
      uploadKey.current = crypto.randomUUID();
      uploaded.current = false;
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpload() {
    if (!file || (!canUpload && !isReuploading)) return;
    setBusy(true);
    setError('');
    try {
      if (!prepared.current) {
        prepared.current = await request({
          action: 'prepare',
          missionId,
          idempotencyKey: uploadKey.current,
          size: file.size,
          mimeType: file.type,
        });
      }
      const permit = prepared.current!;
      if (!uploaded.current) {
        const { error: uploadError } = await createClient()
          .storage.from(PROOF_BUCKET)
          .uploadToSignedUrl(permit.path, permit.token, file, { contentType: file.type });
        if (uploadError && !['409', '400'].includes(String(uploadError.statusCode))) {
          throw new Error('Gagal mengunggah berkas ke penyimpanan cloud. Silakan coba lagi.');
        }
        uploaded.current = true;
      }
      await request({ action: 'submit', uploadId: permit.uploadId });
      setFile(null);
      setIsReuploading(false);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSocraticSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!proof) return;
    setBusy(true);
    setError('');
    try {
      await request(
        {
          proofAttemptId: proof.id,
          version: proof.version,
          socraticAnswer: answer,
        },
        'PATCH'
      );
      setAnswer('');
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const isScanning = proof && ['uploaded', 'scanning', 'vision_processing'].includes(proof.status);
  const isAwaitingAnswer = proof?.status === 'awaiting_answer' && !proof.socratic_answer;
  const isEvaluatingAnswer = proof?.status === 'awaiting_answer' && !!proof.socratic_answer;
  const isPending = isScanning || isEvaluatingAnswer;
  const isVerified = proof?.status === 'verified' && proof.verifier_version === 'nglakoni-v1';
  const isRejected = proof?.status === 'rejected';

  const previewImage = localPreview || (isReuploading ? '' : proof?.previewUrl);

  return (
    <section className="flex flex-col gap-5 rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-5 sm:p-6 shadow-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#ebe8e1] dark:border-white/10 pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#496457] dark:text-[#95d5b2]">
              Validasi Karya Fisik
            </span>
            <span className="text-[#73787a] dark:text-[#8ea5a0] text-xs">•</span>
            <span className="text-xs text-[#424849] dark:text-[#8ea5a0] font-medium truncate max-w-xs">
              {missionTitle}
            </span>
          </div>
          <h2 className="text-lg font-bold text-[#16282d] dark:text-[#e5ede9] tracking-tight">
            Bukti Aksi Nyata & 3-Layer Safeguard
          </h2>
        </div>

        {isVerified && !isReuploading && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#cbead9]/80 dark:bg-[#1a382b]/60 px-3 py-1 text-xs font-bold text-[#496457] dark:text-[#95d5b2] border border-[#496457]/20 dark:border-[#496457]/40 self-start sm:self-center">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Terverifikasi
          </span>
        )}
      </div>

      {/* Error Alert */}
      {error && (
        <div role="alert" className="flex items-center gap-2.5 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-3.5 text-xs text-red-800 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {/* 3-Layer Safeguard Progress Visualizer */}
      <div className="flex flex-col gap-2.5">
        <span className="text-xs font-bold uppercase tracking-wider text-[#73787a] dark:text-[#8ea5a0]">
          Proses Verifikasi 3 Lapis
        </span>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Layer 1: Validasi Media & OCR Visual */}
          <div
            className={`flex flex-col gap-1.5 rounded-xl border p-3.5 transition-all ${
              isVerified || isAwaitingAnswer || isEvaluatingAnswer
                ? 'border-[#cbead9] dark:border-[#2d6a4f]/50 bg-[#cbead9]/20 dark:bg-[#1a382b]/40'
                : isScanning
                ? 'border-[#496457] dark:border-[#52b788] bg-[#f6f3ec] dark:bg-[#152327]'
                : canUpload || isReuploading
                ? 'border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#152327]'
                : 'border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec]/60 dark:bg-[#152327]/60 opacity-70'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">Layer 1: OCR Media</span>
              <div
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                  isVerified || isAwaitingAnswer || isEvaluatingAnswer
                    ? 'bg-[#496457] dark:bg-[#2d6a4f] text-white'
                    : isScanning
                    ? 'bg-[#496457] dark:bg-[#2d6a4f] text-white animate-pulse'
                    : 'bg-[#e5e2db] dark:bg-white/10 text-[#73787a] dark:text-[#8ea5a0]'
                }`}
              >
                {isVerified || isAwaitingAnswer || isEvaluatingAnswer ? (
                  <Check className="h-3 w-3" />
                ) : isScanning ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  '1'
                )}
              </div>
            </div>
            <p className="text-[11px] text-[#73787a] dark:text-[#8ea5a0] leading-relaxed">
              {isVerified || isAwaitingAnswer || isEvaluatingAnswer
                ? 'Lolos: Media fisik dan teks terekstraksi.'
                : isScanning
                ? 'Memindai media & ekstraksi konten...'
                : 'Ekstraksi media foto, sketsa, atau terminal.'}
            </p>
          </div>

          {/* Layer 2: Rubrik Evaluasi Kualitas Praktik */}
          <div
            className={`flex flex-col gap-1.5 rounded-xl border p-3.5 transition-all ${
              isVerified || isAwaitingAnswer || isEvaluatingAnswer
                ? 'border-[#cbead9] dark:border-[#2d6a4f]/50 bg-[#cbead9]/20 dark:bg-[#1a382b]/40'
                : isRejected
                ? 'border-red-200 dark:border-red-900/50 bg-red-50/50 dark:bg-red-950/30'
                : isScanning
                ? 'border-[#496457]/40 dark:border-[#52b788]/40 bg-[#f6f3ec] dark:bg-[#152327]'
                : 'border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec]/60 dark:bg-[#152327]/60 opacity-70'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">Layer 2: Rubrik Praktik</span>
              <div
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                  isVerified
                    ? 'bg-[#496457] dark:bg-[#2d6a4f] text-white'
                    : isRejected
                    ? 'bg-red-500 text-white'
                    : isAwaitingAnswer || isEvaluatingAnswer
                    ? 'bg-[#496457] dark:bg-[#2d6a4f] text-white'
                    : 'bg-[#e5e2db] dark:bg-white/10 text-[#73787a] dark:text-[#8ea5a0]'
                }`}
              >
                {isVerified || isAwaitingAnswer || isEvaluatingAnswer ? (
                  <Check className="h-3 w-3" />
                ) : isRejected ? (
                  <ShieldAlert className="h-3 w-3" />
                ) : (
                  '2'
                )}
              </div>
            </div>
            <p className="text-[11px] text-[#73787a] dark:text-[#8ea5a0] leading-relaxed">
              {isVerified
                ? 'Lolos: Rubrik kualitas karya terpenuhi.'
                : isRejected
                ? 'Perlu perbaikan sesuai catatan rubrik.'
                : isAwaitingAnswer || isEvaluatingAnswer
                ? 'Lolos: Analisis rubrik awal valid.'
                : isScanning
                ? 'Mengevaluasi kesesuaian rubrik...'
                : 'Pencocokan kriteria materi topik.'}
            </p>
          </div>

          {/* Layer 3: Pertanyaan Konfirmasi Sokratis */}
          <div
            className={`flex flex-col gap-1.5 rounded-xl border p-3.5 transition-all ${
              isVerified
                ? 'border-[#cbead9] dark:border-[#2d6a4f]/50 bg-[#cbead9]/20 dark:bg-[#1a382b]/40'
                : isAwaitingAnswer
                ? 'border-[#496457] dark:border-[#52b788] bg-white dark:bg-[#152327] ring-1 ring-[#496457] dark:ring-[#52b788]'
                : isEvaluatingAnswer
                ? 'border-[#496457] dark:border-[#52b788] bg-[#f6f3ec] dark:bg-[#152327]'
                : 'border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec]/60 dark:bg-[#152327]/60 opacity-70'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">Layer 3: Sokratis Hermes</span>
              <div
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                  isVerified
                    ? 'bg-[#496457] dark:bg-[#2d6a4f] text-white'
                    : isAwaitingAnswer
                    ? 'bg-[#2c3e43] dark:bg-[#2d6a4f] text-white animate-pulse'
                    : isEvaluatingAnswer
                    ? 'bg-[#496457] dark:bg-[#2d6a4f] text-white animate-spin'
                    : 'bg-[#e5e2db] dark:bg-white/10 text-[#73787a] dark:text-[#8ea5a0]'
                }`}
              >
                {isVerified ? (
                  <Check className="h-3 w-3" />
                ) : isEvaluatingAnswer ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  '3'
                )}
              </div>
            </div>
            <p className="text-[11px] text-[#73787a] dark:text-[#8ea5a0] leading-relaxed">
              {isVerified
                ? 'Lolos: Pemahaman karya teruji otentik.'
                : isAwaitingAnswer
                ? 'Jawab pertanyaan verifikasi di bawah.'
                : isEvaluatingAnswer
                ? 'Mengevaluasi respon konfirmasi...'
                : 'Konfirmasi pemahaman dialektika.'}
            </p>
          </div>
        </div>
      </div>

      {/* Prerequisite Guidance (when locked) */}
      {!canUpload && !isVerified && !isReuploading && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50/70 dark:bg-amber-950/30 p-4 text-xs text-amber-900 dark:text-amber-300">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400 mt-0.5" />
          <div className="flex flex-col gap-1">
            <span className="font-semibold">Prasyarat Unggah Belum Selesai</span>
            <p className="text-[11px] text-amber-800 dark:text-amber-400 leading-relaxed">
              Selesaikan evaluasi <strong>01 • Uji Pemahaman Sokratis</strong> dan simpan{' '}
              <strong>02 • Refleksi Topik</strong> di atas untuk membuka pintu unggah bukti aksi fisik.
            </p>
          </div>
        </div>
      )}

      {/* Image Preview Container */}
      {previewImage && (
        <div className="overflow-hidden rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec]/40 dark:bg-[#152327]/40 p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewImage}
            alt="Pratinjau Bukti Fisik"
            className="max-h-72 w-full rounded-lg object-contain bg-white dark:bg-[#0c1416] shadow-2xs"
          />
        </div>
      )}

      {/* Pending / Evaluating Status Indicator */}
      {isPending && (
        <div className="flex items-center gap-3 rounded-xl border border-[#cbead9] dark:border-[#2d6a4f]/50 bg-[#cbead9]/30 dark:bg-[#1a382b]/40 p-4 text-xs text-[#16282d] dark:text-[#e5ede9]">
          <Loader2 className="h-4 w-4 animate-spin text-[#496457] dark:text-[#95d5b2] shrink-0" />
          <div className="flex flex-col gap-0.5">
            <span className="font-semibold">
              {isScanning
                ? 'Memproses Bukti di Server...'
                : 'Mengevaluasi Jawaban Sokratis...'}
            </span>
            <p className="text-[11px] text-[#496457] dark:text-[#95d5b2]">
              Sistem sedang menganalisis bukti dengan model penglihatan dan rubrik evaluasi mandiri.
            </p>
          </div>
        </div>
      )}

      {/* Rejection / Feedback Notice */}
      {proof?.rejection_reason && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-900 dark:text-amber-300">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400 mt-0.5" />
          <div className="flex flex-col gap-1">
            <span className="font-semibold">Catatan Evaluasi / Rekomendasi Perbaikan:</span>
            <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-400">
              {proof.rejection_reason}
            </p>
          </div>
        </div>
      )}

      {/* Interactive Socratic Challenge Dialog Box */}
      {isAwaitingAnswer && (
        <form onSubmit={handleSocraticSubmit} className="flex flex-col gap-3 rounded-xl border border-[#496457]/30 dark:border-[#52b788]/30 bg-[#f6f3ec] dark:bg-[#152327] p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#2c3e43] dark:text-[#95d5b2]">
              <MessageSquare className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
              Pertanyaan Uji Silang Hermes
            </span>
            <span className="rounded-full bg-[#cbead9] dark:bg-[#1a382b] px-2 py-0.5 text-[10px] font-semibold text-[#496457] dark:text-[#95d5b2]">
              Konfirmasi Karya
            </span>
          </div>

          <div className="rounded-lg border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-3.5 text-xs font-medium text-[#16282d] dark:text-[#e5ede9] leading-relaxed shadow-2xs">
            &ldquo;{proof.socratic_question || 'Jelaskan bagaimana karya ini membuktikan penguasaan konsep Anda?'}&rdquo;
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="proof-answer" className="text-xs font-semibold text-[#16282d] dark:text-[#e5ede9]">
              Jawaban Konfirmasi Anda:
            </label>
            <textarea
              key={proof.id}
              id="proof-answer"
              required
              minLength={10}
              maxLength={8000}
              value={answer}
              onChange={e => setAnswer(e.target.value)}
              placeholder="Tuliskan penjelasan teknis Anda secara lugas dan jujur..."
              className="min-h-24 w-full rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-3 text-xs text-[#16282d] dark:text-[#e5ede9] placeholder:text-[#73787a] dark:placeholder:text-[#8ea5a0] focus:border-[#496457] dark:focus:border-[#52b788] focus:outline-none focus:ring-1 focus:ring-[#496457] dark:focus:ring-[#52b788]"
            />
          </div>

          {/* Pratinjau berkas baru yang dipilih untuk menggantikan foto lama */}
          {file && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-[#496457]/40 dark:border-[#52b788]/40 bg-[#cbead9]/30 dark:bg-[#1a382b]/50">
              <div className="flex items-center gap-2.5 text-xs text-[#16282d] dark:text-[#e5ede9] font-semibold truncate">
                <FileImage className="h-4 w-4 text-[#496457] dark:text-[#95d5b2] shrink-0" />
                <span className="truncate">Gambar baru dipilih: {file.name}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setFile(null);
                    setLocalPreview('');
                  }}
                  className="text-xs text-[#73787a] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9] h-8 px-2.5"
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={handleUpload}
                  className="bg-[#16282d] dark:bg-[#2d6a4f] hover:bg-[#2c3e43] dark:hover:bg-[#3b8564] text-white text-xs font-bold rounded-lg h-8 px-3 shadow-2xs"
                >
                  {busy ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="mr-1.5 h-3.5 w-3.5 text-[#cbead9]" />
                  )}
                  Unggah Gambar Pengganti
                </Button>
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() =>
                setAnswer(
                  'Karya ini saya rancang dan eksekusi secara langsung. Komponen teknis yang saya gunakan mengimplementasikan konsep utama materi topik ini dengan mempertimbangkan efisiensi dan prinsip arsitektur yang telah dipelajari.'
                )
              }
              className="text-left text-[11px] text-[#496457] dark:text-[#95d5b2] hover:underline cursor-pointer"
            >
              Gunakan draf awal penjelasan
            </button>

            <div className="flex items-center gap-2 self-end sm:self-auto">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] hover:bg-[#f6f3ec] dark:hover:bg-[#152327] text-[#16282d] dark:text-[#e5ede9] text-xs font-semibold rounded-xl h-9 px-3 shadow-2xs"
              >
                <Upload className="mr-1.5 h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
                Ganti Gambar Lain
              </Button>

              <Button
                disabled={busy || !answer.trim()}
                type="submit"
                className="bg-[#16282d] dark:bg-[#2d6a4f] hover:bg-[#2c3e43] dark:hover:bg-[#3b8564] text-white text-xs font-bold rounded-xl h-9 px-4 shadow-2xs"
              >
                {busy ? (
                  <>
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    Memverifikasi...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="mr-1.5 h-3.5 w-3.5 text-[#cbead9]" />
                    Kirim Jawaban & Selesaikan
                  </>
                )}
              </Button>
            </div>
          </div>
        </form>
      )}

      {/* Dropzone Upload Section (when canUpload and not verified, OR when isReuploading) */}
      {(((canUpload && !isVerified) || isReuploading) && !isPending) && (
        <div className="flex flex-col gap-3">
          {isReuploading && (
            <div className="flex items-center justify-between rounded-xl bg-[#cbead9]/30 dark:bg-[#1a382b]/50 border border-[#496457]/20 dark:border-[#496457]/40 px-3.5 py-2">
              <span className="text-xs font-semibold text-[#496457] dark:text-[#95d5b2]">
                Mode Unggah Bukti Tambahan (Versi Baru)
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsReuploading(false);
                  setFile(null);
                  setLocalPreview('');
                }}
                className="text-xs font-medium text-[#73787a] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9] hover:underline cursor-pointer"
              >
                Batal
              </button>
            </div>
          )}

          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={e => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={e => {
              e.preventDefault();
              setIsDragOver(false);
              if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                handleFileSelect(e.dataTransfer.files[0]);
              }
            }}
            className={`flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
              isDragOver
                ? 'border-[#496457] dark:border-[#52b788] bg-[#cbead9]/20 dark:bg-[#1a382b]/40'
                : file
                ? 'border-[#496457]/60 dark:border-[#52b788]/60 bg-[#f6f3ec] dark:bg-[#152327]'
                : 'border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec]/40 dark:bg-[#152327]/40 hover:bg-[#f6f3ec] dark:hover:bg-[#152327]'
            }`}
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white dark:bg-[#101c1e] text-[#496457] dark:text-[#95d5b2] shadow-2xs">
              {file ? <FileImage className="h-5 w-5" /> : <Upload className="h-5 w-5" />}
            </div>

            <div className="flex flex-col gap-1">
              {file ? (
                <>
                  <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">{file.name}</span>
                  <span className="text-[11px] text-[#496457] dark:text-[#95d5b2]">
                    {(file.size / 1024 / 1024).toFixed(2)} MB • Berkas siap diunggah
                  </span>
                </>
              ) : (
                <>
                  <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
                    Tarik berkas bukti fisik ke sini, atau klik untuk memilih
                  </span>
                  <span className="text-[11px] text-[#73787a] dark:text-[#8ea5a0]">
                    Mendukung JPEG, PNG, atau WebP (Maksimal 10 MiB)
                  </span>
                </>
              )}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={e => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              className="mt-1 border-[#496457]/30 dark:border-[#52b788]/30 bg-white dark:bg-[#101c1e] hover:bg-[#f6f3ec] dark:hover:bg-[#152327] text-xs font-semibold text-[#16282d] dark:text-[#e5ede9] rounded-xl h-8 px-3"
            >
              <Upload className="mr-1.5 h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
              {file ? 'Ganti Berkas Foto' : 'Pilih Berkas Dari Komputer'}
            </Button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={e => {
              const selected = e.target.files?.[0];
              if (selected) handleFileSelect(selected);
              e.target.value = '';
            }}
            className="hidden"
            tabIndex={-1}
          />

          <Button
            disabled={busy || !file}
            onClick={handleUpload}
            className="w-full bg-[#16282d] dark:bg-[#2d6a4f] hover:bg-[#2c3e43] dark:hover:bg-[#3b8564] text-white text-xs font-bold rounded-xl h-10 shadow-2xs"
          >
            {busy ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Menyimpan Berkas...
              </>
            ) : (
              <>
                <Sparkles className="mr-2 h-4 w-4 text-[#cbead9]" />
                {proof ? 'Unggah Bukti Percobaan Baru' : 'Unggah & Mulai Verifikasi 3-Layer'}
              </>
            )}
          </Button>
        </div>
      )}

      {/* Completion Banner (when verified and not actively reuploading) */}
      {isVerified && !isReuploading && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-xl border border-[#496457]/30 dark:border-[#496457]/40 bg-[#cbead9]/30 dark:bg-[#1a382b]/50 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#496457] dark:bg-[#2d6a4f] text-white shrink-0">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9] block">
                Misi Tuntas! Karya Resmi Terverifikasi Masuk Galeri Portofolio
              </span>
              <span className="text-[11px] font-semibold text-[#496457] dark:text-[#95d5b2]">
                Karya Anda telah tersimpan sebagai portofolio terverifikasi.
              </span>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={handleStartReupload}
            className="border-[#496457]/40 dark:border-white/10 bg-white dark:bg-[#101c1e] text-xs font-semibold text-[#16282d] dark:text-[#e5ede9] hover:bg-[#f6f3ec] dark:hover:bg-[#152327] rounded-xl h-8 shrink-0 cursor-pointer"
          >
            {busy ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                Membuka...
              </>
            ) : (
              'Unggah Bukti Lain'
            )}
          </Button>
        </div>
      )}

      {/* External WA Link Help */}
      <div className="flex items-center justify-between border-t border-[#ebe8e1] dark:border-white/10 pt-3 text-[11px] text-[#73787a] dark:text-[#8ea5a0]">
        <span>Butuh bantuan review materi?</span>
        <a
          href="https://wa.me"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-[#496457] dark:text-[#95d5b2] hover:text-[#16282d] dark:hover:text-[#e5ede9] transition-colors"
        >
          <MessageSquare className="h-3.5 w-3.5" />
          <span>WhatsApp</span>
          <ArrowRight className="h-3 w-3" />
        </a>
      </div>
    </section>
  );
}
