"use client";

import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Phone, User, ShieldCheck, Check, Loader2, Sparkles } from "lucide-react";
import { toast } from '@/components/ui/app-toast';

interface WaIdentityDialogProps {
  isOpen: boolean;
  onClose: () => void;
  currentName?: string;
  currentPhone?: string | null;
  onSuccess?: (updated: { name: string; phone: string }) => void;
}

export function WaIdentityDialog({
  isOpen,
  onClose,
  currentName = "Pembelajar",
  currentPhone,
  onSuccess,
}: WaIdentityDialogProps) {
  const [displayName, setDisplayName] = useState(
    currentName === "Pembelajar" ? "" : currentName
  );
  const [phoneNumber, setPhoneNumber] = useState(currentPhone || "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const clean = phoneNumber.replace(/\D/g, "");
    if (clean.length < 8) {
      setErrorMsg("Nomor WhatsApp minimal harus 8 digit.");
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await fetch("/api/auth/wa-challenge/direct-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phoneNumber,
          displayName: displayName.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Gagal memperbarui nomor WhatsApp");
      }

      toast.success("Nomor WhatsApp Berhasil Ditautkan!", {
        description: `Akun terhubung ke ${data.phoneNumber}. Data riil Anda kini aktif.`,
      });

      if (onSuccess) {
        onSuccess({
          name: data.displayName,
          phone: data.phoneNumber,
        });
      }

      onClose();

      // Trigger data refresh across the platform
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("horizon-proof-verified"));
        setTimeout(() => {
          window.location.reload();
        }, 600);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Terjadi kendala sistem";
      setErrorMsg(msg);
      toast.error("Gagal Menautkan", { description: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[480px] bg-[#fcf9f2] dark:bg-[#101c1e] text-[#16282d] dark:text-[#e5ede9] border border-[#16282d]/10 dark:border-white/10 p-6 shadow-xl rounded-2xl">
        <DialogHeader className="space-y-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#2d6a4f]/10 dark:bg-[#2d6a4f]/20 text-[#2d6a4f] dark:text-[#95d5b2] flex items-center justify-center">
              <Phone className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-[#16282d] dark:text-[#e5ede9] tracking-tight">
                Tautkan Nomor WhatsApp Anda
              </DialogTitle>
              <DialogDescription className="text-xs text-[#16282d]/70 dark:text-[#8ea5a0]">
                Hubungkan identitas asli untuk mengaktifkan data riil dan kurikulum mandiri.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-[#ffdbd0] dark:bg-[#422218] text-[#793019] dark:text-[#ffb59f] text-xs font-medium border border-[#ffb59f]/60 dark:border-[#ffb59f]/30">
              {errorMsg}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="input-wa-name" className="text-xs font-semibold text-[#16282d]/80 dark:text-[#8ea5a0] flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-[#2d6a4f] dark:text-[#95d5b2]" />
              Nama Lengkap / Panggilan
            </Label>
            <Input
              id="input-wa-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Contoh: Alex Pratama"
              className="bg-white dark:bg-[#152327] border-[#16282d]/15 dark:border-white/10 text-[#16282d] dark:text-[#e5ede9] focus-visible:ring-[#2d6a4f] text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="input-wa-phone" className="text-xs font-semibold text-[#16282d]/80 dark:text-[#8ea5a0] flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-[#2d6a4f] dark:text-[#95d5b2]" />
              Nomor WhatsApp Aktif
            </Label>
            <div className="relative">
              <Input
                id="input-wa-phone"
                type="tel"
                required
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="0812-3456-7890 atau +62812..."
                className="bg-white dark:bg-[#152327] border-[#16282d]/15 dark:border-white/10 text-[#16282d] dark:text-[#e5ede9] focus-visible:ring-[#2d6a4f] text-sm font-mono"
              />
            </div>
            <p className="text-[11px] text-[#16282d]/55 dark:text-[#8ea5a0] leading-tight">
              Format lokal (08xx) atau internasional (+62xx) akan dinormalisasi secara otomatis.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-white dark:bg-[#152327] border border-[#16282d]/08 dark:border-white/10 text-xs text-[#16282d]/70 dark:text-[#8ea5a0] space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-[#2d6a4f] dark:text-[#95d5b2]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Kedaulatan &amp; Privasi Data
            </div>
            <p className="text-[11px] leading-relaxed text-[#16282d]/60 dark:text-[#8ea5a0]">
              Nomor Anda disimpan dengan enkripsi hash SHA-256 dan hanya digunakan untuk sesi belajar mandiri, refleksi, dan verifikasi bukti fisik Anda.
            </p>
          </div>

          <DialogFooter className="pt-2 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
              className="border-[#16282d]/15 dark:border-white/10 text-[#16282d]/70 dark:text-[#8ea5a0] hover:bg-[#16282d]/05 dark:hover:bg-[#152327] text-xs"
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="bg-[#2d6a4f] hover:bg-[#22523d] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Tautkan &amp; Perbarui Data</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
