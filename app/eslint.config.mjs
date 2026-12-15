import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

const config = [
  { ignores: [".next/**", "out/**", "node_modules/**", "playwright-report/**", "test-results/**", "next-env.d.ts", "public/**", "android/**", "ios/**"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
];

export default config;
