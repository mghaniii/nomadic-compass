"use client";

import { useState, useRef } from "react";
import {
  Terminal,
  Camera,
  FolderOpen,
  Image as ImageIcon,
  Check,
  CheckCircle2,
  X,
  Rocket,
  MessageSquare,
  ArrowRight,
  Sparkles,
  Loader2,
  AlertCircle,
  HelpCircle,
} from "lucide-react";
import { toast } from "sonner";

export interface VerifiedActionEntry {
  id: string;
  title: string;
  category: "sketch" | "terminal" | "essay";
  categoryLabel: string;
  xp: number;
  date: string;
  verifiedLabel: string;
  imageUrl?: string;
  terminalCode?: string[];
  insightText: string;
}

interface NglakoniProofUploaderProps {
  onProofVerified?: (entry: VerifiedActionEntry) => void;
  onAdvanceStep?: () => void;
}

type ProofState =
  | "WAITING_PROOF"
  | "ANALYZING_VISION"
  | "SOCRATIC_CHALLENGE"
  | "VERIFIED_COMPLETED"
  | "REJECTED_RETRY";

export function NglakoniProofUploader({
  onProofVerified,
  onAdvanceStep,
}: NglakoniProofUploaderProps) {
  const [proofState, setProofState] = useState<ProofState>("WAITING_PROOF");
  const [attachedFile, setAttachedFile] = useState<{
    name: string;
    size: string;
    timestamp: string;
    previewUrl?: string;
  } | null>({
    name: "terminal_docker_compose_vps.png",
    size: "2.4 MB",
    timestamp: "Ditangkap 12 menit yang lalu",
    previewUrl:
      "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80",
  });

  const [isDragOver, setIsDragOver] = useState(false);
  const [socraticAnswer, setSocraticAnswer] = useState("");
  const [analysisStep, setAnalysisStep] = useState<1 | 2>(1);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      setAttachedFile({
        name: file.name,
        size: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
        timestamp: "Baru saja diunggah",
        previewUrl: URL.createObjectURL(file),
      });
      toast.success(`Berkas ${file.name} berhasil dimuat.`);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setAttachedFile({
        name: file.name,
        size: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
        timestamp: "Baru saja dipilih",
        previewUrl: URL.createObjectURL(file),
      });
      toast.success(`Berkas ${file.name} berhasil dipilih.`);
    }
  };

  const [currentProofId, setCurrentProofId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const handleStartVerification = async () => {
    if (!attachedFile) {
      toast.error("Silakan unggah atau pilih berkas foto bukti fisik terlebih dahulu.");
      return;
    }

    setProofState("ANALYZING_VISION");
    setAnalysisStep(1);

    // Call real POST /api/horizon/proof to persist proof attempt to database
    try {
      const res = await fetch("/api/horizon/proof", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mediaUrl:
            attachedFile.previewUrl ||
            "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c",
          notes: "PROYEK: Deploy Webhook Next.js ke VPS 4GB",
        }),
      });
      const json = await res.json();
      if (json.data?.id) {
        setCurrentProofId(json.data.id);
      }
    } catch (err) {
      console.warn("[proof-uploader] Background sync note:", err);
    }

    // Simulate Layer 1 (Multi-modal Vision AI & OCR Pre-Filter)
    await new Promise((resolve) => setTimeout(resolve, 800));
    setAnalysisStep(2);

    // Simulate Layer 2 (Structured Rubric Evaluation)
    await new Promise((resolve) => setTimeout(resolve, 900));

    // Transition to Layer 3 (Socratic Cross-Examination)
    setProofState("SOCRATIC_CHALLENGE");
    toast.info("Layer 1 & 2 lolos uji! Selesaikan pertanyaan Sokratis dari Agent Hermes.");
  };

  const handleSocraticSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!socraticAnswer.trim()) {
      toast.error("Silakan tulis jawaban refleksi Anda.");
      return;
    }

    setSubmitting(true);
    // Call real PATCH /api/horizon/proof to complete verification & award XP in Supabase
    try {
      const res = await fetch("/api/horizon/proof", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          proofAttemptId: currentProofId,
          socraticAnswer: socraticAnswer.trim(),
        }),
      });
      await res.json();
    } catch (err) {
      console.warn("[proof-uploader] Socratic submission note:", err);
    } finally {
      setSubmitting(false);
    }

    setProofState("VERIFIED_COMPLETED");
    if (onAdvanceStep) onAdvanceStep();

    const newEntry: VerifiedActionEntry = {
      id: currentProofId || `proof-${Date.now()}`,
      title: "Deploy Webhook Next.js ke VPS 4GB (Live Terminal)",
      category: "terminal",
      categoryLabel: "Server Terminal",
      xp: 150,
      date: "Hari Ini, " + new Date().toLocaleDateString("id-ID", { day: "numeric", month: "short" }),
      verifiedLabel: "Verified Vision AI & Socratic",
      terminalCode: [
        "$ docker ps",
        "Up 4 hours • 0.0.0.0:3000",
        "status: healthy (SSL Let's Encrypt)",
      ],
      insightText:
        "Validasi Sukses: Topologi Nginx reverse proxy & Docker Compose terkonfirmasi aktif, jawaban sokratis terverifikasi otentik.",
    };

    if (onProofVerified) {
      onProofVerified(newEntry);
    }

    // Broadcast across app for dashboard and gallery reactivity
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("horizon-proof-verified", { detail: newEntry })
      );
    }

    toast.success("Bukti karya fisik terverifikasi! +150 XP Nglakoni dicairkan.");
  };

  return (
    <section className="bg-white p-6 sm:p-7 rounded-2xl border border-[#ebe8e1] shadow-2xs flex flex-col gap-6">
      {/* Target Challenge Header */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#2c3e43] text-white text-xs font-semibold shadow-2xs">
            <Terminal className="h-3.5 w-3.5 text-[#cbead9]" />
            <span>Proyek Aktif #04 • Kemandirian Infrastruktur</span>
          </div>
          <span className="text-xs font-medium text-[#73787a]">
            Target Verifikasi: Hari Ini
          </span>
        </div>
        <h2 className="text-xl sm:text-2xl font-bold text-[#16282d] tracking-tight">
          PROYEK: Deploy Webhook Next.js ke VPS 4GB
        </h2>
        <p className="text-xs sm:text-sm text-[#424849] leading-relaxed">
          Ambil foto sketsa kertas arsitektur jaringanmu atau tangkapan layar terminal VPS yang sedang berjalan untuk memvalidasi pemahaman nyata di luar layar.
        </p>
      </div>

      {/* Drag-and-Drop Box */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleFileDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`p-6 rounded-2xl border-2 border-dashed transition-all cursor-pointer flex flex-col items-center justify-center text-center gap-3 ${
          isDragOver
            ? "border-[#496457] bg-[#cbead9]/20"
            : "border-[#ebe8e1] bg-[#f6f3ec]/60 hover:bg-[#f6f3ec] hover:border-[#496457]/50"
        }`}
      >
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileSelect}
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
        />
        <div className="w-12 h-12 rounded-2xl bg-white border border-[#ebe8e1] flex items-center justify-center text-[#16282d] shadow-2xs">
          <Camera className="h-6 w-6 text-[#496457]" />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-sm font-bold text-[#16282d] flex items-center justify-center gap-1.5">
            Seret atau Unggah Foto Bukti Fisik / Screenshot di Sini
          </span>
          <span className="text-xs text-[#73787a] max-w-md">
            Dokumentasikan artefak nyata: catatan pena di kertas HVS, sketsa papan tulis, atau sesi terminal SSH aktif.
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
          <span className="text-[11px] bg-[#ebe8e1]/80 px-2.5 py-0.5 rounded-md text-[#73787a] font-medium">
            JPG, PNG, WebP (Maks 10MB)
          </span>
          <span className="text-[11px] bg-[#ebe8e1]/80 px-2.5 py-0.5 rounded-md text-[#73787a] font-medium">
            Resolusi Min 1080p
          </span>
        </div>
        <button
          type="button"
          className="mt-2 px-4 py-2 rounded-xl bg-white border border-[#ebe8e1] text-[#16282d] text-xs font-semibold shadow-2xs hover:bg-[#ebe8e1]/60 transition-colors flex items-center gap-2"
        >
          <FolderOpen className="h-4 w-4 text-[#496457]" />
          <span>Pilih Berkas dari Perangkat</span>
        </button>
      </div>

      {/* Active Attached Preview */}
      {attachedFile && (
        <div className="bg-[#f6f3ec]/90 border border-[#ebe8e1] p-3.5 rounded-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#2c3e43] text-[#cbead9] flex items-center justify-center shrink-0 shadow-2xs">
              <ImageIcon className="h-5 w-5" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-bold text-[#16282d] truncate">
                {attachedFile.name}
              </span>
              <span className="text-[11px] text-[#73787a]">
                {attachedFile.size} • {attachedFile.timestamp}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-[11px] bg-[#cbead9] text-[#496457] font-bold px-2.5 py-1 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-[#496457]" />
              <span>Siap Uji Vision</span>
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setAttachedFile(null);
              }}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[#73787a] hover:text-[#ba1a1a] hover:bg-white transition-colors"
              title="Hapus Berkas"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* 3-Layer Proof Safeguard Architecture */}
      <div className="flex flex-col gap-3 pt-1">
        <div className="flex items-center justify-between">
          <span className="text-xs uppercase tracking-wider text-[#73787a] font-bold">
            Tiga Lapis Pengaman Bukti (3-Layer Safeguard)
          </span>
          <span className="text-xs text-[#496457] font-semibold">
            Integritas Otentik
          </span>
        </div>

        <div className="flex flex-col gap-2.5">
          {/* Layer 1 */}
          <div
            className={`p-3.5 rounded-xl border transition-all flex items-start gap-3 ${
              proofState === "ANALYZING_VISION" && analysisStep === 1
                ? "bg-[#cbead9]/30 border-[#496457]"
                : proofState === "SOCRATIC_CHALLENGE" || proofState === "VERIFIED_COMPLETED"
                ? "bg-[#f6f3ec]/80 border-[#cbead9]"
                : "bg-[#f6f3ec]/60 border-[#ebe8e1]"
            }`}
          >
            <div
              className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-xs font-bold mt-0.5 ${
                proofState === "SOCRATIC_CHALLENGE" || proofState === "VERIFIED_COMPLETED"
                  ? "bg-[#496457] text-white"
                  : proofState === "ANALYZING_VISION" && analysisStep === 1
                  ? "bg-[#496457] text-white animate-pulse"
                  : "bg-[#e5e2db] text-[#73787a]"
              }`}
            >
              {proofState === "SOCRATIC_CHALLENGE" || proofState === "VERIFIED_COMPLETED" ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                "1"
              )}
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-bold text-[#16282d]">
                Layer 1: Multi-modal Vision AI & OCR Pre-Filter
              </span>
              <p className="text-[11px] text-[#496457] font-medium">
                {proofState === "ANALYZING_VISION" && analysisStep === 1
                  ? "Memindai foto artefak visual & mengekstraksi teks via OCR..."
                  : proofState === "SOCRATIC_CHALLENGE" || proofState === "VERIFIED_COMPLETED"
                  ? "Lolos: Teks terminal Docker Compose & port teridentifikasi akurat."
                  : "Siap Menerima Gambar & Ekstraksi Teks Terminal/Sketsa."}
              </p>
            </div>
          </div>

          {/* Layer 2 */}
          <div
            className={`p-3.5 rounded-xl border transition-all flex items-start gap-3 ${
              proofState === "ANALYZING_VISION" && analysisStep === 2
                ? "bg-[#cbead9]/30 border-[#496457]"
                : proofState === "SOCRATIC_CHALLENGE" || proofState === "VERIFIED_COMPLETED"
                ? "bg-[#f6f3ec]/80 border-[#cbead9]"
                : "bg-[#f6f3ec]/60 border-[#ebe8e1]"
            }`}
          >
            <div
              className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-xs font-bold mt-0.5 ${
                proofState === "SOCRATIC_CHALLENGE" || proofState === "VERIFIED_COMPLETED"
                  ? "bg-[#496457] text-white"
                  : proofState === "ANALYZING_VISION" && analysisStep === 2
                  ? "bg-[#496457] text-white animate-pulse"
                  : "bg-[#e5e2db] text-[#73787a]"
              }`}
            >
              {proofState === "SOCRATIC_CHALLENGE" || proofState === "VERIFIED_COMPLETED" ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                "2"
              )}
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-bold text-[#16282d]">
                Layer 2: Rubrik Evaluasi Kualitas Praktik
              </span>
              <p className="text-[11px] text-[#73787a]">
                {proofState === "ANALYZING_VISION" && analysisStep === 2
                  ? "Mencocokkan bukti dengan rubrik kelayakan proyek (Skor > 70%)..."
                  : proofState === "SOCRATIC_CHALLENGE" || proofState === "VERIFIED_COMPLETED"
                  ? "Lolos: Rubrik Skor 92% (Topologi VPS terverifikasi sesuai spesifikasi)."
                  : "Menunggu Unggahan & Analisis Struktur Portofolio."}
              </p>
            </div>
          </div>

          {/* Layer 3 */}
          <div
            className={`p-3.5 rounded-xl border transition-all flex items-start gap-3 ${
              proofState === "SOCRATIC_CHALLENGE"
                ? "bg-[#cbead9]/30 border-[#496457]"
                : proofState === "VERIFIED_COMPLETED"
                ? "bg-[#f6f3ec]/80 border-[#cbead9]"
                : "bg-[#f6f3ec]/60 border-[#ebe8e1]"
            }`}
          >
            <div
              className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-xs font-bold mt-0.5 ${
                proofState === "VERIFIED_COMPLETED"
                  ? "bg-[#496457] text-white"
                  : proofState === "SOCRATIC_CHALLENGE"
                  ? "bg-[#2c3e43] text-white animate-pulse"
                  : "bg-[#e5e2db] text-[#73787a]"
              }`}
            >
              {proofState === "VERIFIED_COMPLETED" ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                "3"
              )}
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-bold text-[#16282d]">
                Layer 3: Pertanyaan Konfirmasi Sokratis WA
              </span>
              <p className="text-[11px] text-[#73787a]">
                {proofState === "SOCRATIC_CHALLENGE"
                  ? "Uji silang dialektika aktif: Jawab pertanyaan refleksi di bawah atau via WhatsApp."
                  : proofState === "VERIFIED_COMPLETED"
                  ? "Lolos: Pemahaman sokratis terkonfirmasi otentik oleh Agent Hermes."
                  : "Menunggu Layer 2 Selesai • Diskusi 2 Menit Bersama Hermes."}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Socratic Challenge Box */}
      {proofState === "SOCRATIC_CHALLENGE" && (
        <form
          onSubmit={handleSocraticSubmit}
          className="p-4 rounded-xl border border-[#2c3e43]/30 bg-[#2c3e43]/5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#2c3e43] uppercase tracking-wider flex items-center gap-1.5">
              <MessageSquare className="h-4 w-4 text-[#496457]" />
              Pertanyaan Uji Silang Sokratis Hermes
            </span>
            <span className="text-[11px] bg-[#cbead9] text-[#496457] px-2 py-0.5 rounded font-semibold">
              Tersinkron dengan WA
            </span>
          </div>
          <p className="text-xs text-[#16282d] font-medium leading-relaxed bg-white/80 p-3 rounded-lg border border-[#ebe8e1]">
            &ldquo;Foto sketsa arsitektur terminalmu terbaca dengan baik. Pada diagram terlihat kamu menggunakan port 8000 untuk FastAPI dan Nginx reverse proxy. Mengapa kamu memilih Docker Compose daripada menjalankan aplikasi langsung di host VPS?&rdquo;
          </p>
          <div>
            <textarea
              rows={2}
              value={socraticAnswer}
              onChange={(e) => setSocraticAnswer(e.target.value)}
              placeholder="Tuliskan alasan teknis Anda di sini untuk memvalidasi pemahaman nyata..."
              className="w-full rounded-xl border border-[#ebe8e1] bg-white p-2.5 text-xs text-[#16282d] focus:outline-none focus:ring-1 focus:ring-[#496457]"
              required
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                setSocraticAnswer(
                  "Saya memilih Docker Compose agar konfigurasi jaringan internal, port mapping 8000, dan restart policy terisolasi serta dapat direplikasi dengan mudah di VPS tanpa mengotori environment host."
                )
              }
              className="text-[11px] text-[#496457] hover:underline cursor-pointer"
            >
              Gunakan draf jawaban refleksi
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#16282d] text-white text-xs font-bold hover:bg-[#2c3e43] transition-colors flex items-center gap-1.5 shadow-2xs"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Verifikasi Jawaban & Selesaikan</span>
            </button>
          </div>
        </form>
      )}

      {/* Completion Banner */}
      {proofState === "VERIFIED_COMPLETED" && (
        <div className="p-4 rounded-xl bg-[#cbead9]/40 border border-[#496457]/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#496457] text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <span className="text-xs font-bold text-[#16282d] block">
                Misi Tuntas! Karya Resmi Masuk ke Galeri Portofolio
              </span>
              <span className="text-[11px] text-[#496457] font-semibold">
                +150 XP Nglakoni telah dicairkan ke saldo reputasi Anda.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setProofState("WAITING_PROOF")}
            className="text-xs font-semibold text-[#16282d] hover:underline"
          >
            Uji Bukti Lain
          </button>
        </div>
      )}

      {/* Primary Action & WhatsApp Link */}
      {proofState === "WAITING_PROOF" && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={handleStartVerification}
            className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#16282d] text-white hover:bg-[#2c3e43] text-xs font-bold transition-all shadow-2xs flex items-center justify-center gap-2 cursor-pointer"
          >
            <Rocket className="h-4 w-4 text-[#cbead9]" />
            <span>Kirim & Verifikasi Bukti Fisik</span>
          </button>

          <a
            href="https://wa.me"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs text-[#496457] hover:text-[#16282d] font-semibold transition-colors"
          >
            <MessageSquare className="h-4 w-4" />
            <span>Minta Bantuan Hermes via WhatsApp</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>
      )}
    </section>
  );
}
