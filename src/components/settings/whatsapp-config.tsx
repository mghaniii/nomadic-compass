'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Loader2,
  Phone,
  ArrowUpRight,
  ShieldCheck,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { toast } from '@/components/ui/app-toast';

import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { glassCard } from './surfaces';
import { Badge } from '@/components/ui/badge';
import { SettingsPanelHead } from './settings-panel-head';
import { WaIdentityDialog } from '@/components/horizon/wa-identity-dialog';

/**
 * Format phone number for display, mirroring the HorizonHeader
 * convention: +62 812-****-8821.
 */
function formatWaNumber(phone?: string | null): string {
  if (!phone) return 'Belum Ditautkan';
  const clean = phone.replace(/\s+/g, '');
  if (clean.length >= 10) {
    return clean.replace(/(\+?\d{2,4})(\d{3,4})\d{3,4}(\d{3,4})/, '$1 $2-****-$4');
  }
  return phone;
}

type LoadState = 'loading' | 'ok' | 'error';

/**
 * Learner-facing WhatsApp connection panel.
 *
 * Status comes from `/api/horizon/whatsapp/status`, which reads
 * `whatsapp_identities` with the service-role client (the table is server-only
 * under RLS — migration 025) and repairs a misfiled identity row in the same
 * request. This replaced the previous practice of piggybacking on the whole
 * dashboard aggregate, where any unrelated query failure silently fell back to
 * `whatsappNumber: null` and the panel reported "Offline" for a connected
 * learner.
 */
export function WhatsAppConfig() {
  const { learner, learnerLoading } = useAuth();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [phone, setPhone] = useState<string | null>(null);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  // Set after a successful link so the UI re-fetches immediately instead of
  // waiting for the dialog's own window.location.reload().
  const [justLinked, setJustLinked] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/horizon/whatsapp/status', {
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
      });
      const json = await res.json();
      if (json?.success && json?.data) {
        return { phone: (json.data.phoneNumber as string | null) ?? null, state: 'ok' as LoadState };
      }
      return { phone: null, state: 'error' as LoadState };
    } catch {
      return { phone: null, state: 'error' as LoadState };
    }
  }, []);

  const applyStatus = useCallback(
    async (result: { phone: string | null; state: LoadState }) => {
      setPhone(result.phone);
      setLoadState(result.state);
    },
    []
  );

  useEffect(() => {
    if (learnerLoading) return;
    let cancelled = false;
    // No setState before the first await keeps this off the
    // set-state-in-effect path; `cancelled` discards late results on unmount.
    void (async () => {
      const result = await loadStatus();
      if (cancelled) return;
      void applyStatus(result);
    })();
    return () => {
      cancelled = true;
    };
  }, [learnerLoading, justLinked, loadStatus, applyStatus]);

  const handleRetry = useCallback(async () => {
    setLoadState('loading');
    void applyStatus(await loadStatus());
  }, [loadStatus, applyStatus]);

  const isConnected = loadState === 'ok' && !!phone && phone.trim().length > 5;
  const displayNumber = formatWaNumber(phone);

  const handleSuccess = (updated: { name: string; phone: string }) => {
    setPhone(updated.phone);
    setJustLinked((v) => !v);
    toast.success('WhatsApp terhubung', {
      description: `Akun terhubung ke ${updated.phone}.`,
    });
  };

  if (learnerLoading || loadState === 'loading') {
    return (
      <section className="animate-in fade-in-50 duration-200">
        <SettingsPanelHead
          title="WhatsApp connection"
          description="Status kanal pembelajaran WhatsApp Anda."
        />
        <div className="flex items-center justify-center py-12">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-2xl animate-in fade-in-50 duration-200">
      <SettingsPanelHead
        title="WhatsApp connection"
        description="Status kanal pembelajaran WhatsApp Anda. Hermes mengirim misi dan prompt refleksi melalui kanal ini."
      />

      <div className="space-y-4">
        {/* Connection Status */}
<Card className={glassCard}>
            <CardContent className="space-y-4 pt-6">
              <div className="flex items-center gap-3">
                <div
                  className={`flex size-10 items-center justify-center rounded-xl ${
                    isConnected
                      ? 'bg-secondary/15 text-secondary'
                      : 'bg-muted text-muted-foreground'
                  }`}
              >
                {isConnected ? (
                  <CheckCircle2 className="size-5" />
                ) : (
                  <XCircle className="size-5" />
                )}
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    {isConnected ? 'WhatsApp Terhubung' : 'WhatsApp Belum Ditautkan'}
                  </h3>
                  <Badge variant={isConnected ? 'secondary' : 'outline'}>
                    {isConnected ? 'Aktif' : 'Offline'}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {isConnected
                    ? `Terhubung ke ${displayNumber}`
                    : 'Hubungkan nomor WhatsApp Anda untuk menerima misi dan prompt refleksi.'}
                </p>
              </div>
            </div>

            {loadState === 'error' ? (
              <div className="space-y-3">
                <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                  <span>
                    Gagal memeriksa status koneksi. Pastikan Anda terhubung ke
                    internet, lalu coba lagi.
                  </span>
                </div>
                <Button
                  onClick={() => loadStatus()}
                  variant="outline"
                  className="w-full sm:w-auto"
                >
                  <RefreshCw className="size-4" />
                  Coba lagi
                </Button>
              </div>
            ) : isConnected ? (
              <div className="rounded-lg border border-border bg-muted p-3 text-xs text-muted-foreground">
                Nomor Anda disimpan dengan hash SHA-256 dan hanya digunakan
                untuk sesi belajar mandiri, refleksi, dan verifikasi bukti.
              </div>
            ) : (
              <Button
                onClick={() => setDialogOpen(true)}
                className="w-full sm:w-auto"
              >
                <Phone className="size-4" />
                Hubungkan WhatsApp
              </Button>
            )}
          </CardContent>
        </Card>

        {/* Privacy Note */}
        <Card className={glassCard}>
          <CardContent className="space-y-3 pt-6">
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-secondary" />
              <h3 className="text-sm font-semibold text-foreground">
                Kedaulatan &amp; Privasi Data
              </h3>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Nomor WhatsApp Anda disimpan dalam bentuk hash SHA-256, bukan
              plaintext. Identitas hanya digunakan untuk menghubungkan sesi
              browser Anda dengan data pembelajaran — tidak dibagikan ke pihak ketiga.
            </p>
          </CardContent>
        </Card>

        {/* Quick Action */}
        <Card className={glassCard}>
          <CardContent className="pt-6">
            <a href="/inbox">
              <Button variant="outline" className="w-full justify-between">
                <span>Buka Halaman Chat Web</span>
                <ArrowUpRight className="size-4" />
              </Button>
            </a>
          </CardContent>
        </Card>
      </div>

      <WaIdentityDialog
        isOpen={dialogOpen}
        onClose={() => setDialogOpen(false)}
        currentName={learner?.display_name ?? 'Pembelajar'}
        currentPhone={phone}
        onSuccess={handleSuccess}
      />
    </section>
  );
}
