// Minimal static server for the exported PWA (out/). Serves Next static export layout
// (`/exam` -> out/exam/index.html) with SPA fallback to out/index.html. No dependencies.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "out");
const PORT = Number(process.env.PORT ?? 3100);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".mp3": "audio/mpeg",
  ".woff2": "font/woff2",
};

async function tryFile(file) {
  try {
    const info = await stat(file);
    if (info.isFile()) return file;
  } catch {}
  return null;
}

async function resolvePath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  const safe = decoded.replace(/^\/+/, "").replace(/\.\./g, "");
  const ext = path.extname(safe);
  if (ext) return tryFile(path.join(ROOT, safe));
  const asDir = await tryFile(path.join(ROOT, safe, "index.html"));
  if (asDir) return asDir;
  const asHtml = await tryFile(path.join(ROOT, `${safe}.html`));
  if (asHtml) return asHtml;
  return null;
}

createServer(async (req, res) => {
  try {
    const file = (await resolvePath(req.url ?? "/")) ?? path.join(ROOT, "index.html");
    const body = await readFile(file);
    const type = MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream";
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" });
    res.end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
}).listen(PORT, () => console.log(`[serve] http://localhost:${PORT}  (root: ${ROOT})`));
