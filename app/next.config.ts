import type { NextConfig } from "next";

// Static PWA: no server, no SQLite. Deploys to any static host (GitHub Pages, Cloudflare Pages, …)
// and works offline on the phone once the content bundle (/data/*, /media/*) is cached.
//
// GitHub Pages project sites are served under /<repo>/. Set NEXT_PUBLIC_BASE_PATH=/<repo>
// at build time so asset URLs, the service worker and the web manifest resolve correctly.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  // cat-engine ships TypeScript source (main: src/index.ts).
  transpilePackages: ["@tocfl-cat/cat-engine"],
  output: "export",
  trailingSlash: true,
  basePath,
  assetPrefix: basePath,
  images: { unoptimized: true },
};

export default nextConfig;

