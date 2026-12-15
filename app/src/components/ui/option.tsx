"use client";

import { useEffect, useRef } from "react";
import { LETTERS } from "@/lib/display";
import { cn } from "@/lib/utils";
import { HanziRuby } from "@/components/hanzi";

export function Options({ options, selected, onSelect, answer, scanned = false, showPinyin = false, showTranslation = false, translations }: {
  options: string[];
  selected: number | null;
  onSelect: (value: number) => void;
  answer?: number;
  scanned?: boolean;
  showPinyin?: boolean;
  showTranslation?: boolean;
  translations?: string[];
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (answer !== undefined) return;
    function shortcut(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
      if (!matchMedia("(pointer: fine)").matches || document.querySelector("dialog[open]")) return;
      if (event.target instanceof Element && event.target.closest("input, select, textarea, [contenteditable]")) return;
      const key = event.key.toUpperCase();
      const index = /^[1-6]$/.test(key) ? Number(key) - 1 : key.length === 1 ? LETTERS.indexOf(key) : -1;
      if (index < 0 || index >= options.length) return;
      event.preventDefault();
      onSelect(index);
      buttons.current[index]?.focus();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [answer, onSelect, options.length]);

  return (
    <div className="grid gap-2" role="radiogroup" aria-label="Chọn đáp án">
      {options.map((option, index) => {
        const active = selected === index;
        const letter = LETTERS[index];
        const correct = answer === index;
        const wrong = answer !== undefined && active && !correct;
        return (
          <button
            key={index}
            ref={(element) => { buttons.current[index] = element; }}
            type="button"
            role="radio"
            aria-checked={active}
            aria-keyshortcuts={letter ? `${index + 1} ${letter}` : undefined}
            data-testid={`option-${index}`}
            tabIndex={(selected ?? 0) === index ? 0 : -1}
            disabled={answer !== undefined}
            onClick={() => onSelect(index)}
            onKeyDown={(event) => {
              const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
              if (!step) return;
              event.preventDefault();
              const next = (index + step + options.length) % options.length;
              onSelect(next);
              buttons.current[next]?.focus();
            }}
            className={cn(
              "flex min-h-12 min-w-0 items-center gap-3 rounded-xl border border-border px-3 py-2 text-left enabled:hover:bg-muted",
              active && "border-primary bg-primary-soft enabled:hover:bg-primary-soft",
              correct && "border-success",
              wrong && "border-destructive",
            )}
          >
            <span className={cn("grid size-8 shrink-0 place-items-center rounded-full bg-muted font-semibold", active && "bg-primary text-primary-foreground")}>{letter}</span>
            {!(scanned && option.trim().toUpperCase() === letter) && (
              <span className="min-w-0 wrap-anywhere">
                {showPinyin && !scanned
                  ? <HanziRuby text={option} className="whitespace-pre-wrap" />
                  : <span lang={scanned ? undefined : "zh-Hant"}>{option}</span>}
                {showTranslation && translations?.[index] && (
                  <span lang="vi" className="mt-1 block font-sans text-sm font-normal text-muted-foreground">{translations[index]}</span>
                )}
              </span>
            )}
            {correct && <span className="ml-auto text-sm font-semibold">Đáp án đúng</span>}
          </button>
        );
      })}
    </div>
  );
}
