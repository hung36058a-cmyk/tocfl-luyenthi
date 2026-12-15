"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BookmarkCheck, Headphones, Plus } from "lucide-react";
import { itemsById, localFormSession } from "@/lib/store";
import { audioUrls } from "@/lib/media";
import { type Item } from "@/lib/items";
import { type Notebook } from "@/lib/study-book";
import { wordsInText, type Vocab } from "@/lib/vocab";
import { ItemImages } from "./item-images";
import { buttonVariants } from "./ui/button";
import { Card } from "./ui/card";
import { Skeleton } from "./ui/page-state";

function WordList({ words, group, vocab, toggle }: {
  words: string[]; group: Notebook; vocab: Vocab; toggle: (word: string) => void;
}) {
  return (
    <ul className="divide-y divide-border">
      {words.map(word => {
        const entry = vocab.byWord.get(word);
        const saved = group.words.includes(word);
        return (
          <li key={word} className="flex items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <span lang="zh-Hant">{word}</span> <span className="text-sm font-semibold text-primary">{entry?.p}</span>
              <p className="text-sm text-muted-foreground">{entry?.d}</p>
            </div>
            <button type="button" className="flex min-h-11 items-center gap-1 rounded-xl border border-border px-3 text-sm font-semibold text-primary aria-pressed:bg-primary-soft"
              aria-pressed={saved} aria-label={saved ? `Bỏ lưu ${word} trong đề` : `Lưu ${word} từ đề`} onClick={() => toggle(word)}>
              {saved ? <BookmarkCheck size={16} aria-hidden /> : <Plus size={16} aria-hidden />}
              {saved ? "Đã lưu" : "Lưu"}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function QuestionNote({ item, number, group, vocab, toggle, unmark }: {
  item: Item; number: number; group: Notebook; vocab: Vocab;
  toggle: (word: string) => void; unmark: () => void;
}) {
  const [query, setQuery] = useState("");
  const audio = audioUrls(item);
  const options = item.image_paths?.length ? [] : item.options;
  const text = [item.transcript, item.stem, ...options].filter(Boolean).join("\n");
  const words = wordsInText(text, vocab, 2, 120);
  const q = query.trim().toLowerCase();
  const choices = q ? vocab.list.filter(entry => entry.w.includes(q) || entry.p.toLowerCase().includes(q)).slice(0, 30) : words;
  return (
    <Card className="space-y-4" data-testid="question-note">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Câu {number} · {item.section === "listening" ? "Nghe" : "Đọc"}</h3>
        <button className="min-h-11 text-sm text-muted-foreground hover:underline" onClick={unmark}>Bỏ đánh dấu</button>
      </div>
      {audio.map((src, i) => (
        <div key={src} className="space-y-2">
          <span className="flex items-center gap-2 text-sm font-semibold"><Headphones size={16} aria-hidden />
            {audio.length > 1 && i === 0 ? "Đoạn hội thoại" : "Nghe lại câu hỏi"}
          </span>
          <audio controls preload="none" className="w-full" src={src} aria-label={`Câu ${number}, bản ghi ${i + 1}`} />
        </div>
      ))}
      {item.section === "listening" && <div className="space-y-2 rounded-xl bg-muted p-4">
        <h4 className="font-semibold">Lời thoại</h4>
        {item.transcript?.trim() ? <p lang="zh-Hant" className="whitespace-pre-wrap">{item.transcript}</p>
          : <p className="text-sm">Câu này chưa có bản chép lời. Bạn vẫn có thể nghe lại.</p>}
      </div>}
      <ItemImages item={item} />
      {!item.image_paths?.length && item.stem && <p lang="zh-Hant" className="whitespace-pre-wrap">{item.stem}</p>}
      {options.length > 0 && <ol className="list-[upper-alpha] pl-6">{options.map((option, i) =>
        <li key={i} lang="zh-Hant">{option}</li>)}</ol>}
      <div className="space-y-2 border-t border-border pt-4">
        <h4 className="font-semibold">Chọn từ để lưu</h4>
        <input className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-base"
          type="search" aria-label={`Tra từ cho câu ${number}`} placeholder="Tra thêm chữ Hán hoặc pinyin…"
          value={query} onChange={event => setQuery(event.target.value)} />
        {choices.length ? <WordList words={choices.map(entry => entry.w)} group={group} vocab={vocab} toggle={toggle} />
          : <p className="text-sm text-muted-foreground">{q ? "Chưa tìm thấy từ phù hợp." : "Nhập từ trong ảnh hoặc đoạn nghe để tra và lưu."}</p>}
      </div>
    </Card>
  );
}

export function ExamNotebook({ groups, selected, select, vocab, toggle, unmark }: {
  groups: Notebook[]; selected: string; select: (id: string) => void; vocab: Vocab;
  toggle: (word: string, id: string) => void; unmark: (group: Notebook, itemId: string, number: number) => void;
}) {
  const group = groups.find(g => g.id === selected) ?? (selected ? undefined : groups[0]);
  const [items, setItems] = useState<Map<string, Item> | null>(null);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (!group) return;
    let live = true;
    itemsById(group.marks.map(mark => mark.itemId)).then(map => { if (live) setItems(map); });
    return () => { live = false; };
  }, [group]);
  const active = group && localFormSession(group.title === "CAT" ? null : group.title)?.id === group.id;
  const chosen = group?.marks[Math.min(index, group.marks.length - 1)];
  const current = chosen && items?.get(chosen.itemId);
  return (
    <section className="space-y-4">
      {groups.length > 0 && <label className="block space-y-2">
        <span className="font-semibold">Chọn lượt thi</span>
        <select className="min-h-12 w-full rounded-xl border border-border bg-card px-3" value={group?.id ?? ""}
          onChange={event => { select(event.target.value); setIndex(0); }}>
          {!group && <option disabled value="">Chọn đề khác</option>}
          {groups.map(g => <option key={g.id} value={g.id}>{g.title} · {new Date(g.updated).toLocaleString("vi-VN")} · {g.marks.length} câu</option>)}
        </select>
      </label>}
      {!group ? <Card>Chưa có câu đánh dấu. Nhấn biểu tượng dấu trang bên cạnh số câu trong phòng thi.</Card> : <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2>{group.title} · {group.marks.length} câu · {group.words.length} từ</h2>
          {active && <Link href={group.title === "CAT" ? "/exam?resume=1" : `/forms/run?id=${group.title}`} className={buttonVariants({variant:"outline"})}>Tiếp tục thi</Link>}
        </div>
        {group.words.length > 0 && <details className="rounded-xl border border-border bg-card p-4">
          <summary className="font-semibold">Từ đã lưu trong đề ({group.words.length})</summary>
          <WordList words={group.words} group={group} vocab={vocab} toggle={word => toggle(word, group.id)} />
        </details>}
        {chosen && <div className="flex flex-wrap gap-2" role="group" aria-label="Câu đã đánh dấu">
          {group.marks.map((mark, i) => <button key={mark.itemId} type="button" onClick={() => setIndex(i)}
            aria-pressed={chosen.itemId === mark.itemId}
            className="min-h-11 rounded-xl border border-border bg-card px-3 text-sm font-semibold aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:text-primary">
            Câu {mark.number}
          </button>)}
        </div>}
        {chosen && (current ? <QuestionNote key={current.id} item={current} number={chosen.number} group={group} vocab={vocab}
          toggle={word => toggle(word, group.id)} unmark={() => unmark(group, chosen.itemId, chosen.number)} /> :
          items ? <Card>Chưa tải được câu này. Kiểm tra kết nối và thử lại.</Card> : <Skeleton label="Đang tải câu đã lưu…" />)}
      </>}
    </section>
  );
}
