import { Suspense } from 'react';
import '@/app/landing-auth.css';
import { AuthSlidingShell } from '@/components/auth/auth-sliding-shell';

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <AuthSlidingShell initialMode="login" />
    </Suspense>
  );
}
