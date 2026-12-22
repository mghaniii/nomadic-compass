import { Suspense } from 'react';
import '@/app/landing-auth.css';
import { QrAuthView } from '@/components/auth/qr-auth-view';

export default function QrAuthPage() {
  return (
    <Suspense fallback={null}>
      <QrAuthView />
    </Suspense>
  );
}
