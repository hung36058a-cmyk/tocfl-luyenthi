"use client";
// Offline preload: gather every media URL in the item bank and ask the service worker to
// bulk-cache it, so a full exam (listening audio + question images) works with no network.

import { audioUrls, imageUrls } from "./media";
import { loadBundle } from "./store";

export async function collectMediaUrls(): Promise<string[]> {
  const { items } = await loadBundle();
  const urls = new Set<string>();
  for (const item of items) {
    for (const url of audioUrls(item)) urls.add(url);
    for (const url of imageUrls(item)) urls.add(url);
  }
  return [...urls];
}

export interface OfflineProgress {
  done: number;
  total: number;
}

/** Caches all bank media in the service worker. Resolves with the number of URLs when done. */
export function precacheAll(onProgress?: (progress: OfflineProgress) => void): Promise<number> {
  return new Promise(async (resolve, reject) => {
    try {
      const urls = await collectMediaUrls();
      const registration = await navigator.serviceWorker.ready;
      const cleanup = () => navigator.serviceWorker.removeEventListener("message", handler);
      const handler = (event: MessageEvent) => {
        const data = event.data as { type?: string; done?: number; total?: number };
        if (data?.type !== "PRECACHE_PROGRESS") return;
        onProgress?.({ done: data.done ?? 0, total: data.total ?? urls.length });
        if ((data.done ?? 0) >= (data.total ?? urls.length)) {
          cleanup();
          resolve(urls.length);
        }
      };
      navigator.serviceWorker.addEventListener("message", handler);
      registration.active?.postMessage({ type: "PRECACHE_ALL", urls });
    } catch (error) {
      reject(error);
    }
  });
}
