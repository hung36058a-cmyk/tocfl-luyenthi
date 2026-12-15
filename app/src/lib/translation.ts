"use client";

import { useEffect, useState } from "react";
import { withBase } from "./base-path";

/** Vietnamese translation of an item's stem (s), options (o) and listening transcript (t). */
export interface ItemTranslation {
  s?: string | null;
  o?: string[];
  t?: string | null;
}

type Doc = { items?: Record<string, ItemTranslation> };

let cache: Promise<Record<string, ItemTranslation>> | null = null;

export function loadTranslations(): Promise<Record<string, ItemTranslation>> {
  cache ??= fetch(withBase("/data/translations.json"), { cache: "force-cache" })
    .then((res) => (res.ok ? (res.json() as Promise<Doc>) : null))
    .then((doc) => doc?.items ?? {})
    .catch(() => ({}));
  return cache;
}

/** Loads the translation for one item only when enabled. */
export function useItemTranslation(itemId: string | null | undefined, enabled: boolean): ItemTranslation | null {
  const [translation, setTranslation] = useState<ItemTranslation | null>(null);
  useEffect(() => {
    let live = true;
    if (!itemId || !enabled) {
      setTranslation(null);
      return;
    }
    loadTranslations().then((all) => {
      if (live) setTranslation(all[itemId] ?? null);
    });
    return () => { live = false; };
  }, [itemId, enabled]);
  return translation;
}
