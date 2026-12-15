// Media URL mapping for the static bundle. Pure: maps a manifest media path (e.g. `data/audio/x.mp3`)
// to its public static URL (`/media/audio/x.mp3`, prefixed with the deploy base path). Kept strict so
// only paths the bundle builder copied can ever be requested — the same allow-list the old server routes enforced.

import { withBase } from "./base-path";
import { contextAudio, type Item } from "./items";

const AUDIO_RE = /^data\/audio\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.mp3$/u;
const IMAGE_RE = /^data\/pages\/[0-9a-f]{12}\/crops\/[^/\\]+\.(png|webp)$/u;

/** `data/audio/<file>.mp3` -> `/media/audio/<file>.mp3` (+ base path), else null. */
export function audioUrl(rel: string | null | undefined): string | null {
  if (!rel || !AUDIO_RE.test(rel)) return null;
  return withBase(`/media/${rel.slice("data/".length)}`);
}

/** Main + shared dialogue/passage audio URLs for an item, in play order (context first). */
export function audioUrls(item: Item): string[] {
  const urls: string[] = [];
  const context = audioUrl(contextAudio(item));
  if (context) urls.push(context);
  const main = audioUrl(item.audio_path);
  if (main) urls.push(main);
  return urls;
}

/** `data/pages/<sha>/crops/<file>.png` -> `/media/pages/<sha>/crops/<file>.png` (+ base path), else null. */
export function imageUrl(rel: string | null | undefined): string | null {
  if (!rel || !IMAGE_RE.test(rel)) return null;
  return withBase(`/media/${rel.slice("data/".length)}`);
}

export function imageUrls(item: Item): string[] {
  return (item.image_paths ?? []).map(imageUrl).filter((url): url is string => url !== null);
}
