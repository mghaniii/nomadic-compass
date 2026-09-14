"use client";

import { useState } from "react";
import { X, Compass, CheckCircle2, Sparkles } from "lucide-react";

interface ReflectCompassModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitReflection: (
    notes: string,
    ratings?: { difficulty?: number; confidence?: number; energy?: number }
  ) => Promise<boolean>;
}

export function ReflectCompassModal({
  isOpen,
  onClose,
  onSubmitReflection,
}: ReflectCompassModalProps) {
  const [notes, setNotes] = useState("");
  const [difficulty, setDifficulty] = useState(3);
  const [confidence, setConfidence] = useState(4);
  const [energy, setEnergy] = useState(4);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notes.trim()) return;

    setSaving(true);
    const success = await onSubmitReflection(notes, { difficulty, confidence, energy });
    setSaving(false);

    if (success) {
      setSaved(true);
      setTimeout(() => {
        setSaved(false);
        setNotes("");
        onClose();
      }, 900);
    }
  };

  const handleClose = () => {
    setNotes("");
    setSaved(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-stone-900/60 backdrop-blur-md transition-opacity duration-200"
        onClick={handleClose}
      />

      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-[#e5e2db] bg-white p-6 shadow-2xl animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#f0eee6] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#16282d] text-[#cbead9] shadow-xs">
              <Compass className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-[14px] font-bold text-[#1c1c17]">
                Tulis Kompas Batin
              </h3>
              <p className="text-[11px] text-[#73787a]">
                Refleksi hening untuk menjernihkan fokus dan membumikan pemahaman
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1 text-[#73787a] hover:bg-[#f6f3ec] hover:text-[#1c1c17] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {saved ? (
          <div className="py-8 flex flex-col items-center justify-center gap-2 text-center animate-in fade-in duration-300">
            <CheckCircle2 className="h-10 w-10 text-[#496457]" />
            <h4 className="text-[15px] font-bold text-[#1c1c17]">
              Kompas Batin Tersimpan
            </h4>
            <p className="text-[12px] text-[#424849]">
              Renunganmu telah dicatat dan memperbarui siklus pemahaman sadar.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
            <div>
              <label
                htmlFor="reflection-notes"
                className="block text-[11px] font-semibold text-[#1c1c17] uppercase tracking-wider mb-1"
              >
                Catatan Refleksi / Renungan Hari Ini
              </label>
              <textarea
                id="reflection-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={4}
                required
                placeholder="Tuliskan apa yang kamu pelajari, kendala yang dihadapi, atau wawasan bermakna hari ini..."
                className="w-full rounded-xl border border-[#e5e2db] bg-[#fcf9f2] p-3 text-[13px] text-[#1c1c17] placeholder:text-[#73787a] focus:border-[#496457] focus:outline-none focus:ring-1 focus:ring-[#496457] transition-all resize-none"
              />
            </div>

            {/* Ratings Grid */}
            <div className="grid grid-cols-3 gap-2">
              <div>
                <span className="block text-[10px] font-semibold text-[#73787a] mb-1">
                  Tingkat Kesulitan
                </span>
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setDifficulty(val)}
                      className={`h-7 flex-1 rounded-md text-[11px] font-semibold transition-all ${
                        difficulty === val
                          ? "bg-[#16282d] text-white"
                          : "bg-[#f6f3ec] text-[#424849] hover:bg-[#ebe8e1]"
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[10px] font-semibold text-[#73787a] mb-1">
                  Kepercayaan Diri
                </span>
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setConfidence(val)}
                      className={`h-7 flex-1 rounded-md text-[11px] font-semibold transition-all ${
                        confidence === val
                          ? "bg-[#496457] text-white"
                          : "bg-[#f6f3ec] text-[#424849] hover:bg-[#ebe8e1]"
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[10px] font-semibold text-[#73787a] mb-1">
                  Tingkat Energi
                </span>
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setEnergy(val)}
                      className={`h-7 flex-1 rounded-md text-[11px] font-semibold transition-all ${
                        energy === val
                          ? "bg-[#793019] text-white"
                          : "bg-[#f6f3ec] text-[#424849] hover:bg-[#ebe8e1]"
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Submit buttons */}
            <div className="flex justify-end gap-2 pt-2 border-t border-[#f0eee6]">
              <button
                type="button"
                onClick={handleClose}
                className="px-3 py-1.5 rounded-lg border border-[#e5e2db] text-[12px] font-medium text-[#424849] hover:bg-[#f6f3ec] transition-colors"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving || !notes.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#16282d] text-white text-[12px] font-semibold hover:bg-[#203a42] disabled:opacity-50 transition-all shadow-xs"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#cbead9]" />
                <span>{saving ? "Menyimpan..." : "Simpan Kompas"}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
