"use client";

import { useEffect, useMemo, useState } from "react";
import { Bookmark, BookmarkCheck, RotateCcw, Search, Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/page-state";
import { loadVocab, type Vocab, type VocabEntry } from "@/lib/vocab";

import { ExamNotebook } from "@/components/exam-notebook";
import { savedWords, toggleMark, toggleWord } from "@/lib/study-book";
import { useStudyBook } from "@/lib/use-study-book";
const KNOWN_KEY = "tocfl:vocab-known";
const PAGE = 80;

type Mode = "dictionary" | "practice" | "saved" | "notes";

function readList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string") : [];
  } catch {
    return [];
  }
}

function writeList(key: string, list: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // storage full / disabled: bookmarks stay in memory for this session
  }
}

export default function VocabPage() {
  const [vocab, setVocab] = useState<Vocab | null>(null);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<Mode>("dictionary");
  const { book, update, error: bookError } = useStudyBook();
  const [selected, setSelected] = useState("");
  const saved = useMemo(() => savedWords(book), [book]);
  const [known, setKnown] = useState<string[]>([]);
  const [limit, setLimit] = useState(PAGE);

  // Practice state
  const [deck, setDeck] = useState<VocabEntry[]>([]);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [right, setRight] = useState(0);
  const [wrong, setWrong] = useState(0);

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("q") ?? "";
    setQuery(fromUrl);
    const session = new URLSearchParams(window.location.search).get("session");
    if (session) { setSelected(session); setMode("notes"); }
    setKnown(readList(KNOWN_KEY));
    let live = true;
    loadVocab().then((loaded) => { if (live) setVocab(loaded); });
    return () => { live = false; };
  }, []);

  const savedSet = useMemo(() => new Set(saved), [saved]);

  const results = useMemo(() => {
    if (!vocab) return [];
    const q = query.trim().toLowerCase();
    if (!q) return vocab.list;
    return vocab.list.filter((entry) => entry.w.includes(q) || entry.p.toLowerCase().includes(q) || entry.d.toLowerCase().includes(q));
  }, [vocab, query]);

  function toggleSaved(word: string, id?: string) {
    update(old => toggleWord(old, word, id));
  }

  function startPractice(source: "saved" | "random") {
    if (!vocab) return;
    let words: VocabEntry[];
    if (source === "saved") {
      words = saved.map((word) => vocab.byWord.get(word)).filter((entry): entry is VocabEntry => !!entry);
      if (!words.length) return;
    } else {
      words = [...vocab.list].sort(() => Math.random() - 0.5).slice(0, 20);
    }
    setDeck(words.sort(() => Math.random() - 0.5).slice(0, 20));
    setIndex(0);
    setRevealed(false);
    setRight(0);
    setWrong(0);
    setMode("practice");
  }

  function answer(remembered: boolean) {
    const current = deck[index];
    if (!current) return;
    const nextKnown = remembered
      ? Array.from(new Set([...known, current.w]))
      : known.filter((word) => word !== current.w);
    setKnown(nextKnown);
    writeList(KNOWN_KEY, nextKnown);
    if (remembered) setRight((value) => value + 1);
    else setWrong((value) => value + 1);
    setRevealed(false);
    setIndex((value) => value + 1);
  }

  if (!vocab) return <Skeleton className="min-h-64" label="Đang tải từ điển…" />;

  const current = deck[index];

  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <h1>Từ vựng</h1>
        <p className="text-muted-foreground">Từ điển Trung–Việt {vocab.list.length.toLocaleString("vi-VN")} từ lấy từ nội dung đề và từ điển Hán–Việt CVDICT.</p>
      </header>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-2xl border border-border bg-card p-1" role="tablist" aria-label="Chế độ từ vựng">
        {([
          ["dictionary", "Từ điển"],
          ["practice", "Luyện tập"],
          ["notes", "Câu đã đánh dấu"],
          ["saved", `Sổ từ (${saved.length})`],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={mode === value}
            onClick={() => setMode(value)}
            className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${mode === value ? "bg-primary-soft text-primary" : "text-muted-foreground hover:bg-muted"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {bookError && <p role="alert" className="text-destructive">{bookError}</p>}
      {mode === "notes" && <ExamNotebook groups={book.exams} selected={selected} select={setSelected}
        vocab={vocab} toggle={toggleSaved}
        unmark={(group, itemId, number) => update(old => toggleMark(old, group.id, group.title, { itemId, number }))} />}

      {mode === "dictionary" && (
        <>
          <label className="relative block">
            <span className="sr-only">Tìm từ</span>
            <Search size={20} strokeWidth={1.75} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(event) => { setQuery(event.target.value); setLimit(PAGE); }}
              placeholder="Nhập chữ Hán, pinyin hoặc nghĩa tiếng Việt…"
              className="min-h-12 w-full rounded-xl border border-border bg-card pr-3 pl-10 text-base"
            />
          </label>
          <p role="status" className="text-sm text-muted-foreground">{results.length} từ</p>
          {results.length ? (
            <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
              {results.slice(0, limit).map((entry) => {
                const isSaved = savedSet.has(entry.w);
                return (
                  <li key={entry.w} className="flex items-start gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-baseline gap-x-3">
                        <span lang="zh-Hant" className="font-medium">{entry.w}</span>
                        <span className="text-sm font-semibold text-primary">{entry.p}</span>
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">{entry.d}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={isSaved ? `Bỏ lưu ${entry.w}` : `Lưu ${entry.w}`}
                      aria-pressed={isSaved}
                      onClick={() => toggleSaved(entry.w)}
                      className={`grid size-11 shrink-0 place-items-center rounded-xl border ${isSaved ? "border-primary bg-primary-soft text-primary" : "border-border text-muted-foreground hover:bg-muted"}`}
                    >
                      {isSaved ? <BookmarkCheck size={20} strokeWidth={1.75} aria-hidden /> : <Bookmark size={20} strokeWidth={1.75} aria-hidden />}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : <Card><p className="text-muted-foreground">Không tìm thấy từ nào khớp. Thử chữ Hán, pinyin không dấu hoặc nghĩa tiếng Việt.</p></Card>}
          {results.length > limit && (
            <Button variant="outline" onClick={() => setLimit((value) => value + PAGE)}>Xem thêm {Math.min(PAGE, results.length - limit)} từ</Button>
          )}
        </>
      )}

      {mode === "saved" && (
        <>
          <div className="flex flex-wrap gap-2">
            <Button disabled={!saved.length} onClick={() => startPractice("saved")}><Shuffle size={20} strokeWidth={1.75} aria-hidden /> Luyện từ đã lưu</Button>
            <Button variant="outline" onClick={() => startPractice("random")}>Trộn 20 từ ngẫu nhiên</Button>
          </div>
          {saved.length ? (
            <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
              {saved.map((word) => {
                const entry = vocab.byWord.get(word);
                if (!entry) return null;
                const sources = new Set(book.exams.filter(group => group.words.includes(word)).map(group => group.title));
                return (
                  <li key={word} className="flex items-start gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-baseline gap-x-3">
                        <span lang="zh-Hant" className="font-medium">{entry.w}</span>
                        <span className="text-sm font-semibold text-primary">{entry.p}</span>
                        {sources.size > 0 && <span className="text-xs font-semibold text-muted-foreground">{Array.from(sources).join(" · ")}</span>}
                        {known.includes(entry.w) && <span className="text-xs font-semibold text-success">Đã nhớ</span>}
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">{entry.d}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Bỏ lưu ${entry.w}`}
                      onClick={() => toggleSaved(word)}
                      className="grid size-11 shrink-0 place-items-center rounded-xl border border-border text-muted-foreground hover:bg-muted"
                    >
                      <BookmarkCheck size={20} strokeWidth={1.75} aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : <Card><p className="text-muted-foreground">Chưa lưu từ nào. Mở Câu đã đánh dấu hoặc Từ điển để chọn từ cần học.</p></Card>}
        </>
      )}

      {mode === "practice" && (
        <>
          {!deck.length ? (
            <Card className="space-y-4">
              <h2>Luyện từ vựng</h2>
              <p className="text-muted-foreground">Mỗi lượt 20 từ: xem chữ Hán, đoán nghĩa, rồi tự chấm Đã nhớ / Chưa nhớ. Từ đã nhớ được lưu trên máy để lần sau học tiếp.</p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => startPractice("random")}><Shuffle size={20} strokeWidth={1.75} aria-hidden /> Bắt đầu 20 từ</Button>
                {saved.length > 0 && <Button variant="outline" onClick={() => startPractice("saved")}>Luyện từ đã lưu ({saved.length})</Button>}
              </div>
            </Card>
          ) : !current ? (
            <Card className="space-y-4">
              <h2>Xong lượt luyện</h2>
              <p>Đã nhớ <strong>{right}</strong>/${deck.length} từ · chưa nhớ <strong>{wrong}</strong>.</p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => startPractice("random")}><RotateCcw size={20} strokeWidth={1.75} aria-hidden /> Lượt mới</Button>
                <Button variant="outline" onClick={() => setMode("saved")}>Xem từ đã lưu</Button>
              </div>
            </Card>
          ) : (
            <Card className="space-y-5 text-center">
              <p className="text-sm text-muted-foreground">Thẻ {index + 1}/{deck.length}</p>
              <p lang="zh-Hant" className="font-medium">{current.w}</p>
              {revealed ? (
                <>
                  <p className="text-primary">{current.p}</p>
                  <p className="text-muted-foreground">{current.d}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="outline" onClick={() => answer(false)}>Chưa nhớ</Button>
                    <Button onClick={() => answer(true)}>Đã nhớ</Button>
                  </div>
                </>
              ) : <Button onClick={() => setRevealed(true)}>Xem nghĩa</Button>}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
