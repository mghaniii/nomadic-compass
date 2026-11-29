'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

const WaLoginView = dynamic(
  () => import('./wa-login-view').then((mod) => mod.WaLoginView),
  { ssr: false }
);

export type AuthMode = 'login' | 'register';

interface AuthSlidingShellProps {
  initialMode: AuthMode;
}

const GoogleIcon = () => (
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
);

const EyeIcon = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z" />
    <circle cx="12" cy="12" r="2.7" />
  </svg>
);

export function AuthSlidingShell({ initialMode }: AuthSlidingShellProps) {
  const router = useRouter();
  const supabase = createClient();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [useWaLogin, setUseWaLogin] = useState(false);

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loginMessage, setLoginMessage] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);

  // Register state
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [regMessage, setRegMessage] = useState<string | null>(null);
  const [regLoading, setRegLoading] = useState(false);
  const [regSuccess, setRegSuccess] = useState(false);

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      if (path === '/signup' || path === '/register') {
        setMode('register');
      } else if (path === '/login') {
        setMode('login');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setLoginMessage(null);
    setRegMessage(null);
    const targetPath = nextMode === 'register' ? '/signup' : '/login';
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
  };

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
    setLoginMessage(null);
    setLoginLoading(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: loginEmail.trim(),
        password: loginPassword,
      });

      if (error) {
        setLoginMessage(error.message);
        return;
      }

      router.push('/dashboard');
      router.refresh();
    } catch {
      setLoginMessage(
        'Gagal terhubung ke Supabase. Pastikan NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY di .env.local sudah diisi dengan benar lalu restart dev server.'
      );
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegMessage(null);

    if (regPassword !== confirmPassword) {
      setRegMessage('Kata sandi tidak cocok.');
      return;
    }

    if (regPassword.length < 8) {
      setRegMessage('Kata sandi minimal 8 karakter.');
      return;
    }

    setRegLoading(true);

    try {
      const { error } = await supabase.auth.signUp({
        email: regEmail.trim(),
        password: regPassword,
        options: {
          data: {
            full_name: fullName.trim(),
          },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
        },
      });

      if (error) {
        setRegMessage(error.message);
        return;
      }

      setRegSuccess(true);
    } catch {
      setRegMessage(
        'Gagal terhubung ke Supabase. Pastikan NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY di .env.local sudah diisi dengan benar lalu restart dev server.'
      );
    } finally {
      setRegLoading(false);
    }
  };

  const handleGoogleOAuth = async (onError: (msg: string) => void) => {
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
        },
      });
      if (error) {
        onError(error.message);
      }
    } catch {
      onError(
        'Gagal terhubung ke Supabase. Pastikan konfigurasi .env.local sudah benar.'
      );
    }
  };

  const isRegister = mode === 'register';

  return (
    <main
      className={`auth-sliding-layout ${
        isRegister ? 'is-register' : 'is-login'
      }`}
    >
      {/* Left 50%: Register Form Container */}
      <section
        className={`auth-slot auth-slot--register register-form-panel ${
          isRegister ? 'is-active' : ''
        }`}
        aria-labelledby="register-welcome-title"
        aria-hidden={!isRegister}
      >
        <div className="register-card auth-form-content">
          {regSuccess ? (
            <div className="space-y-4">
              <header className="register-card__header">
                <h1 id="register-welcome-title">Cek Email Anda</h1>
                <h2>Konfirmasi Akun</h2>
                <p>
                  Kami telah mengirimkan tautan konfirmasi ke{' '}
                  <strong>{regEmail}</strong>. Silakan cek kotak masuk Anda
                  untuk memverifikasi akun.
                </p>
              </header>
              <button
                type="button"
                onClick={() => {
                  setRegSuccess(false);
                  switchMode('login');
                }}
                className="register-submit w-full"
              >
                Kembali ke Masuk
              </button>
            </div>
          ) : (
            <>
              <header className="register-card__header">
                <h1 id="register-welcome-title">Welcome Learner!</h1>
                <h2>Create Your Account</h2>
                <p>Join us and start your journey today.</p>
              </header>

              <form className="register-form" onSubmit={handleSignup}>
                <div className="register-field">
                  <label htmlFor="full-name">Full Name</label>
                  <input
                    id="full-name"
                    name="full-name"
                    type="text"
                    placeholder="Enter your full name"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    tabIndex={isRegister ? 0 : -1}
                    required
                  />
                </div>

                <div className="register-field">
                  <label htmlFor="register-email">Email</label>
                  <input
                    id="register-email"
                    name="email"
                    type="email"
                    placeholder="Enter your email"
                    autoComplete="email"
                    inputMode="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    tabIndex={isRegister ? 0 : -1}
                    required
                  />
                </div>

                <div className="register-field">
                  <label htmlFor="register-password">Password</label>
                  <div className="register-password">
                    <input
                      id="register-password"
                      name="password"
                      type={showRegPassword ? 'text' : 'password'}
                      placeholder="Create a password"
                      autoComplete="new-password"
                      minLength={8}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      tabIndex={isRegister ? 0 : -1}
                      required
                    />
                    <button
                      className="register-password__toggle"
                      type="button"
                      aria-label={
                        showRegPassword ? 'Hide password' : 'Show password'
                      }
                      aria-pressed={showRegPassword}
                      onClick={() => setShowRegPassword((prev) => !prev)}
                      tabIndex={isRegister ? 0 : -1}
                    >
                      <EyeIcon />
                    </button>
                  </div>
                </div>

                <div className="register-field">
                  <label htmlFor="confirm-password">Confirm Password</label>
                  <div className="register-password">
                    <input
                      id="confirm-password"
                      name="confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      placeholder="Re-enter your password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      tabIndex={isRegister ? 0 : -1}
                      required
                    />
                    <button
                      className="register-password__toggle"
                      type="button"
                      aria-label={
                        showConfirmPassword
                          ? 'Hide confirm password'
                          : 'Show confirm password'
                      }
                      aria-pressed={showConfirmPassword}
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      tabIndex={isRegister ? 0 : -1}
                    >
                      <EyeIcon />
                    </button>
                  </div>
                </div>

                <button
                  className="register-submit"
                  type="submit"
                  disabled={regLoading}
                  tabIndex={isRegister ? 0 : -1}
                >
                  {regLoading ? 'Signing up...' : 'Sign Up'}
                </button>
                <p className="register-message" aria-live="polite">
                  {regMessage ?? ''}
                </p>
              </form>

              <div className="register-divider" aria-hidden="true">
                <span />
                <span>or</span>
                <span />
              </div>

              <div
                className="register-social-options"
                aria-label="Other sign-in methods"
              >
                <button
                  type="button"
                  className="register-social-button register-social-button--google"
                  aria-label="Sign in with Google"
                  onClick={() => {
                    setRegMessage(null);
                    void handleGoogleOAuth(setRegMessage);
                  }}
                  tabIndex={isRegister ? 0 : -1}
                >
                  <GoogleIcon />
                </button>
              </div>

              <p className="register-signin-prompt">
                You have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="auth-switch-link"
                  tabIndex={isRegister ? 0 : -1}
                >
                  Sign in
                </button>
              </p>
            </>
          )}
        </div>
      </section>

      {/* Right 50%: Login Form Container */}
      <section
        className={`auth-slot auth-slot--login form-panel ${
          !isRegister ? 'is-active' : ''
        }`}
        id="login"
        aria-labelledby="welcome-title"
        aria-hidden={isRegister}
      >
        <div className="login-card auth-form-content">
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
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                tabIndex={!isRegister ? 0 : -1}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="password">Password</label>
              <div className="password-field">
                <input
                  id="password"
                  name="password"
                  type={showLoginPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  tabIndex={!isRegister ? 0 : -1}
                  required
                />
                <button
                  className="password-toggle"
                  type="button"
                  aria-label={
                    showLoginPassword ? 'Hide password' : 'Show password'
                  }
                  aria-pressed={showLoginPassword}
                  onClick={() => setShowLoginPassword((prev) => !prev)}
                  tabIndex={!isRegister ? 0 : -1}
                >
                  <EyeIcon className="password-toggle__icon" />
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
                  tabIndex={!isRegister ? 0 : -1}
                />
                <span>Remember me</span>
              </label>
              <Link
                className="text-action inline-flex items-center"
                href="/forgot-password"
                tabIndex={!isRegister ? 0 : -1}
              >
                Forgot password?
              </Link>
            </div>

            <button
              className="submit-button"
              type="submit"
              disabled={loginLoading}
              tabIndex={!isRegister ? 0 : -1}
            >
              {loginLoading ? 'Signing in...' : 'Sign In'}
            </button>
            <p className="form-message" aria-live="polite">
              {loginMessage ?? ''}
            </p>
          </form>

          <div className="divider" aria-hidden="true">
            <span />
            <span>or</span>
            <span />
          </div>

          <div
            className="register-social-options"
            aria-label="Other sign-in methods"
          >
            <button
              type="button"
              className="register-social-button register-social-button--google"
              aria-label="Sign in with Google"
              onClick={() => {
                setLoginMessage(null);
                void handleGoogleOAuth(setLoginMessage);
              }}
              tabIndex={!isRegister ? 0 : -1}
            >
              <GoogleIcon />
            </button>
          </div>

          <div className="mt-4 text-center">
            <button
              type="button"
              onClick={() => setUseWaLogin(true)}
              className="text-action underline-offset-4 hover:underline"
              tabIndex={!isRegister ? 0 : -1}
            >
              Atau masuk dengan WhatsApp
            </button>
          </div>

          <p className="signup-prompt">
            <span>New here?</span>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className="signup-action auth-switch-link"
              tabIndex={!isRegister ? 0 : -1}
            >
              Create an account
            </button>
          </p>
        </div>
      </section>

      {/* Sliding White Overlay Panel */}
      <aside className="auth-overlay-panel" aria-label="Nomadic Compass">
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
          sizes="(max-width: 760px) 76vw, 440px"
          priority
        />
      </aside>
    </main>
  );
}
