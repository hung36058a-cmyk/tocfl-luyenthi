"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BookA, Languages, NotebookText } from "lucide-react";
import type { AudioPosition } from "@/lib/store";
import type { Item } from "@/lib/items";
import { reflow } from "@/lib/display";
import { audioUrls } from "@/lib/media";
import { useItemTranslation } from "@/lib/translation";
import { useVocab, wordsInText } from "@/lib/vocab";
import { cn } from "@/lib/utils";
import { AudioPlayer } from "./audio-player";
import { HanziRuby } from "./hanzi";
import { ItemImages } from "./item-images";
import { Badge, UnverifiedBadge } from "./ui/badge";
import { Options } from "./ui/option";
import { Details } from "./ui/details";

/** A full manifest item (the static bank is the only source of item text). */
export type ItemDto = Item;

function Toggle({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-semibold",
        pressed ? "border-primary bg-primary-soft text-primary" : "border-border bg-card text-muted-foreground hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

export function Question({ item, selected, onSelect, answer, exam = false, position, onAudioEnd }: {
  item: ItemDto;
  selected: number | null;
  onSelect: (index: number) => void;
  answer?: number;
  exam?: boolean;
  position?: AudioPosition;
  onAudioEnd?: () => void;
}) {
  const qno = item.id.match(/^paper-.*-q(\d+)$/)?.[1];
  const reveal = answer !== undefined;
  const [showPinyin, setShowPinyin] = useState(false);
  const [showTranslation, setShowTranslation] = useState(false);
  const [showVocab, setShowVocab] = useState(false);
  const translation = useItemTranslation(item.id, showTranslation);
  const vocab = useVocab(showVocab);
  const vocabWords = useMemo(() => {
    if (!vocab) return [];
    const text = [item.stem ?? "", item.transcript ?? "", ...(item.image_paths?.length ? [] : item.options)].join("\n");
    return wordsInText(text, vocab);
  }, [vocab, item]);

  return (
    <>
      {!exam && <>
      <div className="flex flex-wrap gap-2">
        <Badge className="bg-primary-soft text-primary">Band {item.band}</Badge>
        {qno && <Badge>Câu {qno} trong đề gốc</Badge>}
        {!item.verified && <UnverifiedBadge />}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Công cụ học tập">
        <Toggle pressed={showPinyin} onClick={() => setShowPinyin((value) => !value)}>
          <Languages size={18} strokeWidth={1.75} aria-hidden /> Phiên âm
        </Toggle>
        <Toggle pressed={showTranslation} onClick={() => setShowTranslation((value) => !value)}>
          <NotebookText size={18} strokeWidth={1.75} aria-hidden /> Dịch
        </Toggle>
        <Toggle pressed={showVocab} onClick={() => setShowVocab((value) => !value)}>
          <BookA size={18} strokeWidth={1.75} aria-hidden /> Từ vựng
        </Toggle>
      </div>
      </>}
      {item.section === "listening" && <AudioPlayer srcs={audioUrls(item)} exam={exam} position={position} onComplete={onAudioEnd} />}
      <ItemImages item={item} />
      {!item.image_paths?.length && item.stem && (
        showPinyin
          ? <p lang="zh-Hant" className="whitespace-pre-wrap"><HanziRuby text={reflow(item.stem)} /></p>
          : <p lang="zh-Hant" className="whitespace-pre-wrap">{reflow(item.stem)}</p>
      )}
      {showTranslation && (
        <p lang="vi" className="rounded-xl bg-muted px-3 py-2 text-sm">
          {translation?.s ? translation.s : "Chưa có bản dịch cho câu này (câu dùng ảnh đề gốc)."}
        </p>
      )}
      <Options
        options={item.options}
        selected={selected}
        onSelect={onSelect}
        answer={answer}
        scanned={!!item.image_paths?.length}
        showPinyin={showPinyin}
        showTranslation={showTranslation}
        translations={translation?.o}
      />
      {showVocab && (
        <Details label={vocab ? `Từ vựng trong câu này (${vocabWords.length})` : "Đang tải từ điển…"}>
          {vocabWords.length ? (
            <ul className="space-y-2">
              {vocabWords.map((entry) => (
                <li key={entry.w} className="flex flex-wrap items-baseline gap-x-2">
                  <Link href={`/vocab?q=${encodeURIComponent(entry.w)}`} className="font-semibold text-primary underline-offset-2 hover:underline">
                    <span lang="zh-Hant">{entry.w}</span>
                  </Link>
                  <span className="text-primary">{entry.p}</span>
                  <span className="text-muted-foreground">{entry.d}</span>
                </li>
              ))}
            </ul>
          ) : <p>{vocab ? "Không tìm thấy từ nào trong từ điển cho câu này." : "Đang tải từ điển…"}</p>}
          <Link href="/vocab" className="inline-block font-semibold text-primary underline-offset-2 hover:underline">Mở trang từ vựng</Link>
        </Details>
      )}
      {reveal && item.transcript && (
        <Details label="Lời thoại">
          {showPinyin
            ? <p lang="zh-Hant" className="whitespace-pre-wrap"><HanziRuby text={item.transcript} /></p>
            : <p lang="zh-Hant" className="whitespace-pre-wrap">{item.transcript}</p>}
          {showTranslation && <p lang="vi" className="whitespace-pre-wrap text-foreground">{translation?.t || "Chưa có bản dịch cho lời thoại này."}</p>}
        </Details>
      )}
    </>
  );
}
