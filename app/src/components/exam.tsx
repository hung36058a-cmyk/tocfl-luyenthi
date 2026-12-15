"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Pause } from "lucide-react";
import { answer, nextItem, startSession, stopReason, type BankItem, type StopReason } from "@tocfl-cat/cat-engine";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LoadError, Skeleton } from "@/components/ui/page-state";
import { ProgressBar } from "@/components/ui/progress";
import { SECTION_LABEL } from "@/lib/display";
import { nextFixedItem } from "@/lib/form-order";
import { bankItems, clearLocal, finishSession, getItem, ONLY_VERIFIED_DEFAULT, persistSession, resume, saveLocal, type SessionRecord } from "@/lib/store";
import { Question, type ItemDto } from "./question";
import { ExamResult } from "./exam-result";

const STOP_TEXT: Record<StopReason, string> = {
  se: "Đã có đủ câu trả lời để ước tính trình độ.",
  maxItems: "Bạn đã làm đủ số câu.",
  time: "Đã hết thời gian làm bài.",
  bankExhausted: "Bạn đã làm hết số câu hỏi có sẵn.",
};

export function Exam({ form }: { form?: { id: string; bank: BankItem[] } }) {
  const [rec, setRec] = useState<SessionRecord | null | undefined>(undefined);
  const [onlyVerified, setOnlyVerified] = useState(ONLY_VERIFIED_DEFAULT);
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
    resume(formId ?? null)
      .then((record) => { if (live) setRec(record); })
      .catch(() => { if (live) setResumeError(true); });
    return () => { live = false; };
  }, [formId, resumeAttempt]);

  const stop = rec && !formId ? stopReason(rec.state) : null;
  const next = useMemo(() => rec && !stop ? (formId ? nextFixedItem(rec.state) : nextItem(rec.state)) : null, [rec, stop, formId]);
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

  async function start() {
    setStarting(true);
    setStatus("");
    try {
      let bank = form?.bank;
      if (!bank) bank = await bankItems(onlyVerified);
      if (!bank.length) {
        setStatus("Chưa có câu hỏi phù hợp. Hãy đổi tùy chọn hoặc thử một đề cố định.");
        return;
      }
      const seed = crypto.getRandomValues(new Uint32Array(1))[0];
      const config = form
        ? { maxItems: bank.length, seed, onlyVerified: false, form_id: form.id, form_items: bank.map((entry) => entry.id) }
        : { seed, onlyVerified };
      const initial = startSession(bank, config);
      const state = { ...initial, config: { ...initial.config, ...config } };
      const record: SessionRecord = { id: crypto.randomUUID(), state, chosen: {} };
      saveLocal(record);
      focusNext.current = true;
      setRec(record);
      syncRecord(record);
    } catch {
      setStatus("Chưa bắt đầu được bài thi. Hãy thử lại.");
    } finally {
      setStarting(false);
    }
  }

  function submit() {
    if (!rec || !currentItem || selected === null || saving) return;
    const ms = Math.round(performance.now() - shownAt.current);
    const record: SessionRecord = {
      ...rec,
      state: { ...answer(rec.state, currentItem.id, selected === currentItem.answer_index, ms), config: rec.state.config },
      chosen: { ...rec.chosen, [currentItem.id]: selected },
    };
    try {
      saveLocal(record);
    } catch {
      setStatus("Chưa lưu được câu trả lời. Hãy thử lại.");
      return;
    }
    focusNext.current = true;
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

  if (!rec) {
    return (
      <Card className="space-y-6">
        <div className="space-y-2">
          <h1>{formId ? `Đề ${formId}` : "Luyện thi thích ứng"}</h1>
          {formId ? (
            <p className="text-muted-foreground">50 câu Nghe và 50 câu Đọc · khoảng 100–120 phút.</p>
          ) : (
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              <li>Khoảng 20–40 câu Nghe và Đọc, trong 20–30 phút.</li>
              <li>Độ khó thay đổi theo câu trả lời. Bài thi kết thúc khi đã đủ chắc chắn.</li>
              <li>Bạn sẽ xem kết quả sau khi nộp bài.</li>
            </ul>
          )}
        </div>
        {!formId && (
          <label className="flex min-h-11 items-center gap-4 rounded-xl bg-muted p-4 hover:bg-primary-soft">
            <input type="checkbox" role="switch" checked={onlyVerified} onChange={(event) => setOnlyVerified(event.target.checked)} aria-labelledby="verified-label" aria-describedby="verified-description" className="peer sr-only" />
            <span aria-hidden className="relative h-6 w-11 shrink-0 rounded-full border border-muted-foreground bg-card before:absolute before:top-[3px] before:left-[3px] before:size-4 before:rounded-full before:bg-muted-foreground peer-checked:border-primary peer-checked:bg-primary peer-checked:before:translate-x-5 peer-checked:before:bg-primary-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring" />
            <span>
              <span id="verified-label" className="block font-semibold">Chỉ dùng câu đã đối chiếu bản gốc</span>
              <span id="verified-description" className="block text-sm text-muted-foreground">Chỉ lấy câu đã được kiểm tra lại với đề gốc. Số câu có sẵn có thể ít hơn.</span>
            </span>
          </label>
        )}
        {status && <p role="alert" className="text-destructive">{status}</p>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={start} disabled={starting}>{starting ? "Đang chuẩn bị…" : "Bắt đầu"} <ArrowRight size={20} strokeWidth={1.75} aria-hidden /></Button>
          <Link href="/forms" className={buttonVariants({ variant: "ghost" })}>{formId ? "Danh sách đề" : "Xem đề cố định"}</Link>
        </div>
      </Card>
    );
  }

  if (finished) return <ExamResult record={rec} heading={heading} />;

  const answered = rec.state.responses.length;
  const maximum = formId ? rec.state.bank.length : rec.state.config.maxItems;
  if (!next) {
    return (
      <Card className="space-y-4">
        <h1 ref={heading} tabIndex={-1}>Sẵn sàng nộp bài</h1>
        <p>{stop ? STOP_TEXT[stop] : "Bạn đã làm hết các câu hỏi."}</p>
        <p className="text-muted-foreground">Đã trả lời {answered} câu.</p>
        {status && <p role="status" className="text-muted-foreground">{status}</p>}
        <Button onClick={finish} disabled={saving}>{saving ? "Đang nộp…" : formId ? "Nộp bài" : "Nộp/Dừng"}</Button>
      </Card>
    );
  }

  return (
    <div className="space-y-4 pb-12 md:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge className="bg-primary-soft text-primary">{SECTION_LABEL[next.section]}</Badge>
          <h1 ref={heading} tabIndex={-1} className="text-xl">Câu {answered + 1}{formId && `/${maximum}`}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={formId ? "/forms" : "/"} className={buttonVariants({ variant: "ghost" })}>
            <Pause size={20} strokeWidth={1.75} aria-hidden /> Tạm dừng
          </Link>
          {!formId && <Button variant="outline" onClick={finish} disabled={saving || answered === 0}>{saving ? "Đang nộp…" : "Nộp/Dừng"}</Button>}
        </div>
      </div>
      <ProgressBar value={Math.min(100, 100 * answered / maximum)} label="Tiến độ làm bài" />
      {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
      {failedItem === currentId ? (
        <LoadError message="Chưa tải được câu hỏi." retry={() => {
          setFailedItem(null);
          setItemAttempt((attempt) => attempt + 1);
        }} />
      ) : currentItem ? (
        <>
          <Card className="space-y-4" data-testid="item" data-item-id={currentItem.id}>
            <Question key={currentItem.id} item={currentItem} selected={selected} onSelect={setSelected} />
          </Card>
          <div className="exam-actions fixed inset-x-0 z-20 border-t border-border bg-card p-3 md:static md:border-0 md:bg-transparent md:p-0">
            <Button onClick={submit} disabled={selected === null || saving} className="w-full md:w-auto">
              Trả lời <ArrowRight size={20} strokeWidth={1.75} aria-hidden />
            </Button>
          </div>
        </>
      ) : <Skeleton label="Đang tải câu hỏi…" className="min-h-64" />}
    </div>
  );
}
