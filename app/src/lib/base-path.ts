// Deployment base path for static hosting under a subpath (e.g. GitHub Pages project sites).
// Set NEXT_PUBLIC_BASE_PATH=/repo-name when building. Empty string = hosted at the domain root.
// Next.js inlines NEXT_PUBLIC_* at build time for both server and client bundles.

export const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").replace(/\/+$/, "");

/** Prefix an absolute app path with the base path: withBase("/data/bank.json") -> "/repo/data/bank.json". */
export function withBase(path: string): string {
  return `${BASE_PATH}${path.startsWith("/") ? "" : "/"}${path}`;
}
