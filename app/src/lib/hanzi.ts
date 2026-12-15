// Pinyin helpers for Traditional Chinese text.
// pinyin-pro has phrase-level polyphone context for Simplified Chinese, so we convert
// Traditional -> Simplified with OpenCC first, then attach the pinyin back to the original
// characters. When the conversion changes the character count (rare), we fall back to
// per-character pinyin.

import { pinyin } from "pinyin-pro";
import * as OpenCC from "opencc-js";

export interface RubyUnit {
  origin: string;
  py: string;
  zh: boolean;
}

const t2s = OpenCC.Converter({ from: "tw", to: "cn" });

function perChar(text: string): RubyUnit[] {
  return Array.from(text).map((ch) => {
    const units = pinyin(ch, { type: "all", toneType: "symbol", nonZh: "consecutive" });
    const first = units[0];
    return { origin: ch, py: first?.isZh ? first.pinyin : "", zh: !!first?.isZh };
  });
}

export function rubyUnits(text: string): RubyUnit[] {
  if (!text) return [];
  const orig = Array.from(text);
  let simplified = text;
  try {
    simplified = t2s(text);
  } catch {
    // keep the original text if conversion fails
  }
  if (Array.from(simplified).length !== orig.length) return perChar(text);

  const units = pinyin(simplified, { type: "all", toneType: "symbol", nonZh: "consecutive" });
  const out: RubyUnit[] = [];
  let i = 0;
  for (const unit of units) {
    const chars = Array.from(unit.origin ?? "");
    for (let k = 0; k < chars.length && i < orig.length; k++, i++) {
      out.push({ origin: orig[i], py: unit.isZh ? (unit.pinyin ?? "") : "", zh: !!unit.isZh });
    }
  }
  while (i < orig.length) {
    out.push({ origin: orig[i], py: "", zh: false });
    i += 1;
  }
  return out;
}

/** Plain pinyin string (with tone marks) for a Chinese word or phrase. */
export function pinyinText(text: string): string {
  try {
    return pinyin(t2s(text), { toneType: "symbol", nonZh: "consecutive", type: "string" });
  } catch {
    return "";
  }
}
