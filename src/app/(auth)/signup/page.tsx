"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthShell } from "@/components/auth/auth-shell";
import { MessageSquare, CheckCircle, ArrowRight } from "lucide-react";

// `Suspense` opts the component out of static prerendering
// unless wrapped in Suspense — same pattern as /login.
export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <SignupPageInner />
    </Suspense>
  );
}

function SignupPageInner() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const supabase = createClient();

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError("Kata sandi tidak cocok");
      return;
    }

    if (password.length < 6) {
      setError("Kata sandi minimal 6 karakter");
      return;
    }

    setLoading(true);

    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
        },
        emailRedirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
      },
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    setSuccess(true);
    setLoading(false);
  };

  if (success) {
    return (
      <AuthShell
        title="Cek Email Anda"
        description={`Kami telah mengirimkan tautan konfirmasi ke ${email}. Silakan cek kotak masuk dan klik tautan untuk memverifikasi akun.`}
        icon={<CheckCircle className="w-5 h-5" />}
        backLink="/login"
        backText="Kembali ke Masuk"
      >
        <div className="space-y-4">
          <div className="w-full max-w-md bg-white border border-[#16282d]/08 rounded-2xl p-6 sm:p-8 shadow-sm">
            <div className="text-center">
              <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-[#2d6a4f]/10 mx-auto">
                <CheckCircle className="h-6 w-6 text-[#2d6a4f]" />
              </div>
              <h3 className="text-xl font-bold text-[#16282d]">Cek Email Anda</h3>
              <p className="text-xs text-[#16282d]/60 mt-1">
                Kami telah mengirimkan tautan konfirmasi ke
                <span className="text-[#16282d]">{email}</span>. Silakan cek
                kotak masuk dan klik tautan untuk memverifikasi akun.
              </p>
            </div>
            <Link href="/login">
              <Button
                variant="outline"
                className="w-full border-[#16282d]/15 text-[#16282d]/70 hover:bg-[#f4efe4] hover:text-[#16282d]"
              >
                Kembali ke Masuk
              </Button>
            </Link>
          </div>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Daftar Akun"
      description="Buat akun pembelajar Nomadic Compass Anda"
      icon={<MessageSquare className="w-5 h-5" />}
      backLink="/login"
      backText="Kembali ke Masuk"
    >
      <form onSubmit={handleSignup} className="space-y-4">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-600">
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="fullName" className="text-xs font-medium text-[#16282d]/80">
            Nama Lengkap
          </Label>
          <Input
            id="fullName"
            type="text"
            placeholder="Contoh: Alex Pratama"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
            className="border-[#16282d]/15 text-xs bg-[#fcf9f2]"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="email" className="text-xs font-medium text-[#16282d]/80">
            Email
          </Label>
          <Input
            id="email"
            type="email"
            placeholder="anda@contoh.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="border-[#16282d]/15 text-xs bg-[#fcf9f2]"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="password" className="text-xs font-medium text-[#16282d]/80">
            Kata Sandi
          </Label>
          <Input
            id="password"
            type="password"
            placeholder="Minimal 6 karakter"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className="border-[#16282d]/15 text-xs bg-[#fcf9f2]"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="confirmPassword" className="text-xs font-medium text-[#16282d]/80">
            Konfirmasi Kata Sandi
          </Label>
          <Input
            id="confirmPassword"
            type="password"
            placeholder="Ulangi kata sandi"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            className="border-[#16282d]/15 text-xs bg-[#fcf9f2]"
          />
        </div>

        <Button
          type="submit"
          disabled={loading}
          className="w-full bg-[#16282d] hover:bg-[#233a41] text-white text-xs font-semibold py-2.5 rounded-xl transition-all"
        >
          {loading ? "Mendaftarkan..." : "Daftar Sekarang"}
        </Button>

        <p className="text-center text-xs text-[#16282d]/60">
          Sudah punya akun?{' '}
          <Link
            href="/login"
            className="text-[#2d6a4f] hover:underline font-medium inline-flex items-center gap-1"
          >
            Masuk di sini
            <ArrowRight className="w-3 h-3" />
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}