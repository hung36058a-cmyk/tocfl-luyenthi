// Static content-bundle builder (node scripts/build-bank.ts).
// Reads the LOCAL data tree (data/manifest.json + data/forms.json + data/audio + data/pages crops)
// and emits the static bundle the PWA serves:
//   app/public/data/bank.json    full manifest items (gitignored — exam content, ADR 0002)
//   app/public/data/forms.json   fixed forms (item ids only)
//   app/public/media/audio/*     only the .mp3 files referenced by items
//   app/public/media/pages/...   only the crop PNGs referenced by items
// Media is copied to public/ so it is served statically and cached offline by the service worker.

import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { contextAudio, type Item } from "../src/lib/items.ts";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..", "..");

// Same allow-list as src/lib/media.ts — only these paths can ever be requested.
const AUDIO_RE = /^data\/audio\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.mp3$/u;
const IMAGE_RE = /^data\/pages\/[0-9a-f]{12}\/crops\/[^/\\]+\.(png|webp)$/u;

async function readJson(file: string): Promise<unknown | null> {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return null;
  }
}

async function copyIfMissing(src: string, dest: string): Promise<boolean> {
  try {
    await mkdir(path.dirname(dest), { recursive: true });
    await copyFile(src, dest);
    return true;
  } catch {
    return false;
  }
}

interface FormDoc {
  id: string;
  band: "A" | "B" | "C";
  sections: Record<string, string[]>;
}

async function main() {
  const args = process.argv.slice(2);
  const manifestArg = args.includes("--manifest") ? args[args.indexOf("--manifest") + 1] : undefined;
  const outArg = args.includes("--out") ? args[args.indexOf("--out") + 1] : undefined;

  const manifestPath = path.resolve(REPO_ROOT, manifestArg ?? "data/manifest.json");
  const formsPath = path.resolve(REPO_ROOT, "data/forms.json");
  const outRoot = path.resolve(REPO_ROOT, outArg ?? "app/public");

  const manifest = (await readJson(manifestPath)) as { items?: Item[] } | null;
  const items = Array.isArray(manifest?.items) ? manifest.items : [];
  const formsDoc = (await readJson(formsPath)) as { forms?: FormDoc[] } | null;
  const forms = Array.isArray(formsDoc?.forms) ? formsDoc.forms : [];

  if (!items.length) {
    console.log(`[bundle] no items in ${path.relative(REPO_ROOT, manifestPath)} — writing an empty bank (content-free demo).`);
  }

  const dataDir = path.join(outRoot, "data");
  await mkdir(dataDir, { recursive: true });
  await writeFile(path.join(dataDir, "bank.json"), JSON.stringify({ items }, null, 1));
  await writeFile(path.join(dataDir, "forms.json"), JSON.stringify({ forms }, null, 1));

  // Optional study aids generated from the bank (Vietnamese translations + dictionary subset).
  for (const name of ["translations.json", "vocab.json"]) {
    const src = path.join(REPO_ROOT, "data", name);
    if (await copyIfMissing(src, path.join(dataDir, name))) {
      console.log(`[bundle] copied data/${name}`);
    }
  }

  // Copy only the media referenced by items (keeps the bundle small and honest).
  const media = new Map<string, string>(); // rel path -> public path
  for (const item of items) {
    for (const rel of [item.audio_path, contextAudio(item)]) {
      if (rel && AUDIO_RE.test(rel)) media.set(rel, path.join(outRoot, "media", rel.slice("data/".length)));
    }
    for (const rel of item.image_paths ?? []) {
      if (rel && IMAGE_RE.test(rel)) media.set(rel, path.join(outRoot, "media", rel.slice("data/".length)));
    }
  }

  let copied = 0;
  let missing = 0;
  for (const [rel, dest] of media) {
    const src = path.join(REPO_ROOT, rel);
    if (await copyIfMissing(src, dest)) copied += 1;
    else {
      missing += 1;
      console.log(`[bundle] MISSING media: ${rel}`);
    }
  }

  console.log(`[bundle] items=${items.length} forms=${forms.length} media copied=${copied} missing=${missing}`);
  console.log(`[bundle] wrote ${path.relative(REPO_ROOT, path.join(dataDir, "bank.json"))} and ${path.relative(REPO_ROOT, path.join(dataDir, "forms.json"))}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
