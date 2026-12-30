'use client';
import { useState } from 'react';
import { Laptop, LogOut } from 'lucide-react';
import { toast } from '@/components/ui/app-toast';
import { createClient } from '@/lib/supabase/client';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { panel, muted, secondary, PanelTitle } from './settings-ui';

export function SessionsCard() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  async function signOut() {
    setBusy(true);
    try {
      const { error } = await createClient().auth.signOut({ scope: 'global' });
      if (error) throw error;
      window.location.href = '/login';
    } catch {
      toast.error('Gagal mengakhiri sesi. Silakan coba lagi.');
      setBusy(false);
    }
  }
  const danger =
    secondary +
    ' border-[#f6bab6]! text-[#c83835] hover:bg-red-50! dark:text-red-300 dark:hover:bg-red-950!';
  return (
    <section className={panel}>
      <PanelTitle icon={Laptop} tone="blue">
        Sesi aktif
      </PanelTitle>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <p className={muted}>
          Keluar dari semua perangkat yang terhubung ke akunmu, termasuk
          perangkat ini.
        </p>
        <button type="button" className={danger} onClick={() => setOpen(true)}>
          <LogOut size={16} />
          Keluar dari semua perangkat
        </button>
      </div>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogTitle>Keluar dari semua perangkat?</DialogTitle>
          <DialogDescription>
            Kamu harus masuk kembali untuk melanjutkan belajar di perangkat mana
            pun.
          </DialogDescription>
          <DialogFooter>
            <button
              type="button"
              disabled={busy}
              onClick={() => setOpen(false)}
              className={secondary}
            >
              Batal
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={signOut}
              className={danger}
            >
              {busy ? 'Keluar…' : 'Ya, keluar'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
