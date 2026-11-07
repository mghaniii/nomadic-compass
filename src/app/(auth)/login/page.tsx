"use client";

import { Suspense } from "react";
import { WaLoginView } from "@/components/auth/wa-login-view";

// `useSearchParams` in WaLoginView opts the component out of static prerendering
// unless it sits under a Suspense boundary.
export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <WaLoginView />
    </Suspense>
  );
}

