"use client";

import { useMemo } from "react";
import { rubyUnits } from "@/lib/hanzi";

/** Traditional Chinese text with optional pinyin above every character. */
export function HanziRuby({ text, className }: { text: string; className?: string }) {
  const units = useMemo(() => rubyUnits(text), [text]);
  return (
    <span lang="zh-Hant" className={className}>
      {units.map((unit, index) =>
        unit.zh && unit.py ? (
          <ruby key={index}>
            {unit.origin}
            <rt>{unit.py}</rt>
          </ruby>
        ) : (
          <span key={index}>{unit.origin}</span>
        ),
      )}
    </span>
  );
}
