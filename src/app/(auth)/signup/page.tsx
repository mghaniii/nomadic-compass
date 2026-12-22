import { Suspense } from 'react';
import '@/app/landing-auth.css';
import { AuthSlidingShell } from '@/components/auth/auth-sliding-shell';

export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <AuthSlidingShell initialMode="register" />
    </Suspense>
  );
}
