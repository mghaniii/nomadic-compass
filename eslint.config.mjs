import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Vendored minified opus-recorder encoder worker (served statically).
    "public/opus/**",
    ".pytest_cache/**",
    "backend/**",
    // Agent skills & scratch verification scripts (tooling, not app code).
    ".agents/**",
    "scratch/**",
  ]),
  {
    rules: {
      // Legacy debt: ratusan `any`/require tersebar di kode lama. Jadikan
      // warning agar CI tidak terblokir; bisa dinaikkan bertahap saat migrasi.
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-require-imports": "warn",
      // Aturan baru eslint-config-next yang memblokir pola effect lama.
      // Dipertahankan sebagai warning sampai refactor terpisah dilakukan.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
    },
  },
]);

export default eslintConfig;
