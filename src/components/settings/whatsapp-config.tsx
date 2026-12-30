'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCheck,
  Clock,
  Compass,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { WaIdentityDialog } from '@/components/horizon/wa-identity-dialog';
import { WhatsAppIcon } from './whatsapp-icon';
import { loadStatus } from './whatsapp-status';
import {
  stack,
  panel,
  PanelTitle,
  QuietHours,
  muted,
  primary,
  ChatLink,
} from './settings-ui';

function PhonePreview() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute right-[3%] -bottom-[110px] hidden size-[408px] rounded-full border border-[#99ddc9] text-[#133c36] @max-4xl:origin-bottom-right @max-4xl:scale-75 @2xl:block"
    >
      <div className="absolute inset-7 rounded-full border border-dashed border-[#7dcdb5]" />
      <div className="absolute inset-14 rounded-full bg-[#b4ead9]" />
      <div className="absolute top-14 left-[120px] h-[340px] w-[184px] rotate-[8deg] overflow-hidden rounded-[32px] border-[6px] border-[#133d37] bg-[#f1faf7] shadow-lg">
        <div className="border-b border-[#d9ede5] bg-white p-3 pt-1">
          <div className="mx-auto mb-1 h-2.5 w-12 rounded-full bg-[#133d37]" />
          <div className="flex items-center gap-2 text-sm font-bold">
            <Compass className="size-7 rounded-lg bg-[#007c60] p-1 text-white" />
            Hermes
          </div>
        </div>
        <div className="m-4 mr-6 rounded-2xl rounded-tl-sm bg-white p-3 text-xs shadow-sm">
          <b className="text-[#007759]">Refleksi hari ini</b>
          <p className="mt-2">Apa yang kamu pelajari hari ini?</p>
          <p className="text-right text-[10px]">19.00</p>
        </div>
        <div className="mr-4 ml-auto w-14 rounded-2xl rounded-tr-sm bg-[#c3efde] py-1 text-center tracking-widest text-[#319073]">
          •••
        </div>
      </div>
      <WhatsAppIcon className="absolute top-[104px] left-16 size-[74px] -rotate-[10deg] rounded-[20px] border-4 border-white bg-[#12b968] p-3 text-white shadow-md" />
      <CheckCheck className="absolute top-[181px] right-16 h-12 w-[76px] rotate-[8deg] rounded-2xl rounded-br-sm bg-[#037b60] p-2 text-white shadow-lg" />
      <Sparkles className="absolute top-20 right-12 text-emerald-700" />
      <Sparkles className="absolute top-56 left-14 size-4 text-emerald-700" />
    </div>
  );
}
export function WhatsAppConfig() {
  const { learner, learnerLoading } = useAuth();
  const [open, setOpen] = useState(false);
  const [revision, reload] = useState(0);
  const [status, setStatus] = useState<Awaited<
    ReturnType<typeof loadStatus>
  > | null>(null);
  useEffect(() => {
    if (learnerLoading) return;
    const controller = new AbortController();
    void loadStatus(controller.signal).then((result) => {
      if (!controller.signal.aborted) setStatus(result);
    });
    return () => controller.abort();
  }, [learnerLoading, learner?.id, revision]);
  const phone = status?.phone;
  const failed = status?.state === 'error';
  return (
    <div className={stack}>
      <section className="relative isolate flex min-h-[282px] items-center overflow-hidden rounded-2xl border border-[#c8e9dc] bg-linear-to-r from-[#f2fcf8] to-[#d1f1e6] p-6 shadow-xs @3xl:px-[38px] dark:border-white/10 dark:from-[#16312e] dark:to-[#174b41]">
        <div className="relative z-10 @2xl:w-[55%] @4xl:w-1/2">
          <span
            role="status"
            className={
              'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[13px] font-semibold ' +
              (phone
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-[#ffdc99] bg-[#fff6df] text-[#995400]')
            }
          >
            <span className="size-1.5 rounded-full bg-current" />
            {!status
              ? 'Memeriksa…'
              : failed
                ? 'Gagal diperiksa'
                : phone
                  ? 'Terhubung'
                  : 'Belum terhubung'}
          </span>
          <h2 className="mt-4 text-2xl font-bold tracking-[-.045em] text-[#113d33] @2xl:text-[28px] dark:text-white">
            {phone
              ? 'WhatsApp terhubung'
              : failed
                ? 'Periksa koneksi WhatsApp'
                : 'Hubungkan WhatsApp'}
          </h2>
          <p className="mt-2.5 max-w-[435px] leading-[26px] text-[#41665b] dark:text-[#c1ddd6]">
            {failed
              ? 'Status koneksi belum tersedia. Periksa koneksi internet dan coba lagi.'
              : phone
                ? 'Nomor berakhiran ' +
                  phone.slice(-4) +
                  ' terhubung untuk misi belajar dan refleksi dari Hermes.'
                : 'Terima misi belajar dan pertanyaan refleksi dari Hermes langsung di WhatsApp.'}
          </p>
          {status && (
            <button
              type="button"
              className={primary + ' mt-[25px]'}
              onClick={() => {
                if (failed) {
                  setStatus(null);
                  reload((v) => v + 1);
                } else setOpen(true);
              }}
            >
              {failed ? (
                <RefreshCw size={16} />
              ) : (
                <WhatsAppIcon className="size-[17px]" />
              )}
              {failed
                ? 'Coba lagi'
                : phone
                  ? 'Perbarui nomor'
                  : 'Hubungkan WhatsApp'}
            </button>
          )}
        </div>
        <PhonePreview />
      </section>
      <div className="grid gap-[var(--panel-gap)] @3xl:grid-cols-[1.32fr_1fr]">
        <section className={panel}>
          <PanelTitle tone="blue" icon={ShieldCheck}>
            Privasi data
          </PanelTitle>
          <p className={muted + ' mt-4 leading-[26px]'}>
            Nomor WhatsApp digunakan untuk menghubungkan akun dengan sesi
            belajar dan mengirim pengingat. Di halaman ini, hanya empat digit
            terakhir yang ditampilkan setelah nomor terhubung.
          </p>
        </section>
        <section className={panel}>
          <PanelTitle tone="purple" icon={Moon}>
            Jam bebas gangguan
          </PanelTitle>
          <p className="mt-4 text-2xl font-bold tracking-tight">
            <QuietHours learner={learner} />
          </p>
          <p className={muted + ' mt-2'}>
            Notifikasi dijeda selama jam istirahat.
          </p>
          <Link
            href="/settings?tab=profile"
            className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-[#00775b] hover:underline dark:text-emerald-300"
          >
            <Clock size={16} />
            Atur jadwal di profil
          </Link>
        </section>
      </div>
      <ChatLink
        title="Belajar lewat web"
        description="Kamu tetap bisa berdialog dengan Hermes tanpa menghubungkan WhatsApp."
      />
      {open && (
        <WaIdentityDialog
          isOpen={open}
          currentName={learner?.display_name ?? 'Pembelajar'}
          currentPhone={phone ?? null}
          onClose={() => setOpen(false)}
          onSuccess={({ phone }) => {
            setStatus({ state: 'ok', phone });
            reload((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}
