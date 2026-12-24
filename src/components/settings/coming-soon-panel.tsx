"use client";

import { Bell, Palette, CheckCircle2, Loader2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { glassCard } from './surfaces';
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { SettingsPanelHead } from "./settings-panel-head";
import { toast } from '@/components/ui/app-toast';

const COMING_SOON_FEATURES = [
  { icon: "sun", label: "Mode Terang / Gelap / Sistem", desc: "Ikuti preferensi sistem atau atur manual" },
  { icon: "palette", label: "8+ Warna Aksyen", desc: "Dari hijau hutan hingga ungu malam" },
  { icon: "grid", label: "Kepadatan Visual", desc: "Mode Kompak atau Nyaman untuk membaca" },
  { icon: "eye", label: "Reduced Motion", desc: "Matikan animasi untuk kenyamanan aksesibilitas" },
  { icon: "cloud", label: "Sinkronisasi Cloud", desc: "Preferensi ikut Anda ke perangkat lain (nanti)" },
];

function FeatureRow({ label, desc }: { label: string; desc: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted">
        <CheckCircle2 className="h-4 w-4 text-secondary" />
      </div>
      <div>
        <div className="text-sm font-medium text-foreground">{label}</div>
        <div className="text-xs text-muted-foreground">{desc}</div>
      </div>
    </div>
  );
}

export function ComingSoonPanel() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleNotify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes("@")) {
      toast.error("Email tidak valid");
      return;
    }
    setSubmitting(true);
    try {
      // TODO: integrate with Supabase notification_preferences table
      await new Promise((r) => setTimeout(r, 800));
      setSubmitted(true);
      toast.success("Terdaftar!", { description: "Kami akan beritahu Anda saat fitur siap." });
    } catch {
      toast.error("Gagal mendaftar, coba lagi nanti");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="max-w-2xl animate-in fade-in-50 duration-200">
      <SettingsPanelHead
        title="Personalisasi Tampilan"
        description="Fitur ini sedang disempurnakan agar ruang belajar Anda terasa benar-benar milik Anda."
      />

      <div className="space-y-6">
        {/* Badge + Title */}
        <div className="flex items-center gap-3">
          <Badge variant="secondary" className="text-xs">
            Coming Soon
          </Badge>
          <h2 className="text-xl font-semibold text-foreground">
            Personalisasi Ruang Belajar Anda
          </h2>
        </div>

        {/* Description */}
        <p className="text-muted-foreground text-sm leading-relaxed">
          Kami menyempurnakan mesin tema agar ruang belajar Anda terasa benar-benar
          milik Anda. Semua perubahan diterapkan instan tanpa reload.
        </p>

        {/* Feature Preview */}
        <Card className={glassCard}>
          <CardContent className="pt-6">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground mb-4">
              <Palette className="size-4 text-secondary" />
              Yang Akan Datang
            </h3>
            <div className="space-y-3">
              {COMING_SOON_FEATURES.map((f, i) => (
                <FeatureRow key={i} label={f.label} desc={f.desc} />
              ))}
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              Target rilis: <span className="font-medium">Phase 1.1 (Q4 2026)</span>
            </p>
          </CardContent>
        </Card>

        {/* Color Swatch Preview */}
        <Card className={glassCard}>
          <CardContent className="pt-6">
            <h3 className="text-sm font-semibold text-foreground mb-3">
              Pratinjau Warna Aksyen
            </h3>
            <div className="flex flex-wrap gap-2">
              {[
                "oklch(0.55 0.18 150)",
                "oklch(0.6 0.2 250)",
                "oklch(0.65 0.18 30)",
                "oklch(0.5 0.22 280)",
                "oklch(0.55 0.15 100)",
                "oklch(0.6 0.16 340)",
              ].map((color, i) => (
                <div
                  key={i}
                  className="h-10 w-10 rounded-lg shrink-0"
                  style={{ background: color, boxShadow: "inset 0 0 0 1px oklch(1 0 0 / 0.1)" }}
                  title={`Aksen ${i + 1}`}
                />
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Notify Form */}
        <Card className="border-amber-500/30 bg-amber-50/50 dark:bg-amber-950/20">
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-sm font-medium text-amber-800 dark:text-amber-200 mb-3">
              <Bell className="size-4" />
              <span>Dapatkan Notifikasi Saat Siap</span>
            </div>
            <form onSubmit={handleNotify} className="flex flex-col sm:flex-row gap-2">
              <Input
                type="email"
                placeholder="email@anda.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitted || submitting}
                className="flex-1"
                aria-label="Email untuk notifikasi"
              />
              <Button
                type="submit"
                disabled={submitted || submitting}
                variant={submitted ? "secondary" : "default"}
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Mendaftarkan...
                  </>
                ) : submitted ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 mr-2" />
                    Terdaftar
                  </>
                ) : (
                  "Beritahu Saya"
                )}
              </Button>
            </form>
            {submitted && (
              <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
                Kami akan mengirim email ke <strong>{email}</strong> saat fitur dirilis.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}