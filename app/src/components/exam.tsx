"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bookmark, BookmarkCheck, Pause } from "lucide-react";
import { answer, startSession, type BankItem } from "@tocfl-cat/cat-engine";
import { examPosition } from "@/lib/exam-progress";
import { toggleMark } from "@/lib/study-book";
import { useStudyBook } from "@/lib/use-study-book";
import { ExamMenu } from "./exam-menu";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LoadError, Skeleton } from "@/components/ui/page-state";
import { CAT_COUNT, nextCatItem } from "@/lib/cat-order";
import { nextFixedItem } from "@/lib/form-order";
import { bankItems, clearLocal, finishSession, getItem, persistSession, resume, saveLocal, type AudioPosition, type SessionRecord } from "@/lib/store";
import { Question, type ItemDto } from "./question";
import { ExamResult } from "./exam-result";

function Countdown({ deadline, expire }: { deadline: number; expire: () => void }) {
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
  const latest = useRef(expire);
  useEffect(() => { latest.current = expire; }, [expire]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setLeft(seconds);
      if (!seconds) { window.clearInterval(timer); latest.current(); }
    }, 200);
    return () => window.clearInterval(timer);
  }, [deadline]);
  return <span role="timer" className="tabular-nums text-muted-foreground">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span>;
}

export function Exam({ form }: { form?: { id: string; bank: BankItem[] } }) {
  const [rec, setRec] = useState<SessionRecord | null | undefined>(undefined);
  const [entered, setEntered] = useState(!!form);
  const [audioDeadline, setAudioDeadline] = useState<number>();
  const [paused, setPaused] = useState(false);
  const [audioStart, setAudioStart] = useState<AudioPosition>();
  const room = useRef<HTMLDivElement>(null);
  const elapsed = useRef(0);
  const [expired, setExpired] = useState(false);
  const [item, setItem] = useState<ItemDto | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [status, setStatus] = useState("");
  const [failedItem, setFailedItem] = useState<string | null>(null);
  const [itemAttempt, setItemAttempt] = useState(0);
  const [resumeError, setResumeError] = useState(false);
  const [resumeAttempt, setResumeAttempt] = useState(0);
  const [starting, setStarting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [finished, setFinished] = useState(false);
  const shownAt = useRef(0);
  const sync = useRef<Promise<void>>(Promise.resolve());
  const focusNext = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const formId = form?.id;
  const { book, update, error: markError } = useStudyBook();
  const notes = book.exams.find(group => group.id === rec?.id);
  useEffect(() => {
    let live = true;
    if (!formId && new URLSearchParams(location.search).get("resume") === "1") setEntered(true);
    resume(formId ?? null)
      .then((record) => { if (live) setRec(record); })
      .catch(() => { if (live) setResumeError(true); });
    return () => { live = false; };
  }, [formId, resumeAttempt]);

  const next = useMemo(() => rec && entered && !expired
    ? (formId ? nextFixedItem(rec.state) : nextCatItem(rec.state)) : null, [rec, entered, expired, formId]);
  const currentId = next?.id;
  const currentItem = item?.id === currentId ? item : null;

  const marked = notes?.marks.some(mark => mark.itemId === currentId) ?? false;

  useEffect(() => {
    if (!currentId || finished) return;
    let live = true;
    getItem(currentId)
      .then((loaded) => {
        if (!live || !loaded) return;
        shownAt.current = performance.now() - elapsed.current;
        setItem(loaded);
      })
      .catch(() => { if (live) setFailedItem(currentId); });
    return () => { live = false; };
  }, [currentId, itemAttempt, finished]);

  useEffect(() => {
    if (!focusNext.current || (!currentItem && currentId && !finished)) return;
    focusNext.current = false;
    heading.current?.focus();
  }, [currentId, currentItem, finished]);

  function syncRecord(record: SessionRecord) {
    const pending = sync.current.catch(() => {}).then(() => persistSession(record));
    sync.current = pending;
    void pending.then(
      () => { if (sync.current === pending) setStatus(""); },
      () => { if (sync.current === pending) setStatus("Bài làm đã lưu trên thiết bị."); },
    );
  }

  // Keep the clock frozen while the chooser is open or the learner is away.
  useEffect(() => {
    const checkpoint = rec?.pause;
    if (!rec || !checkpoint || !entered || paused || !next) return;
    const record = { ...rec, pause: undefined };
    if (checkpoint.remaining !== undefined) {
      const deadline = Date.now() + checkpoint.remaining;
      if (next.section === "listening") setAudioDeadline(deadline);
      else record.state = { ...rec.state, config: { ...rec.state.config, readingDeadline: deadline } };
    }
    elapsed.current = checkpoint.elapsed;
    shownAt.current = performance.now() - checkpoint.elapsed;
    setSelected(checkpoint.selected);
    setAudioStart(checkpoint.audio);
    setRec(record);
    try { saveLocal(record); } catch { setStatus("Chưa lưu được bài trên thiết bị."); }
    syncRecord(record);
  }, [rec, entered, paused, next]);

  useEffect(() => {
    if (formId || !rec || rec.pause || next?.section !== "reading" || rec.state.config.readingDeadline || finished) return;
    const record = { ...rec, state: { ...rec.state, config: { ...rec.state.config, readingDeadline: Date.now() + 3600000 } } };
    saveLocal(record);
    setRec(record);
    syncRecord(record);
  }, [formId, rec, next, finished]);

  async function start() {
    if (rec) { setEntered(true); return; }
    setStarting(true);
    setStatus("");
    try {
      let bank = form?.bank;
      if (!bank) bank = await bankItems();
      if (!bank.length) {
        setStatus("Chưa tải được đề. Hãy kiểm tra kết nối và thử lại.");
        return;
      }
      const seed = crypto.getRandomValues(new Uint32Array(1))[0];
      const config = form
        ? { maxItems: bank.length, seed, form_id: form.id, form_items: bank.map((entry) => entry.id) }
        : { seed, maxItems: 2 * CAT_COUNT };
      const initial = startSession(bank, config);
      const state = { ...initial, config: { ...initial.config, ...config } };
      const record: SessionRecord = { id: crypto.randomUUID(), state, chosen: {} };
      saveLocal(record);
      focusNext.current = true;
      setEntered(true);
      setRec(record);
      syncRecord(record);
    } catch {
      setStatus("Chưa bắt đầu được bài thi. Hãy thử lại.");
    } finally {
      setStarting(false);
    }
  }

  function pauseExam() {
    if (!rec || !currentItem || saving) return;
    const tracks = Array.from(room.current?.querySelectorAll("audio") ?? []);
    const index = Math.max(0, tracks.findIndex(track => !track.ended));
    const audio = tracks.length ? {
      index, seconds: tracks[index].currentTime,
      ended: !!audioStart?.ended || tracks.every(track => track.ended),
    } : undefined;
    const clock = currentItem.section === "reading" ? rec.state.config.readingDeadline : audioDeadline;
    const record: SessionRecord = { ...rec, pause: {
      selected, audio, elapsed: Math.max(0, performance.now() - shownAt.current),
      remaining: clock === undefined ? undefined : Math.max(0, clock - Date.now()),
    } };
    try { saveLocal(record); } catch {
      setStatus("Không lưu được bài. Kiểm tra dung lượng trước khi thoát.");
      return;
    }
    for (const track of tracks) track.pause();
    setPaused(true);
    setRec(record);
    syncRecord(record);
  }

  function submit(timedOut = false) {
    if (!rec || !currentItem || (selected === null && !timedOut) || saving) return;
    const choice = selected ?? -1;
    const ms = Math.round(performance.now() - shownAt.current);
    const record: SessionRecord = {
      ...rec,
      state: { ...answer(rec.state, currentItem.id, choice === currentItem.answer_index, ms), config: rec.state.config },
      chosen: { ...rec.chosen, [currentItem.id]: choice },
    };
    try {
      saveLocal(record);
    } catch {
      setStatus("Chưa lưu được câu trả lời. Hãy thử lại.");
      return;
    }
    focusNext.current = true;
    elapsed.current = 0;
    setAudioStart(undefined);
    setAudioDeadline(undefined);
    setSelected(null);
    setRec(record);
    syncRecord(record);
  }

  async function finish() {
    if (!rec || saving) return;
    setSaving(true);
    setStatus("");
    let result;
    try {
      await sync.current.catch(() => {});
      await persistSession(rec);
      result = await finishSession(rec.id);
    } catch {
      setStatus("Chưa nộp được bài. Hãy thử lại.");
      return;
    } finally {
      setSaving(false);
    }
    if (!result.ok && result.reason !== "finished") {
      setStatus("Chưa nộp được bài. Bài làm vẫn còn trên thiết bị, bạn có thể thử lại.");
      return;
    }
    clearLocal(formId);
    setStatus("");
    focusNext.current = true;
    setFinished(true);
  }

  if (rec === undefined) {
    return resumeError ? (
      <LoadError message="Chưa tải được bài đang làm." retry={() => {
        setResumeError(false);
        setResumeAttempt((attempt) => attempt + 1);
      }} />
    ) : <Skeleton className="min-h-64" label="Đang tải bài thi…" />;
  }

  if (!formId && (!entered || !rec)) {
    return <ExamMenu position={rec ? examPosition(rec.state) : undefined} starting={starting} status={status} onStart={start} />;
  }
  const back = formId ? `/exam?band=${formId[0]}` : "/";
  if (!rec) {
    return (
      <Card className="space-y-5">
        <h1>Đề {formId}</h1>
        <p>50 câu Nghe trước, sau đó 50 câu Đọc. Hãy bật âm thanh trước khi bắt đầu.</p>
        {status && <p role="alert" className="text-destructive">{status}</p>}
        <div className="flex gap-2">
          <Button onClick={start} disabled={starting}>{starting ? "Đang chuẩn bị…" : "Bắt đầu"}</Button>
          <Link href={back} className={buttonVariants({ variant: "ghost" })}>Danh sách đề</Link>
        </div>
      </Card>
    );
  }

  if (finished) return <ExamResult record={rec} heading={heading} />;

  if (paused) {
    return (
      <Card className="mx-auto max-w-md space-y-4 text-center">
        <Pause className="mx-auto text-warning" aria-hidden />
        <h1>Đã tạm dừng</h1>
        <p>{formId ?? "CAT"} · {examPosition(rec.state)}</p>
        <p className="text-sm text-muted-foreground">Bài đã lưu trên thiết bị. Bạn có thể quay lại đúng câu này.</p>
        {notes && <Link href={`/vocab?session=${rec.id}`} className={buttonVariants({ variant: "ghost" })}>
          <BookmarkCheck size={18} aria-hidden /> Xem câu đã đánh dấu ({notes.marks.length})
        </Link>}
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => setPaused(false)}>Tiếp tục</Button>
          <Link href={formId ? back : "/exam"} onClick={() => {
            if (!formId) { setEntered(false); setPaused(false); }
          }} className={buttonVariants({ variant: "outline" })}>Lưu và thoát</Link>
        </div>
      </Card>
    );
  }
  if (rec.pause && next) return <Skeleton label="Đang tiếp tục bài thi…" />;
  const answered = rec.state.responses.length;
  const deadline = next?.section === "reading" ? rec.state.config.readingDeadline : audioDeadline;
  if (!next) {
    return (
      <Card className="space-y-4">
        <h1 ref={heading} tabIndex={-1}>Sẵn sàng nộp bài</h1>
        <p>{expired ? "Đã hết thời gian làm bài." : "Bạn đã làm hết các câu hỏi."}</p>
        <p className="text-muted-foreground">Đã trả lời {answered} câu.</p>
        {status && <p role="status" className="text-muted-foreground">{status}</p>}
        <Button onClick={finish} disabled={saving}>{saving ? "Đang nộp…" : formId ? "Nộp bài" : "Nộp/Dừng"}</Button>
      </Card>
    );
  }

  return (
    <div ref={room} data-exam-active className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 ref={heading} tabIndex={-1} className="text-xl">Câu {answered + 1}</h1>
        {deadline && <Countdown key={deadline} deadline={deadline} expire={() => {
          if (next.section === "listening") submit(true);
          else setExpired(true);
        }} />}
        <div className="ml-auto flex items-center gap-1">
          <Button variant={marked ? "outline" : "ghost"} aria-pressed={marked}
            className={marked ? "border-warning/60 bg-warning/10 px-2 text-warning" : "px-2"}
            title={marked ? "Bỏ đánh dấu" : "Đánh dấu câu này"}
            aria-label={marked ? "Bỏ đánh dấu" : "Đánh dấu câu này"}
            disabled={!currentItem || saving}
            onClick={() => currentItem && update(old => toggleMark(old, rec.id, formId ?? "CAT",
              { itemId: currentItem.id, number: answered + 1 }))}>
            {marked ? <BookmarkCheck size={21} aria-hidden /> : <Bookmark size={21} aria-hidden />}
          </Button>
        <Button variant="outline" disabled={!currentItem || saving} onClick={pauseExam} className="px-3 text-sm">
          <Pause size={17} aria-hidden /> Tạm dừng
        </Button>
        </div>
      </div>
      {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
      {markError && <p role="alert" className="text-destructive">{markError}</p>}
      {failedItem === currentId ? (
        <LoadError message="Chưa tải được câu hỏi." retry={() => {
          setFailedItem(null);
          setItemAttempt((attempt) => attempt + 1);
        }} />
      ) : currentItem ? (
        <>
          <Card className="space-y-4" data-testid="item" data-item-id={currentItem.id}>
            <Question exam position={audioStart} onAudioEnd={formId ? undefined : () => setAudioDeadline(Date.now() + 10000)} key={currentItem.id} item={currentItem} selected={selected} onSelect={setSelected} />
          </Card>
          <div className="exam-actions flex items-center justify-end gap-2 fixed inset-x-0 z-20 border-t border-border bg-card p-3 md:static md:border-0 md:bg-transparent md:p-0">
            {!formId && <Button variant="ghost" className="shrink-0" onClick={finish} disabled={saving || answered === 0}>{saving ? "Đang nộp…" : "Nộp/Dừng"}</Button>}
            <Button onClick={() => submit()} disabled={selected === null || saving} className="w-full md:w-auto">
              Trả lời <ArrowRight size={20} strokeWidth={1.75} aria-hidden />
            </Button>
          </div>
        </>
      ) : <Skeleton label="Đang tải câu hỏi…" className="min-h-64" />}
    </div>
  );
}
