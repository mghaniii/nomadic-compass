"use client";

import { useState, useEffect } from "react";
import { Eye, X, Play, RotateCcw, CheckCircle2, Sparkles } from "lucide-react";

interface MindfulBreakModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBreakCompleted?: () => void;
}

export function MindfulBreakModal({ isOpen, onClose, onBreakCompleted }: MindfulBreakModalProps) {
  const [timeLeft, setTimeLeft] = useState(20);
  const [isActive, setIsActive] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);

  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (isActive && timeLeft > 0) {
      interval = setInterval(() => {
        setTimeLeft((prev) => prev - 1);
      }, 1000);
    } else if (timeLeft === 0 && isActive) {
      setIsActive(false);
      setIsCompleted(true);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isActive, timeLeft]);

  if (!isOpen) return null;

  const handleStartTimer = () => {
    setIsCompleted(false);
    setTimeLeft(20);
    setIsActive(true);
  };

  const handleResetTimer = () => {
    setIsActive(false);
    setIsCompleted(false);
    setTimeLeft(20);
  };

  const handleClose = () => {
    if (isCompleted) {
      onBreakCompleted?.();
    }
    handleResetTimer();
    onClose();
  };

  const handleFinishAndRecalibrate = () => {
    onBreakCompleted?.();
    handleResetTimer();
    onClose();
  };

  const progressPercent = ((20 - timeLeft) / 20) * 100;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Calm Backdrop */}
      <div
        className="fixed inset-0 bg-stone-900/60 backdrop-blur-md transition-opacity duration-200"
        onClick={handleClose}
      />

      {/* Modal Content */}
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-[#e5e2db] bg-white p-6 sm:p-7 shadow-2xl animate-in zoom-in-95 duration-200 flex flex-col gap-5">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#f0eee6] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#cbead9] text-[#496457]">
              <Eye className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#16282d]">
                Jeda Sadar Sirkadian
              </h3>
              <p className="text-[11px] text-[#73787a]">
                Protokol Kesehatan Mata &amp; Otak (Aturan 20-20-20)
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

        {/* Guidance Box */}
        <div className="rounded-xl border border-[#ebe8e1] bg-[#f6f3ec]/60 p-4 text-xs text-[#424849] leading-relaxed">
          <span className="font-bold text-[#16282d] block mb-1">
            Instruksi Relaksasi:
          </span>
          Alihkan pandangan dari layar. Tatap objek tenang yang berjarak minimal 6 meter (20 kaki) di luar jendela atau sudut ruangan selama 20 detik untuk mengendurkan otot siliaris mata.
        </div>

        {/* Timer Visualization */}
        <div className="flex flex-col items-center justify-center gap-3 py-2">
          <div className="relative flex h-32 w-32 items-center justify-center">
            <svg className="h-full w-full -rotate-90" viewBox="0 0 36 36">
              <path
                className="text-[#ebe8e1]"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
              />
              <path
                className="text-[#496457] transition-all duration-1000 ease-linear"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                fill="none"
                stroke="currentColor"
                strokeDasharray={`${progressPercent}, 100`}
                strokeLinecap="round"
                strokeWidth="3"
              />
            </svg>

            <div className="absolute flex flex-col items-center justify-center text-center">
              {isCompleted ? (
                <CheckCircle2 className="h-8 w-8 text-[#496457] animate-in zoom-in-75 duration-300" />
              ) : (
                <>
                  <span className="text-3xl font-bold font-mono text-[#16282d]">
                    {timeLeft}s
                  </span>
                  <span className="text-[10px] font-semibold text-[#73787a] uppercase tracking-wider">
                    {isActive ? "Tatap Jauh" : "Siap"}
                  </span>
                </>
              )}
            </div>
          </div>

          {isCompleted && (
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#496457] bg-[#cbead9]/60 px-3 py-1.5 rounded-full animate-in fade-in text-center">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>Sesi jeda tuntas! Otot mata rileks &amp; fokus kembali segar.</span>
            </div>
          )}
        </div>

        {/* Action Controls */}
        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#f0eee6]">
          {isCompleted ? (
            <button
              type="button"
              onClick={handleFinishAndRecalibrate}
              className="inline-flex items-center gap-2 rounded-xl bg-[#496457] hover:bg-[#3d5449] px-5 py-2.5 text-xs font-semibold text-white transition-colors shadow-xs cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-[#cbead9]" />
              <span>Selesai &amp; Rekalibrasi Sesi</span>
            </button>
          ) : !isActive ? (
            <button
              type="button"
              onClick={handleStartTimer}
              className="inline-flex items-center gap-2 rounded-xl bg-[#16282d] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#2c3e43] transition-colors shadow-xs cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 text-[#cbead9]" />
              <span>Mulai Jeda 20 Detik</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleResetTimer}
              className="inline-flex items-center gap-2 rounded-xl border border-[#ebe8e1] bg-white px-4 py-2.5 text-xs font-semibold text-[#424849] hover:bg-[#f6f3ec] transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Atur Ulang</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleClose}
            className="rounded-xl border border-[#ebe8e1] bg-white px-4 py-2.5 text-xs font-medium text-[#73787a] hover:bg-[#f6f3ec] transition-colors cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
