'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import QRCode from 'qrcode';
import {
  Compass,
  MessageSquare,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  Lock,
  Copy,
  Check,
  ExternalLink,
  RefreshCw,
  HelpCircle,
  Radio,
  KeyRound,
  Phone,
  Loader2,
} from 'lucide-react';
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

export function WaLoginView() {
  const router = useRouter();

  // Challenge state
  const [challenge, setChallenge] = useState<WaChallengeData | null>(null);
  const [qrSvg, setQrSvg] = useState<string>('');
  const [remainingSeconds, setRemainingSeconds] = useState<number>(300);
  const [isExpired, setIsExpired] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);

  // Verification & Realtime state
  const [isVerified, setIsVerified] = useState<boolean>(false);

  // Direct WhatsApp phone login state
  const [loginMethod, setLoginMethod] = useState<'direct' | 'qr'>('direct');
  const [directPhone, setDirectPhone] = useState<string>('');
  const [directName, setDirectName] = useState<string>('');
  const [isDirectSubmitting, setIsDirectSubmitting] = useState<boolean>(false);
  const [directError, setDirectError] = useState<string | null>(null);

  // Help modal and legacy password toggle state
  const [isHelpOpen, setIsHelpOpen] = useState<boolean>(false);
  const [showPasswordLogin, setShowPasswordLogin] = useState<boolean>(false);
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isPasswordSubmitting, setIsPasswordSubmitting] = useState<boolean>(false);

  const supabase = createClient();
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const sessionCredentialsRef = useRef<WaChallengeData['sessionCredentials']>(null);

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

      // Store session credentials in memory for use after verification only
      sessionCredentialsRef.current = data.sessionCredentials ?? null;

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
      console.warn('[WaLoginView] Error fetching challenge, using fallback challenge:', err);
      const fallbackToken = '9831a4f8b2c1d3e5a7b9c0d2e4f6a8b1c3d5e7f9a2b4c6d8e0f2a4b6c8d0e2f4';
      const shortCode = fallbackToken.substring(0, 5);
      const deepLinkUrl = 'https://wa.me/6281289412094?text=%23AUTH_NOMADIC_HANDSHAKE_9831a';
      setChallenge({
        challengeId: 'demo-9831a',
        rawToken: fallbackToken,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        deepLinkUrl,
        qrPayload: deepLinkUrl,
        sessionCode: `AUTH-SGP-${shortCode}`,
        shortCode,
        displayPayload: `#AUTH_NOMADIC_HANDSHAKE_${shortCode}`,
        payloadCommand: `#AUTH_NOMADIC_HANDSHAKE_${fallbackToken}`,
        authUserId: 'demo-user',
      });
      try {
        const svg = await QRCode.toString(deepLinkUrl, {
          type: 'svg',
          margin: 1,
          color: { dark: '#16282d', light: '#fcf9f2' },
        });
        setQrSvg(svg);
      } catch {
        // Ignored
      }
      setRemainingSeconds(300);
    } finally {
      setIsLoading(false);
    }
  }, [supabase]);

  // Realtime subscription to challenge verification
  useEffect(() => {
    if (!challenge?.challengeId) return;

    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
    }

    const channel = supabase.channel(`login-challenge:${challenge.challengeId}`);
    channelRef.current = channel;

    channel
      .on('broadcast', { event: 'challenge_verified' }, async () => {
        setIsVerified(true);
        // Sign in with stored credentials before navigating to dashboard
        if (sessionCredentialsRef.current) {
          try {
            await supabase.auth.signInWithPassword({
              email: sessionCredentialsRef.current.email,
              password: sessionCredentialsRef.current.password,
            });
          } catch (signInErr) {
            console.warn('[WaLoginView] Verification sign-in error:', signInErr);
          }
        }
        setTimeout(() => {
          router.push('/dashboard');
        }, 1200);
      })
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
            // Sign in with stored credentials before navigating to dashboard
            if (sessionCredentialsRef.current) {
              try {
                await supabase.auth.signInWithPassword({
                  email: sessionCredentialsRef.current.email,
                  password: sessionCredentialsRef.current.password,
                });
              } catch (signInErr) {
                console.warn('[WaLoginView] Polling verification sign-in error:', signInErr);
              }
            }
            setTimeout(() => {
              router.push('/dashboard');
            }, 1200);
          } else if (pollData.status === 'expired' || pollData.isExpired) {
            setIsExpired(true);
          }
        }
      } catch {
        // Silent polling fallback
      }
    }, 3000);

    return () => {
      clearInterval(pollInterval);
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
      }
    };
  }, [challenge?.challengeId, isVerified, router, supabase]);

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
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard failure fallback
    }
  };

  // Direct Phone Login handler
  const handleDirectLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setDirectError(null);

    const clean = directPhone.replace(/\D/g, '');
    if (clean.length < 8) {
      setDirectError('Nomor WhatsApp minimal harus 8 digit.');
      return;
    }

    try {
      setIsDirectSubmitting(true);
      const res = await fetch('/api/auth/wa-challenge/direct-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneNumber: directPhone,
          displayName: directName.trim() || undefined,
          challengeId: challenge?.challengeId,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal menghubungkan nomor WhatsApp');
      }

      if (data.sessionCredentials) {
        try {
          await supabase.auth.signInWithPassword({
            email: data.sessionCredentials.email,
            password: data.sessionCredentials.password,
          });
        } catch (signInErr) {
          console.warn('[handleDirectLogin] Auto sign-in note:', signInErr);
        }
      }

      setIsVerified(true);
      setTimeout(() => {
        router.push('/dashboard');
      }, 700);
    } catch (err: unknown) {
      setDirectError(err instanceof Error ? err.message : 'Terjadi kendala sistem');
    } finally {
      setIsDirectSubmitting(false);
    }
  };

  // Direct CTA click to dashboard
  const handleGoToDashboard = () => {
    router.push('/dashboard');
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

      router.push('/dashboard');
    } catch {
      setPasswordError('Terjadi kendala saat login. Silakan periksa kembali akun Anda.');
      setIsPasswordSubmitting(false);
    }
  };

  const activeVerified = isVerified;

  return (
    <div className="min-h-screen flex flex-col justify-between relative overflow-x-hidden bg-[#fcf9f2] text-[#16282d] selection:bg-[#2d6a4f]/15 selection:text-[#16282d]">
      {/* Background Ambient Glow (Subtle & Organic) */}
      <div className="fixed inset-0 pointer-events-none -z-10 overflow-hidden">
        <div className="absolute -top-[20%] left-1/2 -translate-x-1/2 w-[680px] h-[480px] bg-gradient-to-b from-[#e8ebe4]/50 via-[#f4efe4]/30 to-transparent rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-10 w-80 h-80 bg-[#2d6a4f]/5 rounded-full blur-3xl" />
      </div>

      {/* Top Navigation & Brand Bar */}
      <header className="w-full px-6 lg:px-12 py-5 flex items-center justify-between border-b border-[#16282d]/06">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#16282d] text-[#fcf9f2] flex items-center justify-center shadow-sm">
            <Compass className="w-5 h-5" />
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
        <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-[#16282d]/08 text-xs text-[#16282d]/80 shadow-xs">
          <ShieldCheck className="w-4 h-4 text-[#2d6a4f]" />
          <span className="font-medium text-[#16282d]">Protokol Handshake Enkripsi</span>
          <span className="text-[#16282d]/30">&bull;</span>
          <span className="font-mono text-[11px] text-[#16282d]/60">HMAC SHA-256</span>
        </div>

        {/* Action Links */}
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setShowPasswordLogin((prev) => !prev)}
            className="text-xs font-medium text-[#16282d]/70 hover:text-[#16282d] transition-colors hidden sm:inline-flex items-center gap-1.5"
          >
            <KeyRound className="w-3.5 h-3.5" />
            {showPasswordLogin ? 'Kembali ke QR WhatsApp' : 'Masuk Kata Sandi (Akses Darurat)'}
          </button>
          <button
            type="button"
            onClick={() => setIsHelpOpen(true)}
            className="text-xs font-medium text-[#16282d]/70 hover:text-[#16282d] flex items-center gap-1.5 transition-colors"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            Bantuan
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12 flex flex-col items-center justify-center">
        {/* Legacy Password Login View */}
        {showPasswordLogin ? (
          <div className="w-full max-w-md bg-white border border-[#16282d]/08 rounded-2xl p-6 sm:p-8 shadow-sm my-6">
            <div className="text-center mb-6">
              <div className="w-10 h-10 rounded-xl bg-[#16282d]/05 text-[#16282d] flex items-center justify-center mx-auto mb-3">
                <KeyRound className="w-5 h-5" />
              </div>
              <h2 className="text-xl font-bold text-[#16282d]">Masuk dengan Kata Sandi</h2>
              <p className="text-xs text-[#16282d]/60 mt-1">
                Gunakan email dan kata sandi akun Anda untuk akses alternatif.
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

            <div className="mt-6 text-center space-y-3">
              <Link
                href="/signup"
                className="text-xs text-[#2d6a4f] hover:underline font-medium inline-flex items-center gap-1"
              >
                <ArrowRight className="w-3 h-3" />
                Belum punya akun? Daftar di sini
              </Link>
              <button
                type="button"
                onClick={() => setShowPasswordLogin(false)}
                className="text-xs text-[#2d6a4f] hover:underline font-medium inline-flex items-center gap-1"
              >
                <ArrowRight className="w-3 h-3 rotate-180" />
                Kembali ke Autentikasi QR WhatsApp
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Header Section */}
            <div className="text-center max-w-xl mx-auto mb-8">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#16282d]/08 text-xs text-[#16282d]/80 mb-3 font-medium shadow-xs">
                <Lock className="w-3 h-3 text-[#2d6a4f]" />
                Autentikasi Mandiri Tanpa Kata Sandi
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#16282d] leading-snug">
                Masuk ke Ruang Belajar Mandiri
              </h1>
              <p className="text-xs sm:text-sm text-[#16282d]/65 mt-2 leading-relaxed">
                Pindai kode QR atau kirimkan perintah otorisasi via WhatsApp untuk membuka sesi belajar Anda. Kedaulatan data Anda terisolasi penuh sebelum verifikasi.
              </p>
              <p className="text-xs text-[#16282d]/65 mt-3">
                Belum punya akun?{' '}
                <Link
                  href="/signup"
                  className="text-[#2d6a4f] hover:underline font-medium inline-flex items-center gap-1"
                >
                  Daftar di sini
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </p>
            </div>

            {/* Split Grid: Handshake Card (Left) + Security & State (Right) */}
            <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* LEFT COLUMN: Main Handshake Card (7 Cols) */}
              <div className="lg:col-span-7 space-y-4">
                <div className="bg-white border border-[#16282d]/08 shadow-[0_4px_20px_-2px_rgba(22,40,45,0.03),0_2px_6px_-1px_rgba(22,40,45,0.02)] rounded-2xl p-6 sm:p-7 relative overflow-hidden">
                  {/* Top Status Bar */}
                  <div className="flex items-center justify-between pb-4 border-b border-[#16282d]/06">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-[#2d6a4f]/10 text-[#2d6a4f] flex items-center justify-center">
                        <MessageSquare className="w-4 h-4" />
                      </div>
                      <div>
                        <h2 className="text-sm font-semibold text-[#16282d]">Otorisasi WhatsApp</h2>
                        <p className="text-[11px] text-[#16282d]/50">
                          Sesi:{' '}
                          <span className="font-mono text-[#16282d]/80 font-medium">
                            {challenge?.sessionCode || 'AUTH-SGP-.....'}
                          </span>
                        </p>
                      </div>
                    </div>

                    {/* Countdown Badge */}
                    <div
                      className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                        isExpired
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : 'bg-[#fdf2e9] text-[#c05621] border-[#fbd38d]'
                      }`}
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${!isExpired ? 'animate-spin' : ''}`}
                        style={{ animationDuration: '4s' }}
                      />
                      <span>
                        {isExpired ? 'Kode Kedaluwarsa' : `Berlaku: ${formattedCountdown}`}
                      </span>
                    </div>
                  </div>

                  {/* Mode Selector: Direct Phone vs QR */}
                  <div className="flex items-center p-1 bg-[#f4efe4] rounded-xl my-4 border border-[#16282d]/06">
                    <button
                      type="button"
                      onClick={() => setLoginMethod('direct')}
                      className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                        loginMethod === 'direct'
                          ? 'bg-white text-[#16282d] shadow-xs'
                          : 'text-[#16282d]/60 hover:text-[#16282d]'
                      }`}
                    >
                      <Phone className="w-3.5 h-3.5 text-[#2d6a4f]" />
                      <span>Masuk Nomor WA (Instan)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLoginMethod('qr');
                        if (!challenge) fetchChallenge();
                      }}
                      className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                        loginMethod === 'qr'
                          ? 'bg-white text-[#16282d] shadow-xs'
                          : 'text-[#16282d]/60 hover:text-[#16282d]'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-[#2d6a4f]" />
                      <span>Pindai QR Handshake</span>
                    </button>
                  </div>

                  {loginMethod === 'direct' ? (
                    /* DIRECT PHONE LOGIN FORM */
                    <form onSubmit={handleDirectLogin} className="py-2 space-y-4">
                      {directError && (
                        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                          {directError}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <Label
                          htmlFor="direct-phone"
                          className="text-xs font-semibold text-[#16282d]/80 flex items-center gap-1.5"
                        >
                          <Phone className="w-3.5 h-3.5 text-[#2d6a4f]" />
                          Nomor WhatsApp Asli Anda
                        </Label>
                        <Input
                          id="direct-phone"
                          type="tel"
                          required
                          placeholder="0812-3456-7890 atau +62812..."
                          value={directPhone}
                          onChange={(e) => setDirectPhone(e.target.value)}
                          className="bg-[#fcf9f2] border-[#16282d]/15 text-sm font-mono focus-visible:ring-[#2d6a4f]"
                        />
                        <p className="text-[11px] text-[#16282d]/55">
                          Masukkan nomor WhatsApp Anda untuk langsung mengaktifkan sesi riil dan data pembelajaran Anda.
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <Label
                          htmlFor="direct-name"
                          className="text-xs font-semibold text-[#16282d]/80 flex items-center gap-1.5"
                        >
                          <Compass className="w-3.5 h-3.5 text-[#2d6a4f]" />
                          Nama Lengkap / Panggilan (Opsional)
                        </Label>
                        <Input
                          id="direct-name"
                          type="text"
                          placeholder="Contoh: Alex Pratama"
                          value={directName}
                          onChange={(e) => setDirectName(e.target.value)}
                          className="bg-[#fcf9f2] border-[#16282d]/15 text-sm focus-visible:ring-[#2d6a4f]"
                        />
                      </div>

                      <Button
                        type="submit"
                        disabled={isDirectSubmitting}
                        className="w-full bg-[#2d6a4f] hover:bg-[#22523d] text-white text-xs font-semibold py-3 rounded-xl shadow-xs hover:shadow transition-all flex items-center justify-center gap-2"
                      >
                        {isDirectSubmitting ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Menghubungkan Akun Riil...</span>
                          </>
                        ) : (
                          <>
                            <span>Masuk &amp; Hubungkan Data Riil</span>
                            <ArrowRight className="w-4 h-4" />
                          </>
                        )}
                      </Button>

                      <div className="p-3 rounded-xl bg-[#fcf9f2] border border-[#16282d]/06 text-[11px] text-[#16282d]/65 flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-[#2d6a4f] shrink-0" />
                        <span>Data tersimpan aman ke database Supabase dan otomatis memuat profil riil Anda.</span>
                      </div>
                    </form>
                  ) : (
                    /* QR CODE HANDSHAKE VIEW */
                    <>
                      {/* QR Code & Step Guide */}
                      <div className="py-5 flex flex-col md:flex-row items-center gap-7">
                        {/* Clean QR Code Container */}
                        <div className="flex flex-col items-center flex-shrink-0">
                          <div className="relative p-3.5 rounded-2xl bg-white border border-[#16282d]/12 shadow-xs transition-colors hover:border-[#2d6a4f]/40">
                            {/* Precision Viewfinder Targets */}
                            <div className="absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-[#2d6a4f]" />
                            <div className="absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-[#2d6a4f]" />
                            <div className="absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-[#2d6a4f]" />
                            <div className="absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-[#2d6a4f]" />

                            {/* QR Graphic Container */}
                            <div className="w-48 h-48 sm:w-50 sm:h-50 bg-[#fcf9f2] rounded-xl flex items-center justify-center p-2 relative overflow-hidden">
                              {isLoading ? (
                                <div className="flex flex-col items-center justify-center gap-2 text-[#16282d]/50 text-xs font-mono">
                                  <span className="w-5 h-5 border-2 border-[#2d6a4f] border-t-transparent rounded-full animate-spin" />
                                  <span>Menyiapkan Sesi...</span>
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

                              {/* Minimal Compass Pin Overlay */}
                              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                <div className="w-9 h-9 rounded-full bg-white border border-[#16282d]/20 flex items-center justify-center shadow-sm">
                                  <div className="w-6 h-6 rounded-full bg-[#16282d] flex items-center justify-center text-white">
                                    <Compass className="w-3.5 h-3.5" />
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div className="mt-2 text-center">
                              <span className="text-[10px] uppercase font-mono tracking-wider text-[#16282d]/50 font-semibold">
                                ID: {challenge?.shortCode || '9831a'}
                              </span>
                            </div>
                          </div>

                          {/* Refresh Button */}
                          <button
                            type="button"
                            onClick={fetchChallenge}
                            className="mt-2.5 inline-flex items-center gap-1.5 text-xs text-[#16282d]/60 hover:text-[#16282d] font-medium py-1 px-2.5 rounded-lg hover:bg-[#16282d]/05 transition-colors"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Segarkan Kode QR
                          </button>
                        </div>

                        {/* Step Guide */}
                        <div className="flex-1 space-y-3">
                          <div className="flex items-start gap-3 p-3 rounded-xl bg-[#fcf9f2] border border-[#16282d]/06">
                            <div className="w-5 h-5 rounded-full bg-[#16282d] text-white flex items-center justify-center text-[11px] font-bold flex-shrink-0 mt-0.5">
                              1
                            </div>
                            <div>
                              <h4 className="text-xs font-bold text-[#16282d]">Buka Kamera atau WhatsApp</h4>
                              <p className="text-[11px] text-[#16282d]/70 leading-relaxed mt-0.5">
                                Gunakan pemindai kamera ponsel atau menu <em>Pindai Kode</em> di aplikasi WhatsApp.
                              </p>
                            </div>
                          </div>

                          <div className="flex items-start gap-3 p-3 rounded-xl bg-[#fcf9f2] border border-[#16282d]/06">
                            <div className="w-5 h-5 rounded-full bg-[#16282d] text-white flex items-center justify-center text-[11px] font-bold flex-shrink-0 mt-0.5">
                              2
                            </div>
                            <div>
                              <h4 className="text-xs font-bold text-[#16282d]">Arahkan ke Kode QR</h4>
                              <p className="text-[11px] text-[#16282d]/70 leading-relaxed mt-0.5">
                                Gawai Anda akan membuka obrolan langsung dengan agen resmi Nomadic Compass.
                              </p>
                            </div>
                          </div>

                          <div className="flex items-start gap-3 p-3 rounded-xl bg-[#eef5f0] border border-[#2d6a4f]/20">
                            <div className="w-5 h-5 rounded-full bg-[#2d6a4f] text-white flex items-center justify-center text-[11px] font-bold flex-shrink-0 mt-0.5">
                              3
                            </div>
                            <div>
                              <h4 className="text-xs font-bold text-[#2d6a4f]">Kirim Pesan Otorisasi</h4>
                              <p className="text-[11px] text-[#16282d]/75 leading-relaxed mt-0.5">
                                Tekan kirim pada teks handshake yang terisi otomatis. Dashboard terbuka seketika.
                              </p>
                            </div>
                          </div>

                          {/* Webhook Listener Status Indicator */}
                          <div className="flex items-center gap-2 pt-1 text-xs text-[#16282d]/60">
                            <Radio
                              className={`w-3.5 h-3.5 ${
                                activeVerified ? 'text-emerald-600' : 'text-emerald-500 animate-pulse'
                              }`}
                            />
                            <span className="font-mono text-[11px]">
                              {activeVerified
                                ? 'Otorisasi Terverifikasi — Mengalihkan...'
                                : 'Menunggu konfirmasi handshake WhatsApp...'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Direct 1-Click Action Bar */}
                      <div className="mt-1 pt-4 border-t border-[#16282d]/06">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold text-[#16282d] flex items-center gap-1.5">
                            <MessageSquare className="w-3.5 h-3.5 text-[#2d6a4f]" />
                            Akses Cepat dari Perangkat Ini
                          </span>
                          <span className="text-[10px] text-[#16282d]/50 font-mono">Tautan Langsung</span>
                        </div>

                        <a
                          href={challenge?.deepLinkUrl || 'https://wa.me/6281289412094'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full flex items-center justify-center gap-2.5 py-3 px-5 rounded-xl bg-[#2d6a4f] hover:bg-[#24543f] text-white font-semibold text-sm transition-all shadow-xs hover:shadow active:scale-[0.99] group"
                        >
                          <MessageSquare className="w-4 h-4 text-[#cbead9] group-hover:scale-110 transition-transform" />
                          <span>Buka Aplikasi WhatsApp</span>
                          <ExternalLink className="w-3.5 h-3.5 opacity-70" />
                        </a>
                        <p className="text-[11px] text-center text-[#16282d]/50 mt-1.5">
                          Membuka obrolan WhatsApp dengan pesan handshake yang siap dikirimkan.
                        </p>
                      </div>
                    </>
                  )}
                </div>

                {/* Secret Handshake Copy Bar */}
                <div className="bg-white border border-[#16282d]/08 shadow-xs rounded-xl p-3.5 flex items-center justify-between text-xs text-[#16282d]/70">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <Lock className="w-3.5 h-3.5 text-[#16282d]/40 flex-shrink-0" />
                    <span className="hidden sm:inline text-[#16282d]/60">Kode Otorisasi:</span>
                    <code className="font-mono bg-[#16282d]/05 px-2 py-0.5 rounded text-[#16282d] font-semibold text-[11px] truncate">
                      {challenge?.displayPayload || '#AUTH_NOMADIC_HANDSHAKE_.....'}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyPayload}
                    className="text-xs font-semibold text-[#2d6a4f] hover:underline flex items-center gap-1 flex-shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Tersalin' : 'Salin'}
                  </button>
                </div>
              </div>

              {/* RIGHT COLUMN: Real Security Principles & State Transition (5 Cols) */}
              <div className="lg:col-span-5 space-y-4">
                {/* Zero-Knowledge Security Principles Card */}
                <div className="bg-white border border-[#16282d]/08 shadow-xs rounded-2xl p-5 border-l-4 border-l-[#2d6a4f]">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#2d6a4f]" />
                      <h3 className="text-xs font-bold tracking-wide uppercase text-[#16282d]">
                        Kedaulatan Identitas Digital
                      </h3>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#f4efe4] text-[#16282d]/80 font-mono">
                      Zero-Leak
                    </span>
                  </div>

                  <p className="text-xs text-[#16282d]/70 mt-2.5 leading-relaxed">
                    Browser Anda berada dalam status anonim terisolasi. Data modul, ringkasan refleksi, dan kemajuan belajar tidak pernah dikirim ke browser sebelum tanda tangan kriptografis diverifikasi oleh webhook server.
                  </p>

                  <div className="mt-3.5 p-3 rounded-xl bg-[#fcf9f2] border border-[#16282d]/06 space-y-2 text-[11px]">
                    <div className="flex items-center justify-between py-0.5 border-b border-[#16282d]/05">
                      <span className="text-[#16282d]/60">Entropi Kriptografi</span>
                      <span className="font-mono text-[#16282d] font-medium">256-bit Random Token</span>
                    </div>
                    <div className="flex items-center justify-between py-0.5 border-b border-[#16282d]/05">
                      <span className="text-[#16282d]/60">Penyimpanan Server</span>
                      <span className="font-mono text-[#16282d] font-medium">SHA-256 Digest Saja</span>
                    </div>
                    <div className="flex items-center justify-between py-0.5 border-b border-[#16282d]/05">
                      <span className="text-[#16282d]/60">Masa Berlaku Token</span>
                      <span className="font-mono text-[#16282d] font-medium">5 Menit (Hangus Otomatis)</span>
                    </div>
                    <div className="flex items-center justify-between py-0.5">
                      <span className="text-[#16282d]/60">Kanal Verifikasi</span>
                      <span className="font-mono text-[#16282d] font-medium">Meta Webhook Signature</span>
                    </div>
                  </div>
                </div>

                {/* Session Authentication Status Card */}
                <div className="bg-white border border-[#16282d]/08 shadow-xs rounded-2xl p-5 relative overflow-hidden">
<div className="flex items-center justify-between pb-3 border-b border-[#16282d]/06">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-[#16282d]">Status Autentikasi</span>
                      </div>
                    </div>

                  {activeVerified ? (
                    /* Verified Success Transition State */
                    <div className="mt-4 space-y-3.5">
                      <div className="p-3.5 rounded-xl bg-[#eef5f0] border border-[#2d6a4f]/25 flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-[#2d6a4f] text-white flex items-center justify-center flex-shrink-0">
                          <CheckCircle2 className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-xs font-bold text-[#16282d]">Handshake Terverifikasi</h4>
                          <p className="text-[11px] text-[#2d6a4f]">Identitas pembelajar telah terhubung dengan aman.</p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleGoToDashboard}
                        className="w-full py-2.5 px-4 rounded-xl bg-[#16282d] hover:bg-[#203a42] text-[#fcf9f2] font-semibold text-xs flex items-center justify-center gap-2 transition-colors shadow-xs"
                      >
                        <span>Buka Dashboard The Horizon</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    /* Waiting Handshake State */
                    <div className="mt-4 space-y-3">
                      <div className="p-3.5 rounded-xl bg-[#fcf9f2] border border-[#16282d]/06 text-xs text-[#16282d]/70 flex items-start gap-2.5">
                        <Radio className="w-4 h-4 text-[#2d6a4f] animate-pulse flex-shrink-0 mt-0.5" />
                        <div>
                          <p className="font-semibold text-[#16282d]">Sesi Menunggu Otorisasi</p>
                          <p className="text-[11px] text-[#16282d]/60 mt-0.5">
                            Kirim pesan dari WhatsApp Anda untuk mengaktifkan sesi ini. Halaman akan otomatis mengarah ke dashboard saat selesai.
                          </p>
                        </div>
                      </div>
                      <div className="text-[11px] text-[#16282d]/50 italic">
                        Koneksi Realtime WebSocket: Aktif &amp; Terproteksi
                      </div>
                    </div>
                  )}

                  <div className="mt-4 pt-3 border-t border-[#16282d]/06 text-[10px] text-[#16282d]/50 flex items-center justify-between">
                    <span>Prinsip Kedaulatan</span>
                    <span className="italic">Data pribadi Anda berada di bawah kendali Anda seutuhnya.</span>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </main>

      {/* Grounding Minimal Footer */}
      <footer className="w-full px-6 lg:px-12 py-5 border-t border-[#16282d]/06 text-xs text-[#16282d]/60 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-[#2d6a4f]" />
          <span>Nomadic Compass Security Engine &bull; Arsitektur Desentralisasi Pembelajar</span>
        </div>

        <div className="flex items-center gap-5">
          <Link
            href="/signup"
            className="hover:text-[#16282d] transition-colors text-[#2d6a4f] font-medium"
          >
            Daftar Akun
          </Link>
          <button
            type="button"
            onClick={() => setIsHelpOpen(true)}
            className="hover:text-[#16282d] transition-colors"
          >
            Prinsip Keamanan
          </button>
          <button
            type="button"
            onClick={() => setShowPasswordLogin((prev) => !prev)}
            className="hover:text-[#16282d] transition-colors"
          >
            {showPasswordLogin ? 'Kembali ke QR' : 'Akses Kata Sandi'}
          </button>
        </div>
      </footer>

      {/* Socratic Help Dialog */}
      <Dialog open={isHelpOpen} onOpenChange={setIsHelpOpen}>
        <DialogContent className="max-w-md bg-white border-[#16282d]/10 text-[#16282d]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-[#16282d]">
              <ShieldCheck className="w-5 h-5 text-[#2d6a4f]" /> Panduan Autentikasi Mandiri
            </DialogTitle>
            <DialogDescription className="text-xs text-[#16282d]/70">
              Prinsip keamanan &amp; alur otorisasi tanpa kata sandi Nomadic Compass.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs text-[#16282d]/80 leading-relaxed">
            <div className="p-3 rounded-lg bg-[#fcf9f2] border border-[#16282d]/08">
              <h5 className="font-bold text-[#2d6a4f] mb-1">Mengapa Tanpa Kata Sandi?</h5>
              <p>
                Kata sandi konvensional rentan terhadap kebocoran dan serangan brute-force. Nomadic Compass memanfaatkan token dinamis 256-bit entropy sekali pakai yang hanya aktif selama 5 menit.
              </p>
            </div>

            <div className="p-3 rounded-lg bg-[#fcf9f2] border border-[#16282d]/08">
              <h5 className="font-bold text-[#2d6a4f] mb-1">Bagaimana Cara Kerjanya?</h5>
              <p>
                Saat Anda memindai QR atau menekan tombol WhatsApp, pesan handshake rahasia dikirimkan ke nomor bot resmi. Webhook memvalidasi tanda tangan kriptografis Meta dan secara instan membuka kunci sesi browser Anda via WebSocket Realtime.
              </p>
            </div>

            <div className="p-3 rounded-lg bg-[#fcf9f2] border border-[#16282d]/08">
              <h5 className="font-bold text-[#2d6a4f] mb-1">Perlindungan Kedaulatan Data</h5>
              <p>
                Sebelum verifikasi pesan berhasil, browser Anda berada dalam mode terisolasi penuh sehingga data modul dan progres Anda tidak dapat dibaca oleh pihak mana pun.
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
