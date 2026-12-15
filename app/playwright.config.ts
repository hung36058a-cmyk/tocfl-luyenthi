import { defineConfig } from "@playwright/test";

const PORT = 3100;

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  workers: 1,
  use: { baseURL: `http://localhost:${PORT}`, screenshot: "only-on-failure" },
  webServer: {
    // Static PWA build seeded with the TEST-ONLY fixture (never the real manifest).
    command: `node scripts/build-bank.ts --manifest app/e2e/fixture-manifest.json && npx next build && node scripts/serve-static.mjs`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 240_000,
  },
});
