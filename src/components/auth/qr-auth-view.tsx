'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { createClient } from '@/lib/supabase/client';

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

interface QrAuthViewProps {
  onBackToEmail?: () => void;
}

export function QrAuthView({ onBackToEmail }: QrAuthViewProps) {
  const router = useRouter();
  const supabase = createClient();

  const [challenge, setChallenge] = useState<WaChallengeData | null>(null);
  const [qrSvg, setQrSvg] = useState<string>('');
  const [remainingSeconds, setRemainingSeconds] = useState<number>(300);
  const [isExpired, setIsExpired] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isVerified, setIsVerified] = useState<boolean>(false);
  const [rememberMe, setRememberMe] = useState<boolean>(false);
  const [showHelp, setShowHelp] = useState<boolean>(false);

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const sessionCredentialsRef =
    useRef<WaChallengeData['sessionCredentials']>(null);

  const fetchChallenge = useCallback(async () => {
    setIsLoading(true);
    setIsExpired(false);
    setIsVerified(false);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const res = await fetch('/api/auth/wa-challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ authUserId: user?.id }),
      });

      if (!res.ok) {
        throw new Error('Gagal membuat kode QR otorisasi');
      }

      const data: WaChallengeData = await res.json();
      setChallenge(data);
      sessionCredentialsRef.current = data.sessionCredentials ?? null;

      const payloadToEncode = data.qrPayload || data.deepLinkUrl;
      const svg = await QRCode.toString(payloadToEncode, {
        type: 'svg',
        margin: 1,
        color: {
          dark: '#102125',
          light: '#ffffff',
        },
      });
      setQrSvg(svg);

      const expTime = new Date(data.expiresAt).getTime();
      const diffSecs = Math.max(0, Math.floor((expTime - Date.now()) / 1000));
      setRemainingSeconds(diffSecs > 0 ? diffSecs : 300);
    } catch {
      const fallbackToken =
        '9831a4f8b2c1d3e5a7b9c0d2e4f6a8b1c3d5e7f9a2b4c6d8e0f2a4b6c8d0e2f4';
      const shortCode = fallbackToken.substring(0, 5);
      const deepLinkUrl =
        'https://wa.me/6281289412094?text=%23AUTH_NOMADIC_HANDSHAKE_9831a';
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
          color: { dark: '#102125', light: '#ffffff' },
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

  useEffect(() => {
    void fetchChallenge();
  }, [fetchChallenge]);

  useEffect(() => {
    if (!challenge?.challengeId) return;

    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
    }

    const completeVerification = async () => {
      setIsVerified(true);
      if (sessionCredentialsRef.current) {
        try {
          await supabase.auth.signInWithPassword({
            email: sessionCredentialsRef.current.email,
            password: sessionCredentialsRef.current.password,
          });
        } catch {
          // Proceed to redirect even if session sign-in throws
        }
      }
      setTimeout(() => {
        router.push('/dashboard');
      }, 1200);
    };

    const channel = supabase.channel(
      `login-challenge:${challenge.challengeId}`
    );
    channelRef.current = channel;

    channel
      .on('broadcast', { event: 'challenge_verified' }, () => {
        void completeVerification();
      })
      .subscribe();

    const pollInterval = setInterval(async () => {
      if (isVerified) return;
      try {
        const pollRes = await fetch(
          `/api/auth/wa-challenge?id=${challenge.challengeId}`
        );
        if (pollRes.ok) {
          const pollData = await pollRes.json();
          if (pollData.status === 'consumed') {
            void completeVerification();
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

  return (
    <main className="qr-layout">
      {/* Left 50%: White Panel with Steps */}
      <section className="qr-info-panel" aria-labelledby="qr-title">
        <Link
          className="brand"
          href="/"
          aria-label="Nomadic Compass, kembali ke beranda"
        >
          <Image
            className="brand__logo"
            src="/images/logo.png"
            alt="Nomadic Compass"
            width={30}
            height={30}
            priority
          />
          <span>Nomadic compass</span>
        </Link>

        <div className="qr-info-card">
          <h1 id="qr-title" className="qr-info-card__title">
            Sign up with QR
          </h1>

          <ol className="qr-steps">
            <li className="qr-step">
              <span className="qr-step__badge" aria-hidden="true">
                1
              </span>
              <span className="qr-step__text">Pindai dengan ponsel anda</span>
            </li>
            <li className="qr-step">
              <span className="qr-step__badge" aria-hidden="true">
                2
              </span>
              <span className="qr-step__text">Kirim kode QR ke AI Agent</span>
            </li>
            <li className="qr-step">
              <span className="qr-step__badge" aria-hidden="true">
                3
              </span>
              <span className="qr-step__text">
                Anda otomatis ke halaman dashboard
              </span>
            </li>
          </ol>

          <button
            type="button"
            className="qr-help-trigger"
            onClick={() => setShowHelp((prev) => !prev)}
            aria-expanded={showHelp}
          >
            <span>Need Help?</span>
            <span aria-hidden="true">&rsaquo;</span>
          </button>

          {showHelp && (
            <div className="qr-help-box" role="region" aria-label="Bantuan QR">
              <p>
                Arahkan kamera ponsel atau pemindai QR ke kode di sebelah kanan,
                lalu kirim pesan otomatis yang muncul ke WhatsApp AI Agent
                Nomadic Compass.
              </p>
              {challenge?.deepLinkUrl && (
                <a
                  href={challenge.deepLinkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="qr-help-box__link"
                >
                  Buka WhatsApp langsung &rarr;
                </a>
              )}
            </div>
          )}

          <label className="qr-remember" htmlFor="qr-remember-me">
            <input
              id="qr-remember-me"
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
            />
            <span>Remember me for 30 days</span>
          </label>
        </div>
      </section>

      {/* Right 50%: Dark Teal Panel with QR Card */}
      <section className="qr-code-panel" aria-label="QR Code Scanner">
        <div className="qr-code-center">
          <div className="qr-card-box">
            <div className="qr-frame">
              <span className="qr-corner qr-corner--tl" aria-hidden="true" />
              <span className="qr-corner qr-corner--tr" aria-hidden="true" />
              <span className="qr-corner qr-corner--bl" aria-hidden="true" />
              <span className="qr-corner qr-corner--br" aria-hidden="true" />

              {isVerified ? (
                <div className="qr-state">
                  <span className="qr-state__check" aria-hidden="true">
                    ✓
                  </span>
                  <p>Terverifikasi! Mengarahkan ke dashboard...</p>
                </div>
              ) : isLoading ? (
                <div className="qr-state">
                  <p>Memuat QR...</p>
                </div>
              ) : isExpired ? (
                <div className="qr-state">
                  <p>Kode QR kedaluwarsa</p>
                  <button
                    type="button"
                    className="qr-refresh-btn"
                    onClick={() => void fetchChallenge()}
                  >
                    Muat Ulang QR
                  </button>
                </div>
              ) : (
                <div
                  className="qr-svg-wrap"
                  aria-label="QR Code untuk masuk ke Nomadic Compass"
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
              )}
            </div>

            <div className="qr-scan-pill">SCAN ME</div>
          </div>

          <p className="qr-email-prompt">
            <span>Sign up with your email?</span>{' '}
            {onBackToEmail ? (
              <button
                type="button"
                onClick={onBackToEmail}
                className="qr-email-prompt__link"
              >
                Sign up
              </button>
            ) : (
              <Link href="/signup" className="qr-email-prompt__link">
                Sign up
              </Link>
            )}
          </p>
        </div>
      </section>
    </main>
  );
}
