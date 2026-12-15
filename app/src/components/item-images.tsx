"use client";

/* eslint-disable @next/next/no-img-element -- Question crops are served at their original resolution. */
import { X, ZoomIn } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { Item } from "@/lib/items";
import { imageUrls } from "@/lib/media";
import { Button } from "./ui/button";

export function ItemImages({ item }: { item: Item }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [image, setImage] = useState<number | null>(null);
  const qno = item.id.match(/-q(\d+)$/)?.[1];
  const urls = imageUrls(item);
  const url = (i: number) => urls[i] ?? "";
  const alt = (i: number) => `Ảnh đề gốc ${i + 1}${qno ? `, câu ${qno}` : ""}`;

  if (!urls.length) return null;
  return (
    <div className="grid gap-3">
      {urls.map((path, i) => (
        <button
          key={path}
          type="button"
          aria-label={`Phóng to ${alt(i).toLowerCase()}`}
          aria-haspopup="dialog"
          className="group relative grid min-h-11 min-w-0 gap-2 rounded-xl border border-border bg-paper p-2 text-left"
          onClick={(event) => {
            trigger.current = event.currentTarget;
            setImage(i);
            dialog.current?.showModal();
          }}
        >
          <img src={url(i)} alt={alt(i)} loading="lazy" className="mx-auto h-auto max-w-full" />
          <span className="absolute bottom-2 right-2 flex w-fit items-center gap-2 rounded-lg bg-card px-2 py-1 text-sm font-semibold group-hover:text-primary">
            <ZoomIn size={20} strokeWidth={1.75} aria-hidden /><span className="sr-only">Phóng to</span>
          </span>
        </button>
      ))}
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-5xl overflow-auto rounded-2xl border border-border bg-card text-foreground backdrop:bg-foreground/50 dark:backdrop:bg-background/80"
        onClose={() => {
          setImage(null);
          trigger.current?.focus();
        }}
      >
        <div className="sticky top-0 left-0 flex items-center justify-between gap-3 bg-card p-3">
          <h2 id={titleId}>Ảnh đề gốc</h2>
          <Button autoFocus variant="ghost" aria-label="Đóng ảnh" className="px-0" onClick={() => dialog.current?.close()}>
            <X size={20} strokeWidth={1.75} aria-hidden />
          </Button>
        </div>
        {image !== null && <div className="w-max min-w-full bg-paper p-3"><img src={url(image)} alt={alt(image)} className="mx-auto max-w-none" /></div>}
      </dialog>
    </div>
  );
}
