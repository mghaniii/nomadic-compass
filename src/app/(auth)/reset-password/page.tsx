"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthShell } from "@/components/auth/auth-shell";
import { Lock, CheckCircle } from "lucide-react";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const supabase = createClient();

  useEffect(() => {
    const checkSession = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      setHasSession(!!session)
      setCheckingSession(false)
      if (!session) {
        router.replace('/login?error=no_session')
      }
    }
    checkSession()
  }, [supabase, router])

  if (checkingSession) {
    return (
      <AuthShell
        title="Atur Ulang Kata Sandi"
        description="Masukkan kata sandi baru Anda"
        icon={<Lock className="w-5 h-5" />}
      >
        <div className="w-full max-w-md bg-white border border-[#16282d]/08 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="flex items-center justify-center py-12">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-2 border-[#2d6a4f] border-t-transparent mx-auto mb-3" />
              <p className="text-xs text-[#16282d]/60">Memverifikasi sesi...</p>
            </div>
          </div>
        </div>
      </AuthShell>
    )
  }

  if (!hasSession) {
    return null
  }

  const handleReset = async (e: React.FormEvent) => {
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

    const { error } = await supabase.auth.updateUser({
      password,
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
        title="Kata Sandi Diperbarui"
        description="Kata sandi Anda telah direset. Anda kini bisa masuk dengan kata sandi baru."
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
              <h3 className="text-xl font-bold text-[#16282d]">Kata Sandi Diperbarui</h3>
              <p className="text-xs text-[#16282d]/60 mt-1">
                Kata sandi Anda telah direset. Anda kini bisa masuk dengan kata sandi baru.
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
      title="Atur Ulang Kata Sandi"
      description="Masukkan kata sandi baru Anda"
      icon={<Lock className="w-5 h-5" />}
      backLink="/login"
      backText="Kembali ke Masuk"
    >
      <form onSubmit={handleReset} className="space-y-4">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-600">
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="password" className="text-xs font-medium text-[#16282d]/80">
            Kata Sandi Baru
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
            Konfirmasi Kata Sandi Baru
          </Label>
          <Input
            id="confirmPassword"
            type="password"
            placeholder="Ulangi kata sandi baru"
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
          {loading ? "Memperbarui..." : "Perbarui Kata Sandi"}
        </Button>
      </form>
    </AuthShell>
  );
}