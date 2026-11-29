'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

const WaLoginView = dynamic(
  () => import('./wa-login-view').then((mod) => mod.WaLoginView),
  { ssr: false }
);

export function LoginSplitView() {
  const router = useRouter();
  const supabase = createClient();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [useWaLogin, setUseWaLogin] = useState(false);

  if (useWaLogin) {
    return (
      <div>
        <div className="fixed top-4 right-4 z-50">
          <button
            type="button"
            onClick={() => setUseWaLogin(false)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-sm hover:bg-slate-50"
          >
            Kembali ke Login Email
          </button>
        </div>
        <WaLoginView />
      </div>
    );
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setLoading(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        setMessage(error.message);
        return;
      }

      router.push('/dashboard');
      router.refresh();
    } catch {
      setMessage(
        'Gagal terhubung ke Supabase. Pastikan NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY di .env.local sudah diisi dengan benar lalu restart dev server.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setMessage(null);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
        },
      });
      if (error) {
        setMessage(error.message);
      }
    } catch {
      setMessage(
        'Gagal terhubung ke Supabase. Pastikan konfigurasi .env.local sudah benar.'
      );
    }
  };

  return (
    <main className="login-layout">
      <section className="welcome-panel" aria-label="Nomadic Compass">
        <Link
          className="brand"
          href="/"
          aria-label="Nomadic Compass, kembali ke beranda"
        >
          <Image
            className="brand__logo"
            src="/images/logo.png"
            alt="Nomadic Compass"
            width={36}
            height={36}
            priority
          />
          <span>Nomadic Compass</span>
        </Link>

        <Image
          className="welcome-panel__illustration"
          src="/images/animasi.png"
          alt="Students studying with an open book and a magnifying glass"
          width={537}
          height={508}
          sizes="(max-width: 640px) 76vw, 440px"
          priority
        />
      </section>

      <section className="form-panel" id="login" aria-labelledby="welcome-title">
        <div className="login-card">
          <header className="login-card__header">
            <h1 id="welcome-title">Welcome Back!</h1>
            <h2>Log in to Your Account</h2>
            <p>Welcome back! Choose your preferred sign-in method.</p>
          </header>

          <form className="login-form" onSubmit={handleLogin}>
            <div className="form-field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                name="email"
                type="email"
                placeholder="Enter your email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="password">Password</label>
              <div className="password-field">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  className="password-toggle"
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  <svg
                    className="password-toggle__icon"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z" />
                    <circle cx="12" cy="12" r="2.7" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="form-options">
              <label className="remember-option" htmlFor="remember-me">
                <input
                  id="remember-me"
                  name="remember-me"
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                <span>Remember me</span>
              </label>
              <Link className="text-action inline-flex items-center" href="/forgot-password">
                Forgot password?
              </Link>
            </div>

            <button className="submit-button" type="submit" disabled={loading}>
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
            <p className="form-message" aria-live="polite">
              {message ?? ''}
            </p>
          </form>

          <div className="divider" aria-hidden="true">
            <span />
            <span>or</span>
            <span />
          </div>

          <div className="register-social-options" aria-label="Other sign-in methods">
            <button
              type="button"
              className="register-social-button register-social-button--google"
              aria-label="Sign in with Google"
              onClick={handleGoogleLogin}
            >
              <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
            </button>
          </div>

          <div className="mt-4 text-center">
            <button
              type="button"
              onClick={() => setUseWaLogin(true)}
              className="text-action underline-offset-4 hover:underline"
            >
              Atau masuk dengan WhatsApp
            </button>
          </div>

          <p className="signup-prompt">
            <span>New here?</span>
            <Link className="signup-action" href="/signup">
              Create an account
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
