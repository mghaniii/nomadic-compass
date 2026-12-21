import { Suspense } from 'react';
import '@/app/landing-auth.css';
import { QrAuthView } from '@/components/auth/qr-auth-view';

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default function QrAuthPage() {
  return (
    <Suspense fallback={null}>
      <QrAuthView />
    </Suspense>
  );
}
