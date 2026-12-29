'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import {
  Upload,
  CheckCircle2,
  Check,
  AlertCircle,
  Loader2,
  Sparkles,
  ArrowRight,
  ShieldAlert,
  FileText,
  Link2,
  FileImage,
  MessageSquare,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import {
  DEMO_EVIDENCE_ACCEPT,
  PROOF_BUCKET,
  validateProjectUrl,
  validateProofFile,
  type ProofAttempt,
} from '@/lib/nglakoni/domain';

interface NglakoniEvidenceUploaderProps {
  missionId: string;
  missionTitle: string;
  canUpload: boolean;
  proof: ProofAttempt | null;
  onChanged: () => void;
}

async function request(body: unknown) {
  const response = await fetch('/api/horizon/proof', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await response.json();
  if (!response.ok || !json.success) {
    throw new Error(json.error || 'Bukti gagal diproses.');
  }
  return json.data;
}

export function NglakoniEvidenceUploader({
  missionId,
  missionTitle,
  canUpload,
  proof,
  onChanged,
}: NglakoniEvidenceUploaderProps) {
  const [sourceTab, setSourceTab] = useState<'file' | 'link'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [localPreview, setLocalPreview] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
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

  function resetSelection() {
    if (objectUrl.current) {
      URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
    }
    setLocalPreview('');
    setFile(null);
    setLinkUrl('');
    prepared.current = null;
    uploadKey.current = null;
    uploaded.current = false;
  }

  function handleFileSelect(value: File | undefined) {
    if (!value || busy) return;
    try {
      validateProofFile(value.size, value.type);
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      if (value.type === 'application/pdf') {
        objectUrl.current = null;
        setLocalPreview('');
      } else {
        objectUrl.current = URL.createObjectURL(value);
        setLocalPreview(objectUrl.current);
      }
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
      resetSelection();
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
        if (!uploadKey.current) uploadKey.current = crypto.randomUUID();
        prepared.current = await request({
          action: 'prepare',
          missionId,
          idempotencyKey: uploadKey.current,
          size: file.size,
          mimeType: file.type,
          mode: 'evidence',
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
      resetSelection();
      setIsReuploading(false);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleLinkSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canUpload && !isReuploading) return;
    setBusy(true);
    setError('');
    try {
      const normalized = validateProjectUrl(linkUrl);
      await request({ action: 'submit-link', missionId, projectUrl: normalized });
      resetSelection();
      setIsReuploading(false);
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const isPending = !!proof && ['uploaded', 'scanning', 'vision_processing'].includes(proof.status);
  const isVerified = proof?.status === 'verified' && proof.verifier_version === 'nglakoni-v1';
  const isRejected = proof?.status === 'rejected';
  const isInconclusive = proof?.status === 'inconclusive' || proof?.status === 'failed';

  const evidenceKind =
    proof?.evidence_kind ??
    (proof?.media_type === 'link' ? 'link' : proof?.media_type === 'pdf' ? 'pdf' : 'image');

  const remoteImage = !isReuploading && evidenceKind === 'image' ? proof?.previewUrl : undefined;
  const previewImage = localPreview || remoteImage;
  const remotePdfUrl = !isReuploading && evidenceKind === 'pdf' ? proof?.previewUrl : undefined;
  let remoteSourceUrl: string | undefined;
  if (!isReuploading && evidenceKind === 'link') {
    const candidate = proof?.source_url ?? proof?.media_url;
    if (candidate) {
      try { remoteSourceUrl = validateProjectUrl(candidate); } catch { remoteSourceUrl = undefined; }
    }
  }

  const selectedIsPdf = file?.type === 'application/pdf';
  const showForm = ((canUpload && !isVerified) || isReuploading) && !isPending;

  return (
    <section className="flex flex-col gap-5 rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-5 sm:p-6 shadow-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#ebe8e1] dark:border-white/10 pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#496457] dark:text-[#95d5b2]">
              Bukti Karya Nyata
            </span>
            <span className="text-[#73787a] dark:text-[#8ea5a0] text-xs">•</span>
            <span className="text-xs text-[#424849] dark:text-[#8ea5a0] font-medium truncate max-w-xs">
              {missionTitle}
            </span>
          </div>
          <h2 className="text-lg font-bold text-[#16282d] dark:text-[#e5ede9] tracking-tight">
            Unggah Proyek atau Karya Nyata
          </h2>
        </div>

        {isVerified && (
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

      {/* Verification / Demo Acceptance Visualizer */}
      <div className="flex flex-col gap-2.5">
        <span className="text-xs font-bold uppercase tracking-wider text-[#73787a] dark:text-[#8ea5a0]">
          {DEMO_EVIDENCE_ACCEPT ? 'Penerimaan Bukti (Mode Demo)' : 'Proses Verifikasi Bukti'}
        </span>

        <div className={`grid grid-cols-1 gap-3 ${DEMO_EVIDENCE_ACCEPT ? '' : 'md:grid-cols-2'}`}>
          <div
            className={`flex flex-col gap-1.5 rounded-xl border p-3.5 transition-all ${
              isVerified || isRejected || isInconclusive
                ? 'border-[#cbead9] dark:border-[#2d6a4f]/50 bg-[#cbead9]/20 dark:bg-[#1a382b]/40'
                : isPending
                ? 'border-[#496457] dark:border-[#52b788] bg-[#f6f3ec] dark:bg-[#152327]'
                : 'border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#152327]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
                {DEMO_EVIDENCE_ACCEPT ? 'Tahap 1: Berkas / Tautan Diterima' : 'Tahap 1: Ekstraksi & Analisis'}
              </span>
              <div
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                  isVerified || isRejected || isInconclusive
                    ? 'bg-[#496457] dark:bg-[#2d6a4f] text-white'
                    : isPending
                    ? 'bg-[#496457] dark:bg-[#2d6a4f] text-white animate-pulse'
                    : 'bg-[#e5e2db] dark:bg-white/10 text-[#73787a] dark:text-[#8ea5a0]'
                }`}
              >
                {isVerified || isRejected || isInconclusive ? (
                  <Check className="h-3 w-3" />
                ) : isPending ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  '1'
                )}
              </div>
            </div>
            <p className="text-[11px] text-[#73787a] dark:text-[#8ea5a0] leading-relaxed">
              {DEMO_EVIDENCE_ACCEPT
                ? isPending
                  ? 'Menyimpan bukti karya...'
                  : isVerified || isRejected || isInconclusive
                  ? 'Selesai: bukti karya tersimpan tanpa analisis AI.'
                  : 'Simpan bukti gambar, PDF, atau tautan proyek. Tidak ada analisis AI pada mode demo.'
                : isPending
                ? 'Membaca berkas PDF, gambar, atau halaman tautan proyek...'
                : isVerified || isRejected || isInconclusive
                ? 'Selesai: konten bukti telah diperiksa.'
                : 'Ekstraksi isi gambar, PDF, atau tautan proyek Anda.'}
            </p>
          </div>

          {!DEMO_EVIDENCE_ACCEPT && (
          <div
            className={`flex flex-col gap-1.5 rounded-xl border p-3.5 transition-all ${
              isVerified
                ? 'border-[#cbead9] dark:border-[#2d6a4f]/50 bg-[#cbead9]/20 dark:bg-[#1a382b]/40'
                : isRejected
                ? 'border-red-200 dark:border-red-900/50 bg-red-50/50 dark:bg-red-950/30'
                : isInconclusive
                ? 'border-amber-200 dark:border-amber-900/40 bg-amber-50/50 dark:bg-amber-950/30'
                : isPending
                ? 'border-[#496457]/40 dark:border-[#52b788]/40 bg-[#f6f3ec] dark:bg-[#152327]'
                : 'border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec]/60 dark:bg-[#152327]/60 opacity-70'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">Tahap 2: Penilaian Rubrik</span>
              <div
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                  isVerified
                    ? 'bg-[#496457] dark:bg-[#2d6a4f] text-white'
                    : isRejected
                    ? 'bg-red-500 text-white'
                    : isInconclusive
                    ? 'bg-amber-500 text-white'
                    : isPending
                    ? 'bg-[#496457] dark:bg-[#2d6a4f] text-white animate-pulse'
                    : 'bg-[#e5e2db] dark:bg-white/10 text-[#73787a] dark:text-[#8ea5a0]'
                }`}
              >
                {isVerified ? (
                  <Check className="h-3 w-3" />
                ) : isRejected || isInconclusive ? (
                  <ShieldAlert className="h-3 w-3" />
                ) : isPending ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  '2'
                )}
              </div>
            </div>
            <p className="text-[11px] text-[#73787a] dark:text-[#8ea5a0] leading-relaxed">
              {isVerified
                ? 'Lolos: bukti karya memenuhi rubrik misi.'
                : isRejected
                ? 'Perlu perbaikan sesuai catatan rubrik.'
                : isInconclusive
                ? 'Belum dapat diverifikasi; silakan coba lagi.'
                : isPending
                ? 'Menilai relevansi karya terhadap misi...'
                : 'Pencocokan karya dengan kriteria misi.'}
            </p>
          </div>
          )}
        </div>
      </div>

      {/* Remote / Existing Proof Context */}
      {previewImage && (
        <div className="overflow-hidden rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec]/40 dark:bg-[#152327]/40 p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewImage}
            alt="Pratinjau Bukti Karya"
            className="max-h-72 w-full rounded-lg object-contain bg-white dark:bg-[#0c1416] shadow-2xs"
          />
        </div>
      )}

      {remotePdfUrl && (
        <a
          href={remotePdfUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between gap-3 rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec] dark:bg-[#152327] p-4 text-xs text-[#16282d] dark:text-[#e5ede9] hover:border-[#496457]/50 transition-colors"
        >
          <span className="flex items-center gap-2.5 font-semibold">
            <FileText className="h-4 w-4 text-[#496457] dark:text-[#95d5b2]" />
            Dokumen PDF bukti karya
          </span>
          <ExternalLink className="h-3.5 w-3.5 text-[#496457] dark:text-[#95d5b2]" />
        </a>
      )}

      {remoteSourceUrl && (
        <a
          href={remoteSourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between gap-3 rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec] dark:bg-[#152327] p-4 text-xs text-[#16282d] dark:text-[#e5ede9] hover:border-[#496457]/50 transition-colors"
        >
          <span className="flex min-w-0 items-center gap-2.5 font-semibold">
            <Link2 className="h-4 w-4 shrink-0 text-[#496457] dark:text-[#95d5b2]" />
            <span className="truncate">{remoteSourceUrl}</span>
          </span>
          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#496457] dark:text-[#95d5b2]" />
        </a>
      )}

      {/* Pending Indicator */}
      {isPending && (
        <div className="flex items-center gap-3 rounded-xl border border-[#cbead9] dark:border-[#2d6a4f]/50 bg-[#cbead9]/30 dark:bg-[#1a382b]/40 p-4 text-xs text-[#16282d] dark:text-[#e5ede9]">
          <Loader2 className="h-4 w-4 animate-spin text-[#496457] dark:text-[#95d5b2] shrink-0" />
          <div className="flex flex-col gap-0.5">
            <span className="font-semibold">
              {DEMO_EVIDENCE_ACCEPT ? 'Menyimpan Bukti Karya...' : 'Menganalisis Bukti Karya...'}
            </span>
            <p className="text-[11px] text-[#496457] dark:text-[#95d5b2]">
              {DEMO_EVIDENCE_ACCEPT
                ? 'Bukti sedang disimpan dan akan langsung ditandai terverifikasi tanpa analisis AI.'
                : 'Sistem sedang mengekstraksi konten bukti dan menilainya dengan rubrik misi.'}
            </p>
          </div>
        </div>
      )}

      {/* Rejection / Inconclusive Feedback */}
      {proof?.rejection_reason && !isPending && (
        <div
          className={`flex items-start gap-3 rounded-xl border p-4 text-xs ${
            isRejected
              ? 'border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-300'
              : 'border-[#ebe8e1] dark:border-white/10 bg-[#f6f3ec] dark:bg-[#152327] text-[#424849] dark:text-[#c5d3cf]'
          }`}
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400 mt-0.5" />
          <div className="flex flex-col gap-1">
            <span className="font-semibold">
              {isInconclusive ? 'Bukti Belum Dapat Diverifikasi' : 'Catatan Evaluasi / Rekomendasi Perbaikan:'}
            </span>
            <p className="text-[11px] leading-relaxed">{proof.rejection_reason}</p>
          </div>
        </div>
      )}

      {/* Reupload Banner */}
      {isReuploading && showForm && (
        <div className="flex items-center justify-between rounded-xl bg-[#cbead9]/30 dark:bg-[#1a382b]/50 border border-[#496457]/20 dark:border-[#496457]/40 px-3.5 py-2">
          <span className="text-xs font-semibold text-[#496457] dark:text-[#95d5b2]">
            Mode Unggah Bukti Baru
          </span>
          <button
            type="button"
            onClick={() => {
              setIsReuploading(false);
              resetSelection();
            }}
            className="text-xs font-medium text-[#73787a] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9] hover:underline cursor-pointer"
          >
            Batal
          </button>
        </div>
      )}

      {/* Source Form */}
      {showForm && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-1.5 rounded-xl bg-[#f6f3ec] dark:bg-[#152327] p-1 w-fit text-xs">
            <button
              type="button"
              onClick={() => setSourceTab('file')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                sourceTab === 'file'
                  ? 'bg-[#16282d] dark:bg-[#2d6a4f] text-white shadow-2xs'
                  : 'text-[#73787a] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9]'
              }`}
            >
              <FileImage className="h-3.5 w-3.5" />
              Unggah Berkas
            </button>
            <button
              type="button"
              onClick={() => setSourceTab('link')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                sourceTab === 'link'
                  ? 'bg-[#16282d] dark:bg-[#2d6a4f] text-white shadow-2xs'
                  : 'text-[#73787a] dark:text-[#8ea5a0] hover:text-[#16282d] dark:hover:text-[#e5ede9]'
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
              Tautan Proyek
            </button>
          </div>

          {sourceTab === 'file' ? (
            <>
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
                  {file ? (selectedIsPdf ? <FileText className="h-5 w-5" /> : <FileImage className="h-5 w-5" />) : <Upload className="h-5 w-5" />}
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
                        Tarik berkas karya ke sini, atau klik untuk memilih
                      </span>
                      <span className="text-[11px] text-[#73787a] dark:text-[#8ea5a0]">
                        Mendukung PDF, JPEG, PNG, atau WebP (Maksimal 10 MiB)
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
                  {file ? 'Ganti Berkas' : 'Pilih Berkas Dari Komputer'}
                </Button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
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
                    {DEMO_EVIDENCE_ACCEPT ? 'Menyimpan Bukti Karya...' : 'Menyimpan & Menganalisis Bukti...'}
                  </>
                ) : (
                  <>
                    <Sparkles className="mr-2 h-4 w-4 text-[#cbead9]" />
                    {DEMO_EVIDENCE_ACCEPT
                      ? proof ? 'Unggah Bukti Baru' : 'Unggah Bukti Karya'
                      : proof ? 'Unggah & Analisis Bukti Baru' : 'Unggah & Analisis Bukti Karya'}
                  </>
                )}
              </Button>
            </>
          ) : (
            <form onSubmit={handleLinkSubmit} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="project-link" className="text-xs font-semibold text-[#16282d] dark:text-[#e5ede9]">
                  Tautan proyek / karya publik
                </label>
                <input
                  id="project-link"
                  type="url"
                  inputMode="url"
                  required
                  maxLength={2048}
                  value={linkUrl}
                  onChange={e => setLinkUrl(e.target.value)}
                  placeholder="https://github.com/username/proyek atau https://proyek-anda.com"
                  className="h-10 w-full rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#152327] px-3 text-xs text-[#16282d] dark:text-[#e5ede9] placeholder:text-[#73787a] dark:placeholder:text-[#8ea5a0] focus:border-[#496457] dark:focus:border-[#52b788] focus:outline-none focus:ring-1 focus:ring-[#496457] dark:focus:ring-[#52b788]"
                />
                <p className="text-[11px] text-[#73787a] dark:text-[#8ea5a0] leading-relaxed">
                  {DEMO_EVIDENCE_ACCEPT
                    ? 'Gunakan tautan proyek publik (repository, demo, dokumentasi, atau portofolio). Mode demo: tautan tidak dibuka atau dianalisis AI.'
                    : 'Gunakan tautan publik yang dapat diakses tanpa login (repository, demo, dokumentasi, atau portofolio). Halaman yang memerlukan login tidak dapat diverifikasi.'}
                </p>
              </div>

              <Button
                type="submit"
                disabled={busy || !linkUrl.trim()}
                className="w-full bg-[#16282d] dark:bg-[#2d6a4f] hover:bg-[#2c3e43] dark:hover:bg-[#3b8564] text-white text-xs font-bold rounded-xl h-10 shadow-2xs"
              >
                {busy ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {DEMO_EVIDENCE_ACCEPT ? 'Menyimpan Tautan Proyek...' : 'Mengirim & Menganalisis Tautan...'}
                  </>
                ) : (
                  <>
                    <Link2 className="mr-2 h-4 w-4 text-[#cbead9]" />
                    Kirim Tautan Proyek
                  </>
                )}
              </Button>
            </form>
          )}
        </div>
      )}

      {/* Completion Banner */}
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
              <>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                Unggah Bukti Lain
              </>
            )}
          </Button>
        </div>
      )}

      {/* Help Footer */}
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
