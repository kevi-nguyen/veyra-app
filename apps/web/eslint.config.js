import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  {
    // Public media uses short-lived signed URLs; Next's optimizer cannot
    // safely cache or re-fetch them, so these renderers intentionally use img.
    rules: { '@next/next/no-img-element': 'off' },
  },
  globalIgnores(['.next/**', 'next-env.d.ts']),
]);
