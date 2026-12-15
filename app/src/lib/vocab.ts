"use client";

import { useEffect, useState } from "react";
import { withBase } from "./base-path";

export interface VocabEntry {
  w: string; // Traditional Chinese word
  p: string; // pinyin with tone marks
  d: string; // Vietnamese meaning (CVDICT)
}

type Raw = { words?: [string, string, string][] };

export interface Vocab {
  list: VocabEntry[];
  set: Set<string>;
  byWord: Map<string, VocabEntry>;
}

let cache: Promise<Vocab> | null = null;

const EMPTY: Vocab = { list: [], set: new Set(), byWord: new Map() };

export function loadVocab(): Promise<Vocab> {
  cache ??= fetch(withBase("/data/vocab.json"), { cache: "force-cache" })
    .then((res) => (res.ok ? (res.json() as Promise<Raw>) : null))
    .then((raw) => {
      const list: VocabEntry[] = (raw?.words ?? [])
        .filter((entry) => Array.isArray(entry) && typeof entry[0] === "string")
        .map(([w, p, d]) => ({ w, p: p ?? "", d: d ?? "" }));
      return { list, set: new Set(list.map((entry) => entry.w)), byWord: new Map(list.map((entry) => [entry.w, entry])) };
    })
    .catch(() => EMPTY);
  return cache;
}

export function useVocab(enabled = true): Vocab | null {
  const [vocab, setVocab] = useState<Vocab | null>(null);
  useEffect(() => {
    let live = true;
    if (!enabled) return;
    loadVocab().then((loaded) => { if (live) setVocab(loaded); });
    return () => { live = false; };
  }, [enabled]);
  return vocab;
}

/** Longest-match tokenizer against the dictionary (max 6 characters per word). */
export function segmentWords(text: string, vocab: Vocab, maxLen = 6): string[] {
  const chars = Array.from(text);
  const out: string[] = [];
  let index = 0;
  while (index < chars.length) {
    let matched = 0;
    for (let len = Math.min(maxLen, chars.length - index); len >= 1; len -= 1) {
      const candidate = chars.slice(index, index + len).join("");
      if (vocab.set.has(candidate)) {
        matched = len;
        out.push(candidate);
        break;
      }
    }
    index += matched || 1;
  }
  return out;
}

/** Unique, multi-character words in a text, in first-seen order. */
export function wordsInText(text: string, vocab: Vocab, minLen = 2, limit = 60): VocabEntry[] {
  const seen = new Set<string>();
  const result: VocabEntry[] = [];
  for (const word of segmentWords(text, vocab)) {
    if (Array.from(word).length < minLen || seen.has(word)) continue;
    const entry = vocab.byWord.get(word);
    if (!entry) continue;
    seen.add(word);
    result.push(entry);
    if (result.length >= limit) break;
  }
  return result;
}
