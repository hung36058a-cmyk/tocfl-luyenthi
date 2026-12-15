"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Pause } from "lucide-react";
import { answer, startSession, type BankItem } from "@tocfl-cat/cat-engine";
import { ExamMenu } from "./exam-menu";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LoadError, Skeleton } from "@/components/ui/page-state";
import { CAT_COUNT, nextCatItem } from "@/lib/cat-order";
import { nextFixedItem } from "@/lib/form-order";
import { bankItems, clearLocal, finishSession, getItem, persistSession, resume, saveLocal, type SessionRecord } from "@/lib/store";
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

  useEffect(() => {
    if (!currentId || finished) return;
    let live = true;
    getItem(currentId)
      .then((loaded) => {
        if (!live || !loaded) return;
        shownAt.current = performance.now();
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
    const pending = sync.current.then(() => persistSession(record));
    sync.current = pending;
    void pending.then(
      () => { if (sync.current === pending) setStatus(""); },
      () => { if (sync.current === pending) setStatus("Bài làm đã lưu trên thiết bị."); },
    );
  }

  useEffect(() => {
    if (formId || !rec || next?.section !== "reading" || rec.state.config.readingDeadline || finished) return;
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
    setAudioDeadline(undefined);
    setSelected(null);
    setRec(record);
    syncRecord(record);
  }

  async function finish() {
    if (!rec || saving) return;
    setSaving(true);
    setStatus("");
    await sync.current;
    await persistSession(rec);
    const result = await finishSession(rec.id);
    setSaving(false);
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
    return <ExamMenu answered={rec?.state.responses.length} starting={starting} status={status} onStart={start} />;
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
    <div data-exam-active className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 ref={heading} tabIndex={-1} className="text-xl">Câu {answered + 1}</h1>
        {deadline && <Countdown key={deadline} deadline={deadline} expire={() => {
          if (next.section === "listening") submit(true);
          else setExpired(true);
        }} />}
        <Link href={back} aria-label="Tạm dừng" title="Tạm dừng" className={buttonVariants({ variant: "ghost" })}>
          <Pause size={20} aria-hidden />
        </Link>
      </div>
      {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
      {failedItem === currentId ? (
        <LoadError message="Chưa tải được câu hỏi." retry={() => {
          setFailedItem(null);
          setItemAttempt((attempt) => attempt + 1);
        }} />
      ) : currentItem ? (
        <>
          <Card className="space-y-4" data-testid="item" data-item-id={currentItem.id}>
            <Question exam onAudioEnd={formId ? undefined : () => setAudioDeadline(Date.now() + 10000)} key={currentItem.id} item={currentItem} selected={selected} onSelect={setSelected} />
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
