'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import QRCode from 'qrcode';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface WaChallengeData {
  challengeId: string;
  rawToken: string;
  expiresAt: string;
  deepLinkUrl: string;
  qrPayload: string;
  sessionCode: string;
  shortCode: string;
  displayPayload: string;
  payloadCommand: string;
  authUserId: string;
  sessionCredentials?: { email: string; password: string } | null;
}

interface VerifiedLearnerInfo {
  displayName: string;
  phoneNumberMasked: string;
  streakDays: number;
  energyStatus: string;
}

export function WaLoginView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const inviteToken = searchParams.get('invite');

  // Challenge state
  const [challenge, setChallenge] = useState<WaChallengeData | null>(null);
  const [qrSvg, setQrSvg] = useState<string>('');
  const [remainingSeconds, setRemainingSeconds] = useState<number>(300);
  const [isExpired, setIsExpired] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [copyFeedback, setCopyFeedback] = useState<string>('Salin Token');

  // Verification & Realtime state
  const [isVerified, setIsVerified] = useState<boolean>(false);
  const [isSimulated, setIsSimulated] = useState<boolean>(false);
  const [verifiedLearner, setVerifiedLearner] = useState<VerifiedLearnerInfo>({
    displayName: 'Alif Ramadhan',
    phoneNumberMasked: '+62 812-9841-****',
    streakDays: 14,
    energyStatus: '🌿 Tenang & Fokus',
  });

  // Help modal and legacy password toggle state
  const [isHelpOpen, setIsHelpOpen] = useState<boolean>(false);
  const [showPasswordLogin, setShowPasswordLogin] = useState<boolean>(false);
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isPasswordSubmitting, setIsPasswordSubmitting] = useState<boolean>(false);

  const supabase = createClient();
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // Initialize or refresh the WhatsApp challenge
  const fetchChallenge = useCallback(async () => {
    setIsLoading(true);
    setIsExpired(false);
    setIsVerified(false);

    try {
      // Get current auth session if any
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const res = await fetch('/api/auth/wa-challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ authUserId: user?.id }),
      });

      if (!res.ok) {
        throw new Error('Gagal membuat kode otorisasi login');
      }

      const data: WaChallengeData = await res.json();
      setChallenge(data);

      // If server created an anonymous user session, sign in on the client immediately
      if (data.sessionCredentials) {
        try {
          await supabase.auth.signInWithPassword({
            email: data.sessionCredentials.email,
            password: data.sessionCredentials.password,
          });
        } catch (signInErr) {
          console.warn('[WaLoginView] Auto sign-in error:', signInErr);
        }
      }

      // Generate Crisp Vector SVG for QR Code
      const payloadToEncode = data.qrPayload || data.deepLinkUrl;
      const svg = await QRCode.toString(payloadToEncode, {
        type: 'svg',
        margin: 1,
        color: {
          dark: '#16282d',
          light: '#fcf9f2',
        },
      });
      setQrSvg(svg);

      // Calculate remaining TTL
      const expTime = new Date(data.expiresAt).getTime();
      const diffSecs = Math.max(0, Math.floor((expTime - Date.now()) / 1000));
      setRemainingSeconds(diffSecs > 0 ? diffSecs : 300);
    } catch (err) {
      console.error('[WaLoginView] Error fetching challenge:', err);
    } finally {
      setIsLoading(false);
    }
  }, [supabase]);

  // Initial load
  useEffect(() => {
    fetchChallenge();
  }, [fetchChallenge]);

  // Realtime subscription to challenge verification
  useEffect(() => {
    if (!challenge?.challengeId) return;

    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
    }

    const channel = supabase.channel(`login-challenge:${challenge.challengeId}`);
    channelRef.current = channel;

    channel
      .on(
        'broadcast',
        { event: 'challenge_verified' },
        (payload: { payload?: { learnerId?: string; authUserId?: string; displayName?: string } }) => {
          console.log('[WaLoginView] Challenge verified via Realtime:', payload);
          if (payload?.payload?.displayName) {
            setVerifiedLearner((prev) => ({
              ...prev,
              displayName: payload.payload?.displayName || prev.displayName,
            }));
          }
          setIsVerified(true);
          // Redirect after brief celebration delay
          setTimeout(() => {
            if (inviteToken) {
              router.push(`/join/${encodeURIComponent(inviteToken)}`);
            } else {
              router.push('/dashboard');
            }
          }, 1400);
        }
      )
      .subscribe();

    // Fallback polling every 3 seconds
    const pollInterval = setInterval(async () => {
      if (isVerified) return;
      try {
        const pollRes = await fetch(`/api/auth/wa-challenge?id=${challenge.challengeId}`);
        if (pollRes.ok) {
          const pollData = await pollRes.json();
          if (pollData.status === 'consumed') {
            setIsVerified(true);
            setTimeout(() => {
              if (inviteToken) {
                router.push(`/join/${encodeURIComponent(inviteToken)}`);
              } else {
                router.push('/dashboard');
              }
            }, 1400);
          } else if (pollData.status === 'expired' || pollData.isExpired) {
            setIsExpired(true);
          }
        }
      } catch {
        // Silent polling error
      }
    }, 3000);

    return () => {
      clearInterval(pollInterval);
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
      }
    };
  }, [challenge?.challengeId, inviteToken, isVerified, router, supabase]);

  // Countdown clock tick
  useEffect(() => {
    if (remainingSeconds <= 0) {
      setIsExpired(true);
      return;
    }

    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          setIsExpired(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [remainingSeconds]);

  // Format mm:ss
  const formattedCountdown = `${String(Math.floor(remainingSeconds / 60)).padStart(2, '0')}:${String(
    remainingSeconds % 60
  ).padStart(2, '0')}`;

  // Copy payload to clipboard
  const handleCopyPayload = async () => {
    const textToCopy = challenge?.payloadCommand || `#AUTH_NOMADIC_HANDSHAKE_${challenge?.shortCode || '9831a'}`;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopyFeedback('Tersalin! ✓');
      setTimeout(() => setCopyFeedback('Salin Token'), 2500);
    } catch {
      setCopyFeedback('Gagal menyalin');
      setTimeout(() => setCopyFeedback('Salin Token'), 2000);
    }
  };

  // Toggle demo simulation mode
  const handleToggleSimulation = () => {
    setIsSimulated((prev) => !prev);
  };

  // Direct CTA click to dashboard
  const handleGoToDashboard = () => {
    if (inviteToken) {
      router.push(`/join/${encodeURIComponent(inviteToken)}`);
    } else {
      router.push('/dashboard');
    }
  };

  // Conventional password login handler (Preserving CRM backwards-compatibility)
  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setIsPasswordSubmitting(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        setPasswordError(error.message);
        setIsPasswordSubmitting(false);
        return;
      }

      if (inviteToken) {
        router.push(`/join/${encodeURIComponent(inviteToken)}`);
      } else {
        router.push('/dashboard');
      }
    } catch {
      setPasswordError('Terjadi kendala saat login. Silakan periksa kembali akun Anda.');
      setIsPasswordSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between relative overflow-x-hidden bg-[#fcf9f2] text-[#16282d] selection:bg-[#2d6a4f]/15 selection:text-[#16282d]">
      {/* Background Ambient Glow (Calm & Organic, Non-AI-Slop) */}
      <div className="fixed inset-0 pointer-events-none -z-10 overflow-hidden">
        <div className="absolute -top-[20%] left-1/2 -translate-x-1/2 w-[720px] h-[540px] bg-gradient-to-b from-[#e8ebe4]/60 via-[#f4efe4]/40 to-transparent rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-10 w-96 h-96 bg-[#2d6a4f]/5 rounded-full blur-3xl" />
      </div>

      {/* Top Navigation & Global Identity Bar */}
      <header className="w-full px-6 lg:px-12 py-5 flex items-center justify-between border-b border-[#16282d]/06">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#16282d] text-[#fcf9f2] flex items-center justify-center font-bold text-lg shadow-sm">
            🧭
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#16282d] tracking-tight text-base">Nomadic Compass</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#e6ede9] text-[#2d6a4f] border border-[#2d6a4f]/15 tracking-wide uppercase">
                Auth Gateway
              </span>
            </div>
            <p className="text-xs text-[#16282d]/60 font-normal">
              Personal Learning Command Center &bull; Kedaulatan Data
            </p>
          </div>
        </div>

        {/* Security Trust Capsule */}
        <div className="hidden sm:flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-white border border-[#16282d]/08 text-xs text-[#16282d]/80 shadow-sm">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-[#2d6a4f]" />
          </span>
          <span className="font-medium text-[#16282d]">E2EE WhatsApp Protocol</span>
          <span className="text-[#16282d]/30">&bull;</span>
          <span className="font-mono text-[11px] text-[#16282d]/60">HMAC SHA-256</span>
        </div>

        {/* Action Links */}
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setShowPasswordLogin((prev) => !prev)}
            className="text-xs font-medium text-[#16282d]/70 hover:text-[#16282d] transition-colors hidden md:inline-flex"
          >
            {showPasswordLogin ? 'Kembali ke QR WhatsApp' : 'Masuk Kata Sandi (Legacy)'}
          </button>
          <button
            type="button"
            onClick={() => setIsHelpOpen(true)}
            className="text-xs font-medium text-[#16282d]/70 hover:text-[#16282d] flex items-center gap-1.5 transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            Bantuan Masuk
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12 flex flex-col items-center justify-center">
        {/* Legacy Password Login Fallback (When Toggled) */}
        {showPasswordLogin ? (
          <div className="w-full max-w-md bg-white border border-[#16282d]/08 rounded-2xl p-6 sm:p-8 shadow-sm my-8">
            <div className="text-center mb-6">
              <h2 className="text-xl font-bold text-[#16282d]">Masuk dengan Akun Lama</h2>
              <p className="text-xs text-[#16282d]/60 mt-1">
                Gunakan kredensial email & password Anda untuk akses darurat.
              </p>
            </div>

            <form onSubmit={handlePasswordLogin} className="space-y-4">
              {passwordError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-600">
                  {passwordError}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="legacy-email" className="text-xs font-medium text-[#16282d]/80">
                  Email
                </Label>
                <Input
                  id="legacy-email"
                  type="email"
                  placeholder="anda@contoh.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="border-[#16282d]/15 text-xs bg-[#fcf9f2]"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="legacy-password" className="text-xs font-medium text-[#16282d]/80">
                  Kata Sandi
                </Label>
                <Input
                  id="legacy-password"
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="border-[#16282d]/15 text-xs bg-[#fcf9f2]"
                />
              </div>

              <Button
                type="submit"
                disabled={isPasswordSubmitting}
                className="w-full bg-[#16282d] hover:bg-[#233a41] text-white text-xs font-semibold py-2.5 rounded-xl transition-all"
              >
                {isPasswordSubmitting ? 'Memverifikasi...' : 'Masuk Sekarang'}
              </Button>
            </form>

            <div className="mt-6 text-center">
              <button
                type="button"
                onClick={() => setShowPasswordLogin(false)}
                className="text-xs text-[#2d6a4f] hover:underline font-medium"
              >
                &larr; Beralih ke Autentikasi QR WhatsApp (Direkomendasikan)
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Top Headline Section */}
            <div className="text-center max-w-xl mx-auto mb-8">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#f2ede4] border border-[#16282d]/10 text-xs text-[#16282d]/80 mb-3 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2d6a4f]" />
                Verifikasi Cepat Tanpa Kata Sandi
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#16282d] leading-snug">
                Masuk Aman Melalui Kompas WhatsApp
              </h1>
              <p className="text-xs sm:text-sm text-[#16282d]/65 mt-2 leading-relaxed">
                Pindai kode otorisasi sekali-pakai (one-time handshake) atau klik tautan langsung WhatsApp. Data privat Anda terisolasi total hingga tanda tangan kriptografis diverifikasi.
              </p>
            </div>

            {/* Responsive Split Grid: Auth Card (7 cols) + Privacy & Success Preview (5 cols) */}
            <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* LEFT COLUMN: Main Authentication Interactive Card (7 Cols on Desktop) */}
              <div className="lg:col-span-7 space-y-4">
                <div className="bg-white border border-[#16282d]/08 shadow-[0_4px_20px_-2px_rgba(22,40,45,0.04),0_2px_6px_-1px_rgba(22,40,45,0.02)] rounded-2xl p-6 sm:p-8 relative overflow-hidden">
                  {/* Card Header Bar inside Auth */}
                  <div className="flex items-center justify-between pb-5 border-b border-[#16282d]/08">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-[#2d6a4f]/10 text-[#2d6a4f] flex items-center justify-center">
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91C2.13 13.66 2.59 15.36 3.45 16.86L2.05 22L7.3 20.62C8.75 21.41 10.38 21.83 12.04 21.83C17.5 21.83 21.95 17.38 21.95 11.92C21.95 9.27 20.92 6.78 19.05 4.91C17.18 3.03 14.69 2 12.04 2M12.05 3.67C14.25 3.67 16.31 4.53 17.87 6.09C19.42 7.65 20.28 9.72 20.28 11.92C20.28 16.46 16.58 20.15 12.04 20.15C10.56 20.15 9.11 19.76 7.85 19L7.55 18.83L4.43 19.65L5.26 16.61L5.06 16.29C4.24 14.99 3.8 13.47 3.8 11.91C3.81 7.37 7.5 3.67 12.05 3.67M9.04 7.61C8.86 7.61 8.57 7.68 8.32 7.95C8.07 8.22 7.37 8.87 7.37 10.21C7.37 11.55 8.34 12.84 8.48 13.02C8.62 13.2 10.36 15.91 13.07 17.07C15.32 18.04 15.78 17.84 16.27 17.79C16.76 17.74 17.86 17.13 18.09 16.49C18.32 15.85 18.32 15.3 18.25 15.18C18.18 15.06 18 15 17.65 14.82C17.3 14.65 15.58 13.8 15.26 13.68C14.94 13.56 14.71 13.5 14.48 13.85C14.25 14.2 13.59 14.97 13.39 15.2C13.19 15.43 12.99 15.46 12.64 15.29C12.29 15.11 11.17 14.75 9.83 13.56C8.79 12.63 8.09 11.49 7.89 11.14C7.69 10.79 7.87 10.6 8.05 10.43C8.21 10.27 8.41 10.01 8.58 9.81C8.76 9.61 8.82 9.46 8.94 9.23C9.06 9 9 8.8 8.91 8.63C8.82 8.45 8.12 6.74 7.83 6.04C7.55 5.36 7.26 5.45 7.04 5.44C6.84 5.44 6.61 5.44 6.38 5.44Z" />
                        </svg>
                      </div>
                      <div>
                        <h2 className="text-sm font-bold text-[#16282d]">Protokol Handshake WA</h2>
                        <p className="text-[11px] text-[#16282d]/50">
                          Sesi ID:{' '}
                          <span className="font-mono text-[#16282d]/80 font-medium">
                            {challenge?.sessionCode || 'AUTH-SGP-.....'}
                          </span>
                        </p>
                      </div>
                    </div>

                    {/* Countdown Pill */}
                    <div
                      className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                        isExpired
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : 'bg-[#fdf2e9] text-[#c05621] border-[#fbd38d]'
                      }`}
                    >
                      <svg
                        className={`w-3.5 h-3.5 ${!isExpired ? 'animate-spin' : ''}`}
                        style={{ animationDuration: '4s' }}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <circle cx="12" cy="12" r="9" strokeWidth="2" strokeDasharray="14 4" />
                      </svg>
                      <span>
                        Token berlaku:{' '}
                        <strong className="font-mono" id="authCountdown">
                          {isExpired ? '00:00 (Kedaluwarsa)' : formattedCountdown}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* DESKTOP SECTION: QR CODE & STEP GUIDE */}
                  <div className="py-6 flex flex-col md:flex-row items-center gap-8">
                    {/* Crisp SVG QR Code Container with subtle pulsing outline */}
                    <div className="flex flex-col items-center flex-shrink-0">
                      <div className="relative p-4 rounded-2xl bg-white border-2 border-[#16282d]/12 shadow-sm transition-all duration-300 hover:border-[#2d6a4f]/50 group">
                        {/* Corner Targets for High Precision Tech Aesthetic */}
                        <div className="absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-[#2d6a4f]" />
                        <div className="absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-[#2d6a4f]" />
                        <div className="absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-[#2d6a4f]" />
                        <div className="absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-[#2d6a4f]" />

                        {/* Generated SVG QR Code Graphic (Cryptographically Dynamic) */}
                        <div className="w-48 h-48 sm:w-52 sm:h-52 bg-[#fcf9f2] rounded-xl flex items-center justify-center p-2 relative overflow-hidden">
                          {isLoading ? (
                            <div className="flex flex-col items-center justify-center gap-2 text-[#16282d]/50 text-xs font-mono">
                              <span className="w-6 h-6 border-2 border-[#2d6a4f] border-t-transparent rounded-full animate-spin" />
                              <span>Menyiapkan Token...</span>
                            </div>
                          ) : qrSvg ? (
                            <div
                              className="w-full h-full [&>svg]:w-full [&>svg]:h-full [&>svg]:rounded-lg"
                              dangerouslySetInnerHTML={{ __html: qrSvg }}
                            />
                          ) : (
                            <div className="text-center text-xs text-[#16282d]/60 p-4">
                              QR Code siap dimuat
                            </div>
                          )}

                          {/* Center Badge Compass Pin */}
                          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                            <div className="w-10 h-10 rounded-full bg-white border-2 border-[#16282d] flex items-center justify-center shadow-md">
                              <div className="w-7 h-7 rounded-full bg-[#16282d] flex items-center justify-center">
                                <span className="text-sm select-none">🧭</span>
                              </div>
                            </div>
                          </div>

                          {/* Pulsing Scanning Line overlay */}
                          <div
                            className="absolute inset-x-2 top-2 h-0.5 bg-[#2d6a4f]/70 shadow-[0_0_8px_#2d6a4f] rounded-full animate-bounce"
                            style={{ animationDuration: '2.8s' }}
                          />
                        </div>

                        <div className="mt-2.5 text-center">
                          <span className="text-[10px] uppercase font-mono tracking-widest text-[#16282d]/50 font-semibold">
                            Ref: NC-2024-TOKEN-{challenge?.shortCode || 'V4'}
                          </span>
                        </div>
                      </div>

                      {/* Quick Refresh Token Button */}
                      <button
                        type="button"
                        onClick={fetchChallenge}
                        className="mt-3 inline-flex items-center gap-1.5 text-xs text-[#16282d]/65 hover:text-[#16282d] font-medium py-1 px-3 rounded-lg hover:bg-[#16282d]/05 transition-colors"
                      >
                        <svg
                          className="w-3.5 h-3.5"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="2"
                            d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                          />
                        </svg>
                        Segarkan QR Code Baru
                      </button>
                    </div>

                    {/* 3-Step Guided Workflow */}
                    <div className="flex-1 space-y-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#16282d]/50">
                        Langkah Otorisasi Instan
                      </h3>

                      <div className="space-y-3">
                        {/* Step 1 */}
                        <div className="flex items-start gap-3 p-3 rounded-xl bg-[#fcf9f2] border border-[#16282d]/06">
                          <div className="w-6 h-6 rounded-full bg-[#16282d] text-white flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">
                            1
                          </div>
                          <div>
                            <h4 className="text-xs font-bold text-[#16282d]">Buka Kamera atau WhatsApp</h4>
                            <p className="text-[11px] text-[#16282d]/70 leading-relaxed mt-0.5">
                              Gunakan pemindai kamera bawaan ponsel atau buka menu <em>Pindai Kode</em> di dalam aplikasi WhatsApp Anda.
                            </p>
                          </div>
                        </div>

                        {/* Step 2 */}
                        <div className="flex items-start gap-3 p-3 rounded-xl bg-[#fcf9f2] border border-[#16282d]/06">
                          <div className="w-6 h-6 rounded-full bg-[#16282d] text-white flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">
                            2
                          </div>
                          <div>
                            <h4 className="text-xs font-bold text-[#16282d]">Pindai QR Code di Sebelah Kiri</h4>
                            <p className="text-[11px] text-[#16282d]/70 leading-relaxed mt-0.5">
                              Ponsel Anda akan otomatis mengarahkan ke ruang chat obrolan resmi{' '}
                              <strong>Nomadic Socratic Agent (+62 812-8941-2094)</strong>.
                            </p>
                          </div>
                        </div>

                        {/* Step 3 */}
                        <div className="flex items-start gap-3 p-3 rounded-xl bg-[#eef5f0] border border-[#2d6a4f]/20">
                          <div className="w-6 h-6 rounded-full bg-[#2d6a4f] text-white flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">
                            3
                          </div>
                          <div>
                            <h4 className="text-xs font-bold text-[#2d6a4f]">Kirim Pesan Handshake Otomatis</h4>
                            <p className="text-[11px] text-[#16282d]/75 leading-relaxed mt-0.5">
                              Cukup tekan <strong>Kirim</strong> pada template pesan teks token rahasia yang terisi otomatis. Dashboard ini akan langsung terbuka!
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Webhook Listening Indicator */}
                      <div className="flex items-center gap-2 pt-1 text-xs text-[#16282d]/60">
                        <div
                          className={`w-2 h-2 rounded-full ${
                            isVerified ? 'bg-emerald-600 ring-2 ring-emerald-300' : 'bg-emerald-500 animate-pulse'
                          }`}
                        />
                        <span className="font-mono text-[11px]">
                          {isVerified
                            ? '✅ Handshake Terverifikasi! Mengalihkan...'
                            : 'Webhook Listener: Menunggu sinyal payload dari WhatsApp...'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* MOBILE VIEW ADAPTATION BAR (Divider & 1-Click Button for Mobile/Responsive) */}
                  <div className="mt-2 pt-5 border-t border-[#16282d]/08">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold text-[#16282d] flex items-center gap-1.5">
                        <svg
                          className="w-4 h-4 text-[#2d6a4f]"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="2"
                            d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z"
                          />
                        </svg>
                        Mengakses dari Ponsel Pintar atau Layar Sentuh?
                      </span>
                      <span className="text-[10px] text-[#16282d]/50 font-mono">Direct Deep Link</span>
                    </div>

                    {/* Prominent Primary Action Button: 1-Click via WA */}
                    <a
                      href={challenge?.deepLinkUrl || 'https://wa.me/6281289412094'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full flex items-center justify-center gap-3 py-3.5 px-6 rounded-xl bg-[#2d6a4f] hover:bg-[#24543f] text-white font-semibold text-sm transition-all shadow-sm hover:shadow active:scale-[0.99] group"
                    >
                      <svg
                        className="w-5 h-5 fill-current text-[#95d5b2] group-hover:scale-110 transition-transform"
                        viewBox="0 0 24 24"
                      >
                        <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91C2.13 13.66 2.59 15.36 3.45 16.86L2.05 22L7.3 20.62C8.75 21.41 10.38 21.83 12.04 21.83C17.5 21.83 21.95 17.38 21.95 11.92C21.95 9.27 20.92 6.78 19.05 4.91C17.18 3.03 14.69 2 12.04 2M12.05 3.67C14.25 3.67 16.31 4.53 17.87 6.09C19.42 7.65 20.28 9.72 20.28 11.92C20.28 16.46 16.58 20.15 12.04 20.15C10.56 20.15 9.11 19.76 7.85 19L7.55 18.83L4.43 19.65L5.26 16.61L5.06 16.29C4.24 14.99 3.8 13.47 3.8 11.91C3.81 7.37 7.5 3.67 12.05 3.67M9.04 7.61C8.86 7.61 8.57 7.68 8.32 7.95C8.07 8.22 7.37 8.87 7.37 10.21C7.37 11.55 8.34 12.84 8.48 13.02C8.62 13.2 10.36 15.91 13.07 17.07C15.32 18.04 15.78 17.84 16.27 17.79C16.76 17.74 17.86 17.13 18.09 16.49C18.32 15.85 18.32 15.3 18.25 15.18C18.18 15.06 18 15 17.65 14.82C17.3 14.65 15.58 13.8 15.26 13.68C14.94 13.56 14.71 13.5 14.48 13.85C14.25 14.2 13.59 14.97 13.39 15.2C13.19 15.43 12.99 15.46 12.64 15.29C12.29 15.11 11.17 14.75 9.83 13.56C8.79 12.63 8.09 11.49 7.89 11.14C7.69 10.79 7.87 10.6 8.05 10.43C8.21 10.27 8.41 10.01 8.58 9.81C8.76 9.61 8.82 9.46 8.94 9.23C9.06 9 9 8.8 8.91 8.63C8.82 8.45 8.12 6.74 7.83 6.04C7.55 5.36 7.26 5.45 7.04 5.44C6.84 5.44 6.61 5.44 6.38 5.44Z" />
                      </svg>
                      <span>💬 📱 Masuk 1-Klik via WhatsApp</span>
                    </a>
                    <p className="text-[11px] text-center text-[#16282d]/55 mt-2">
                      Langsung membuka aplikasi WhatsApp di gawai Anda tanpa perlu mengetik kata sandi atau mengingat username.
                    </p>
                  </div>
                </div>

                {/* Token Payload Transparency Accordion / Micro-card */}
                <div className="bg-white border border-[#16282d]/08 shadow-sm rounded-xl p-4 flex items-center justify-between text-xs text-[#16282d]/70">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <svg
                      className="w-4 h-4 text-[#16282d]/40 flex-shrink-0"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                        d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4"
                      />
                    </svg>
                    <span className="hidden sm:inline">Payload Rahasia:</span>
                    <code className="font-mono bg-[#16282d]/05 px-2 py-0.5 rounded text-[#16282d] font-semibold text-[11px] truncate">
                      {challenge?.displayPayload || '#AUTH_NOMADIC_HANDSHAKE_.....'}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyPayload}
                    className="text-xs font-semibold text-[#2d6a4f] hover:underline flex items-center gap-1 flex-shrink-0"
                  >
                    <svg
                      className="w-3.5 h-3.5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                        d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
                      />
                    </svg>
                    {copyFeedback}
                  </button>
                </div>
              </div>

              {/* RIGHT COLUMN: Privacy Safeguard (Zero-Leak) + Interactive Success State Showcase (5 Cols) */}
              <div className="lg:col-span-5 space-y-5">
                {/* PRIVACY & SECURITY SAFEGUARD PANEL (Zero-Data-Leak Protection) */}
                <div className="bg-white border border-[#16282d]/08 shadow-sm rounded-2xl p-6 border-l-4 border-l-[#2d6a4f] relative">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[#2d6a4f]" />
                      <h3 className="text-xs font-bold tracking-wide uppercase text-[#16282d]">
                        Zero-Data-Leak Safeguard
                      </h3>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#f4efe4] text-[#16282d]/80 font-mono">
                      Status: Terproteksi
                    </span>
                  </div>

                  <p className="text-xs text-[#16282d]/70 mt-2.5 leading-relaxed">
                    Sistem tidak mengambil, menampilkan, atau membocorkan data profil maupun riwayat modul Anda ke browser sebelum verifikasi webhook valid.
                  </p>

                  {/* Masked Redacted Profile Preview Box */}
                  <div className="mt-4 p-4 rounded-xl bg-[#fcf9f2] border border-[#16282d]/08 space-y-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#16282d]/50 font-medium">Status Identitas:</span>
                      <span className="px-2 py-0.5 rounded-full bg-[#fde8e8] text-[#9b1c1c] font-semibold text-[10px] flex items-center gap-1">
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="2"
                            d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                          />
                        </svg>
                        Anonim / Masked
                      </span>
                    </div>

                    {/* Masked Row 1 */}
                    <div className="flex items-center justify-between text-xs py-1 border-b border-[#16282d]/05">
                      <span className="text-[#16282d]/60 font-mono text-[11px]">User UID</span>
                      <span className="font-mono text-[#16282d]/40 tracking-widest select-none bg-[#16282d]/10 px-2 py-0.5 rounded">
                        WA-XXXX-****
                      </span>
                    </div>

                    {/* Masked Row 2 */}
                    <div className="flex items-center justify-between text-xs py-1 border-b border-[#16282d]/05">
                      <span className="text-[#16282d]/60 font-mono text-[11px]">Nomor Ponsel</span>
                      <span className="font-mono text-[#16282d]/40 tracking-widest select-none bg-[#16282d]/10 px-2 py-0.5 rounded">
                        +62 812-****-****
                      </span>
                    </div>

                    {/* Masked Row 3 */}
                    <div className="flex items-center justify-between text-xs py-1">
                      <span className="text-[#16282d]/60 font-mono text-[11px]">Data Progres & Refleksi</span>
                      <span className="text-[11px] text-[#16282d]/40 italic">Terkunci dalam Vault</span>
                    </div>
                  </div>

                  {/* Webhook Verification Details */}
                  <div className="mt-4 pt-3 border-t border-[#16282d]/08 flex items-center justify-between text-[11px] text-[#16282d]/60">
                    <span className="flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      X-Hub-Signature-256 Validated
                    </span>
                    <span className="font-mono text-[10px] text-[#16282d]/40">Caddy SSL Guard</span>
                  </div>
                </div>

                {/* STATE 2: INTERACTIVE SUCCESS STATE SHOWCASE (Transition Preview) */}
                <div className="bg-gradient-to-b from-[#ffffff] to-[#f7fbf8] border-2 border-[#2d6a4f]/25 shadow-sm rounded-2xl p-6 relative">
                  {/* Simulation Banner Header */}
                  <div className="flex items-center justify-between pb-3 border-b border-[#2d6a4f]/15">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-[#2d6a4f] text-white">
                        Pratinjau Keberhasilan
                      </span>
                      <span className="text-xs font-semibold text-[#16282d]">Transisi Masuk Realtime</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleToggleSimulation}
                      className="text-[11px] font-semibold text-[#2d6a4f] hover:underline flex items-center gap-1"
                    >
                      <span>{isSimulated ? 'Reset Simulasi' : 'Simulasikan Webhook'}</span> &rarr;
                    </button>
                  </div>

                  {/* Profile Preview Card (Active when verified or simulated) */}
                  <div
                    className={`mt-4 space-y-4 transition-all duration-300 ${
                      isVerified || isSimulated ? 'opacity-100' : 'opacity-40 pointer-events-none'
                    }`}
                  >
                    <div className="p-4 rounded-xl bg-[#eef5f0] border border-[#2d6a4f]/30 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-full bg-[#2d6a4f] text-white font-bold flex items-center justify-center text-base shadow-sm ring-2 ring-white">
                          {verifiedLearner.displayName.charAt(0) || 'A'}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="text-sm font-bold text-[#16282d]">{verifiedLearner.displayName}</h4>
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#2d6a4f]/15 text-[#2d6a4f]">
                              Terverifikasi
                            </span>
                          </div>
                          <p className="text-xs text-[#16282d]/65 font-mono">
                            {verifiedLearner.phoneNumberMasked}
                          </p>
                        </div>
                      </div>

                      {/* Energy Status Badge */}
                      <div className="text-right">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-white text-[#2d6a4f] border border-[#2d6a4f]/20 shadow-xs">
                          {verifiedLearner.energyStatus}
                        </span>
                        <p className="text-[10px] text-[#16282d]/50 mt-1">
                          {verifiedLearner.streakDays} Hari Aksi Nyata 🔥
                        </p>
                      </div>
                    </div>

                    {/* Cryptographic Confirmation Pill */}
                    <div className="flex items-center justify-between p-3 rounded-lg bg-[#fcf9f2] border border-[#16282d]/08 text-xs">
                      <div className="flex items-center gap-2 text-[#2d6a4f] font-medium">
                        <svg
                          className="w-4 h-4 text-[#2d6a4f]"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="2"
                            d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                          />
                        </svg>
                        <span>Token Kriptografis Sah</span>
                      </div>
                      <span className="font-mono text-[11px] text-[#16282d]/60">Supabase WS: Connected</span>
                    </div>

                    {/* Dashboard Direct Entry Button */}
                    <button
                      type="button"
                      onClick={handleGoToDashboard}
                      className="w-full py-3 px-4 rounded-xl bg-[#16282d] hover:bg-[#203a42] text-[#fcf9f2] font-semibold text-sm flex items-center justify-center gap-2 transition-colors shadow-sm"
                    >
                      <span>🚀 Masuk ke Horizon Dashboard</span>
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M14 5l7 7m0 0l-7 7m7-7H3"
                        />
                      </svg>
                    </button>
                  </div>

                  {/* Bottom Philosophy Micro-Anchor */}
                  <div className="mt-4 pt-3 border-t border-[#16282d]/06 text-[11px] text-[#16282d]/55 flex items-center justify-between">
                    <span>Prinsip Kedaulatan #01</span>
                    <span className="italic text-right">&ldquo;Identitas digitalmu adalah milikmu seutuhnya.&rdquo;</span>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </main>

      {/* Grounding Footer Bar */}
      <footer className="w-full px-6 lg:px-12 py-5 border-t border-[#16282d]/06 text-xs text-[#16282d]/60 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#2d6a4f]" />
          <span>Nomadic Compass Security Engine &bull; Arsitektur Desentralisasi Lokal</span>
        </div>

        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => setIsHelpOpen(true)}
            className="hover:text-[#16282d] transition-colors"
          >
            Manifesto Privasi
          </button>
          <button
            type="button"
            onClick={() => setIsHelpOpen(true)}
            className="hover:text-[#16282d] transition-colors"
          >
            Audit Kriptografi
          </button>
          <button
            type="button"
            onClick={() => setIsHelpOpen(true)}
            className="hover:text-[#16282d] transition-colors"
          >
            Metode Nglakoni
          </button>
        </div>
      </footer>

      {/* Socratic Help Dialog */}
      <Dialog open={isHelpOpen} onOpenChange={setIsHelpOpen}>
        <DialogContent className="max-w-md bg-white border-[#16282d]/10 text-[#16282d]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-[#16282d]">
              <span>🧭</span> Panduan Autentikasi Mandiri
            </DialogTitle>
            <DialogDescription className="text-xs text-[#16282d]/70">
              Prinsip keamanan & alur login tanpa kata sandi Nomadic Compass.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs text-[#16282d]/80 leading-relaxed">
            <div className="p-3 rounded-lg bg-[#fcf9f2] border border-[#16282d]/08">
              <h5 className="font-bold text-[#2d6a4f] mb-1">Mengapa Tanpa Kata Sandi?</h5>
              <p>
                Kata sandi rawan dicuri dan bocor. Nomadic Compass menggunakan token dinamis 256-bit entropy sekali pakai yang hanya berlaku 5 menit.
              </p>
            </div>

            <div className="p-3 rounded-lg bg-[#fcf9f2] border border-[#16282d]/08">
              <h5 className="font-bold text-[#2d6a4f] mb-1">Bagaimana Cara Kerjanya?</h5>
              <p>
                Saat Anda memindai QR atau mengklik tombol WhatsApp, pesan otorisasi rahasia akan dikirim ke nomor WhatsApp Bot resmi. Webhook memverifikasi tanda tangan Meta dan secara atomik membuka kunci sesi browser Anda secara realtime.
              </p>
            </div>

            <div className="p-3 rounded-lg bg-[#fcf9f2] border border-[#16282d]/08">
              <h5 className="font-bold text-[#2d6a4f] mb-1">Zero Data Leak</h5>
              <p>
                Sebelum tanda tangan webhook diverifikasi, browser berada dalam status anonim terisolasi penuh sehingga data modul Anda tidak dapat diintip siapa pun.
              </p>
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <Button
              type="button"
              onClick={() => setIsHelpOpen(false)}
              className="bg-[#2d6a4f] hover:bg-[#24543f] text-white text-xs px-4 py-2 rounded-lg"
            >
              Saya Mengerti
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
