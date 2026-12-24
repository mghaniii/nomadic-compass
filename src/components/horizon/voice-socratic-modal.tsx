"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Mic, MicOff, X, Send, RotateCcw } from "lucide-react";
import { toast } from '@/components/ui/app-toast';

interface VoiceSocraticModalProps {
  isOpen: boolean;
  onClose: () => void;
  contextQuestion?: string;
  onAnswerSubmitted?: (transcript: string) => Promise<void> | void;
  isSubmitting?: boolean;
}

export function VoiceSocraticModal({
  isOpen,
  onClose,
  contextQuestion = "Jelaskan pemahaman nalar Anda terhadap materi ini?",
  onAnswerSubmitted,
  isSubmitting = false,
}: VoiceSocraticModalProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  const stopRecognition = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (isRecording) {
      timerRef.current = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isRecording]);

  // Clean up timer and recognition when component unmounts
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      stopRecognition();
    };
  }, [stopRecognition]);

  if (!isOpen) return null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const hasSpeechApi = typeof window !== "undefined" && Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

  const handleToggleRecord = () => {
    if (!hasSpeechApi) {
      toast.info("Browser Anda tidak mendukung Web Speech API. Silakan ketik langsung jawaban Anda.");
      return;
    }

    if (!isRecording) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        const recognition = new SpeechRecognition();
        recognition.lang = "id-ID";
        recognition.continuous = true;
        recognition.interimResults = true;

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        recognition.onresult = (event: any) => {
          let currentTranscript = "";
          for (let i = 0; i < event.results.length; i++) {
            currentTranscript += event.results[i][0].transcript;
          }
          if (currentTranscript.trim()) {
            setTranscript(currentTranscript.trim());
          }
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        recognition.onerror = (event: any) => {
          console.warn("[VoiceSocraticModal] Speech recognition error:", event.error);
          setIsRecording(false);
          if (event.error === "not-allowed") {
            toast.error("Izin mikrofon ditolak. Izinkan akses mikrofon atau ketik langsung jawaban Anda.");
          } else if (event.error !== "no-speech") {
            toast.error(`Perekaman suara terhenti: ${event.error}. Anda dapat mengetik langsung.`);
          }
        };

        recognition.onend = () => {
          setIsRecording(false);
        };

        recognitionRef.current = recognition;
        setRecordingSeconds(0);
        recognition.start();
        setIsRecording(true);
        toast.info("Mikrofon aktif. Silakan berbicara...");
      } catch (err) {
        console.error("[VoiceSocraticModal] Failed to start speech recognition:", err);
        setIsRecording(false);
        toast.error("Tidak dapat memulai perekaman audio. Silakan ketik langsung jawaban Anda.");
      }
    } else {
      stopRecognition();
      setIsRecording(false);
      toast.success("Rekaman suara selesai. Silakan tinjau dan kirim jawaban Anda.");
    }
  };

  const handleSend = async () => {
    const trimmed = transcript.trim();
    if (!trimmed) {
      toast.error("Silakan rekam suara atau ketik jawaban Anda terlebih dahulu.");
      return;
    }
    if (trimmed.length < 10) {
      toast.error("Jawaban terlalu singkat (minimal 10 karakter untuk evaluasi nalar Sokratis).");
      return;
    }
    if (onAnswerSubmitted) {
      await onAnswerSubmitted(trimmed);
    }
  };

  const handleClose = () => {
    stopRecognition();
    setIsRecording(false);
    setTranscript("");
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-stone-900/60 backdrop-blur-md transition-opacity duration-200"
        onClick={handleClose}
      />

      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-[#e5e2db] bg-white p-6 sm:p-7 shadow-2xl animate-in zoom-in-95 duration-200 flex flex-col gap-5">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#f0eee6] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#cbead9] text-[#496457]">
              <Mic className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#16282d]">
                Uji Pemahaman Sokratis
              </h3>
              <p className="text-[11px] text-[#73787a]">
                Rekam Suara atau Ketik Nalar untuk Dievaluasi Server
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-[#73787a] hover:bg-[#f6f3ec] hover:text-[#16282d] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Context Question Box */}
        <div className="rounded-xl border border-[#ebe8e1] bg-[#f6f3ec]/60 p-4 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#69250f]">
            Pertanyaan Refleksi Sokratis:
          </span>
          <p className="text-xs font-semibold text-[#16282d] leading-relaxed">
            &ldquo;{contextQuestion}&rdquo;
          </p>
        </div>

        {/* Mic Visualizer & Record Button */}
        <div className="flex flex-col items-center justify-center gap-3 py-2">
          <button
            type="button"
            onClick={handleToggleRecord}
            disabled={isSubmitting}
            className={`relative flex h-20 w-20 items-center justify-center rounded-full transition-all cursor-pointer ${
              isRecording
                ? "bg-[#69250f] text-white shadow-lg ring-4 ring-[#ffdbd0] scale-105"
                : "bg-[#16282d] text-white hover:bg-[#2c3e43] shadow-md"
            } disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            {isRecording && (
              <span className="absolute h-full w-full rounded-full bg-[#69250f]/40 animate-ping" />
            )}
            {isRecording ? (
              <MicOff className="h-8 w-8 relative z-10" />
            ) : (
              <Mic className="h-8 w-8 relative z-10 text-[#cbead9]" />
            )}
          </button>

          <div className="flex flex-col items-center gap-1 text-center">
            <span className="text-xs font-semibold text-[#16282d]">
              {isRecording
                ? `Merekam... (${recordingSeconds}s) • Klik untuk Berhenti`
                : hasSpeechApi
                ? transcript
                  ? "Suara Terdeteksi • Anda dapat mengedit teks di bawah"
                  : "Klik Mikrofon untuk Berbicara, atau Ketik Langsung di Bawah"
                : "Input Teks Langsung (Web Speech tidak aktif)"}
            </span>
            <span className="text-[11px] text-[#73787a]">
              Evaluasi nalar diverifikasi secara objektif oleh server
            </span>
          </div>
        </div>

        {/* Transcript Box */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="transcript-box"
              className="text-[11px] font-semibold text-[#16282d]"
            >
              Jawaban Pemahaman Anda:
            </label>
            {transcript && (
              <button
                type="button"
                onClick={() => setTranscript("")}
                disabled={isSubmitting}
                className="text-[10px] text-[#73787a] hover:text-[#16282d] flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Hapus Teks</span>
              </button>
            )}
          </div>
          <textarea
            id="transcript-box"
            rows={3}
            value={transcript}
            disabled={isSubmitting}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Jelaskan nalar pemahaman Anda (minimal 10 karakter)..."
            className="w-full rounded-xl border border-[#ebe8e1] bg-[#fcf9f2] p-3 text-xs text-[#16282d] placeholder:text-[#73787a] focus:border-[#496457] focus:outline-none focus:ring-1 focus:ring-[#496457] resize-none leading-relaxed disabled:opacity-70"
          />
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#f0eee6]">
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-xl border border-[#ebe8e1] bg-white text-xs font-medium text-[#73787a] hover:bg-[#f6f3ec] transition-colors cursor-pointer disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSend}
            disabled={!transcript.trim() || isRecording || isSubmitting}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#16282d] hover:bg-[#2c3e43] text-xs font-semibold text-white shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <Send className="h-3.5 w-3.5 text-[#cbead9]" />
            <span>{isSubmitting ? "Mengevaluasi di Server..." : "Kirim untuk Evaluasi"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
