"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useStudyBook } from "@/lib/use-study-book";
import { CircleCheck } from "lucide-react";
import { AnswerStatus } from "@/components/answer-status";
import { Question, type ItemDto } from "@/components/question";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Details } from "@/components/ui/details";
import { LoadError, Skeleton } from "@/components/ui/page-state";
import { LETTERS, SECTION_LABEL } from "@/lib/display";
import type { Grade } from "ts-fsrs";
import { GRADES, REASONS } from "@/lib/review";
import { getItem, listDueCards, rateCard, type DueCard } from "@/lib/store";

export default function ReviewPage() {
  const { book, error } = useStudyBook();
  const saved = book.exams.filter(group => group.marks.length);
  const key = JSON.stringify(saved.map(group => [group.id, group.marks]));
  if (error) return <LoadError message={error} />;
  return <SavedReview key={key} firstSession={saved[0]?.id} />;
}

function SavedReview({ firstSession }: { firstSession?: string }) {
  const [queue, setQueue] = useState<DueCard[] | null>(null);
  const [item, setItem] = useState<ItemDto | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [answered, setAnswered] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const feedback = useRef<HTMLParagraphElement>(null);
  const current = queue?.[0];
  const currentItem = current && item?.id === current.itemId ? item : null;

  useEffect(() => {
    let live = true;
    if (queue !== null && !current) return;
    const work = current
      ? getItem(current.itemId).then((loaded) => { if (live && loaded) setItem(loaded); })
      : listDueCards().then((cards) => { if (live) setQueue(cards); });
    work.catch(() => {
      if (live) setLoadError(current ? "Chưa tải được câu hỏi." : "Chưa tải được danh sách ôn tập.");
    });
    return () => { live = false; };
  }, [attempt, current, queue]);

  useEffect(() => {
    if (answered) feedback.current?.focus();
  }, [answered]);

  async function rate(grade: number) {
    if (!current || saving) return;
    setSaving(true);
    setSaveError("");
    const next = await rateCard(current.itemId, grade as Grade, (reason ?? current.reason) || null).catch(() => null);
    setSaving(false);
    if (!next) {
      setSaveError("Chưa lưu được lượt ôn. Hãy chọn lại mức độ nhớ để thử lại.");
      return;
    }
    setItem(null);
    setSelected(null);
    setAnswered(false);
    setReason(null);
    setQueue((cards) => cards?.slice(1) ?? []);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Ôn tập</h1>
        {!!queue?.length && <Badge data-testid="due-count">Còn {queue.length} thẻ đến hạn</Badge>}
      </div>
      {loadError ? <LoadError message={loadError} retry={() => {
        setLoadError("");
        setAttempt((value) => value + 1);
      }} /> : queue === null ? <Skeleton className="min-h-64" label="Đang tải thẻ ôn tập…" /> : !current ? (
        <Card className="space-y-3">
          <CircleCheck size={20} strokeWidth={1.75} className="text-primary" aria-hidden />
          <h2>{firstSession ? "Không còn thẻ nào đến hạn" : "Chưa lưu câu nào"}</h2>
          <p className="text-muted-foreground">
            {firstSession ? "Câu đã lưu sẽ được mở để ôn sau khi nộp bài." : "Đánh dấu câu trong phòng thi hoặc chọn “Lưu để ôn” khi xem kết quả."}
          </p>
          {firstSession
            ? <Link href={`/vocab?session=${firstSession}`} className={buttonVariants({ variant: "outline" })}>Xem câu đã đánh dấu</Link>
            : <Link href="/exam" className={buttonVariants({ variant: "outline" })}>Luyện thi</Link>}
        </Card>
      ) : !currentItem ? <Skeleton className="min-h-64" label="Đang tải câu hỏi…" /> : (
        <Card className="space-y-4" data-testid="review-item" data-item-id={currentItem.id}>
          <p className="font-semibold">Đã lưu · {SECTION_LABEL[currentItem.section]}</p>
          <Question key={currentItem.id} item={currentItem} selected={selected} onSelect={setSelected} answer={answered ? currentItem.answer_index : undefined} />
          {!answered ? (
            <Button onClick={() => setAnswered(true)} disabled={selected === null}>Trả lời</Button>
          ) : (
            <div className="space-y-4">
              <p ref={feedback} tabIndex={-1} className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-3">
                <AnswerStatus correct={selected === currentItem.answer_index} />
                <span>Đáp án đúng là <strong>{LETTERS[currentItem.answer_index]}</strong>.</span>
              </p>
              {currentItem.transcript && (
                <Details label="Lời thoại">
                  <p lang="zh-Hant" className="whitespace-pre-wrap">{currentItem.transcript}</p>
                </Details>
              )}
              <label className="grid gap-2 text-sm font-semibold">
                Lý do sai (không bắt buộc)
                <select value={reason ?? current.reason ?? ""} onChange={(event) => setReason(event.target.value)} className="min-h-11 w-full rounded-xl border border-border bg-card px-3 text-base">
                  <option value="">Chọn lý do</option>
                  {REASONS.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
                </select>
              </label>
              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold">Bạn nhớ câu này đến mức nào?</legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {GRADES.map((grade) => (
                    <Button key={grade.grade} variant="outline" disabled={saving} onClick={() => rate(grade.grade)}>{grade.label}</Button>
                  ))}
                </div>
              </fieldset>
              {saving && <p role="status" className="text-muted-foreground">Đang lưu…</p>}
              {saveError && <p role="alert" className="text-destructive">{saveError}</p>}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
