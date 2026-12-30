'use client';
import { useState } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { toast } from '@/components/ui/app-toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { PanelTitle, panel, muted, field, primary } from './settings-ui';

const inputs = [
  ['current-password', 'Kata sandi saat ini', 'Masukkan kata sandi saat ini'],
  ['new-password', 'Kata sandi baru', 'Minimal 8 karakter'],
  ['confirm-password', 'Konfirmasi kata sandi baru', 'Ulangi kata sandi baru'],
] as const;

export function PasswordForm() {
  const { user } = useAuth();
  const [shown, setShown] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const password = String(data.get('new-password'));
    if (!user?.email) return setError('Email akun tidak tersedia.');
    if (password.length < 8) return setError('Gunakan minimal 8 karakter.');
    if (password !== data.get('confirm-password'))
      return setError('Konfirmasi kata sandi belum cocok.');
    setSaving(true);
    setError('');
    try {
      const { auth } = createClient();
      const login = await auth.signInWithPassword({
        email: user.email,
        password: String(data.get('current-password')),
      });
      if (login.error)
        return setError(
          'Verifikasi gagal. Periksa kata sandi saat ini dan coba lagi.'
        );
      const update = await auth.updateUser({ password });
      if (update.error)
        return setError('Kata sandi gagal diperbarui. ' + update.error.message);
      form.reset();
      setShown([]);
      toast.success('Kata sandi diperbarui.');
    } catch {
      setError('Periksa koneksi dan coba lagi.');
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className={panel}>
      <PanelTitle icon={KeyRound}>Ubah kata sandi</PanelTitle>
      <p className={muted + ' mt-4'}>
        Gunakan minimal 8 karakter. Kamu akan tetap masuk di perangkat ini.
      </p>
      <form onSubmit={submit} className="mt-7 grid gap-5 @xl:grid-cols-2">
        <input
          name="username"
          type="hidden"
          autoComplete="username"
          value={user?.email ?? ''}
        />
        {inputs.map(([id, label, placeholder], index) => {
          const visible = shown.includes(id);
          const Icon = visible ? EyeOff : Eye;
          return (
            <div key={id} className={index === 0 ? 'col-span-full' : ''}>
              <label htmlFor={id} className="mb-2 block text-sm font-medium">
                {label}
              </label>
              <div className="relative">
                <input
                  id={id}
                  name={id}
                  type={visible ? 'text' : 'password'}
                  className={field + ' pr-12!'}
                  required
                  disabled={saving}
                  minLength={index ? 8 : undefined}
                  autoComplete={index ? 'new-password' : 'current-password'}
                  placeholder={placeholder}
                  onChange={() => setError('')}
                />
                <button
                  type="button"
                  aria-label={
                    (visible ? 'Sembunyikan ' : 'Lihat ') + label.toLowerCase()
                  }
                  aria-pressed={visible}
                  className="absolute inset-y-0 right-0 grid w-11 place-items-center opacity-75 hover:opacity-100"
                  onClick={() =>
                    setShown(
                      visible ? shown.filter((v) => v !== id) : [...shown, id]
                    )
                  }
                >
                  <Icon size={18} />
                </button>
              </div>
            </div>
          );
        })}
        {error && (
          <p
            className="col-span-full text-sm text-red-600 dark:text-red-300"
            role="alert"
          >
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={saving}
          className={primary + ' col-span-full mt-1.5 justify-self-end'}
        >
          {saving ? 'Memperbarui…' : 'Perbarui kata sandi'}
        </button>
      </form>
    </section>
  );
}
