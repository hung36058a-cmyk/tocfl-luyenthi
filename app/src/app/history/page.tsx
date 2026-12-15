"use client";

import { useEffect, useState } from "react";
import { toggleMark } from "@/lib/study-book";
import { useStudyBook } from "@/lib/use-study-book";
import Link from "next/link";
import { AnswerStatus } from "@/components/answer-status";
import { Question } from "@/components/question";
import { ScoreLine, TechnicalDetails } from "@/components/score-line";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Details } from "@/components/ui/details";
import { LoadError, Skeleton } from "@/components/ui/page-state";
import { replay } from "@/lib/dashboard";
import { LETTERS, SECTION_LABEL, tagLabel } from "@/lib/display";
import { bandOf } from "@/lib/score";
import { ID_RE, itemsById, listResponses, loadSession, type ResponseRow } from "@/lib/store";

type Row = ReturnType<typeof replay>[number];

export default function SessionDetail() {
  const [id, setId] = useState<string | null>(null);
  const { book, update, error: saveError } = useStudyBook();
  const [title, setTitle] = useState("CAT");
  const [pending, setPending] = useState(false);
  const notes = book.exams.find(group => group.id === id);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [responses, setResponses] = useState<ResponseRow[] | null>(null);
  const [error, setError] = useState(false);
  const [onlyMistakes, setOnlyMistakes] = useState(false);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const requested = query.get("id");
    setOnlyMistakes(query.get("cau") === "sai");
    setId(requested);
    if (!requested || !ID_RE.test(requested)) {
      setRows([]);
      setResponses([]);
      return;
    }
    let live = true;
    setRows(null);
    setError(false);
    (async () => {
      const session = await loadSession(requested);
      if (!live) return;
      if (session && !session.finished) {
        setPending(true);
        return;
      }
      setTitle(session?.state.config.form_id ?? "CAT");
      const loadedResponses = await listResponses(requested);
      if (!live) return;
      if (!loadedResponses.length) {
        setRows([]);
        setResponses([]);
        return;
      }
      const items = await itemsById(loadedResponses.map((response) => response.itemId));
      if (!live) return;
      setResponses(loadedResponses);
      setRows(replay(loadedResponses, items));
    })().catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, []);

  if (!id) return <LoadError message="Thiếu mã lượt làm." />;
  if (error) return <LoadError message="Chưa tải được chi tiết lượt làm." />;
  if (pending) return (
    <Card className="space-y-3">
      <h1>Bài chưa nộp</h1>
      <p>Bạn có thể xem câu sai và đáp án sau khi nộp bài.</p>
      <Link href="/exam" className={buttonVariants()}>Về phòng thi</Link>
    </Card>
  );
  if (rows === null) return <Skeleton className="min-h-64" label="Đang tải chi tiết…" />;
  if (!rows.length) return <LoadError message="Không tìm thấy lượt làm này." />;

  const correct = responses!.filter((response) => response.correct).length;
  const last = rows.at(-1);
  const visible = onlyMistakes ? rows.filter((row) => !row.correct) : rows;

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <h1>Chi tiết lượt làm</h1>
        {notes && <Link href={`/vocab?session=${id}`} className={buttonVariants({variant:"outline"})}>{notes.title} · Câu đã đánh dấu ({notes.marks.length})</Link>}
        <p className="text-muted-foreground">{new Date(responses![0].createdAt).toLocaleString("vi-VN")} · {responses!.length} câu</p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="flex items-center gap-2"><AnswerStatus correct /> {correct}</span>
          <span className="flex items-center gap-2"><AnswerStatus correct={false} /> {responses!.length - correct}</span>
        </p>
        {last && (
          <>
            <p>Trình độ ước tính · <ScoreLine s={{ ...bandOf(last.after), se: last.se }} /></p>
            <TechnicalDetails theta={last.after} se={last.se}>
              <ul className="space-y-1">
                {rows.map((row) => (
                  <li key={row.itemId}>Câu {row.seq + 1} · b = {row.b.toFixed(2)} · Δθ = {row.delta.toFixed(2)}</li>
                ))}
              </ul>
            </TechnicalDetails>
          </>
        )}
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="danh-sach-cau">{onlyMistakes ? "Câu trả lời sai" : "Câu đã trả lời"}</h2>
        <Link href={`/history?id=${id}${onlyMistakes ? "" : "&cau=sai"}#danh-sach-cau`} className={buttonVariants({ variant: "outline" })}>
          {onlyMistakes ? "Xem tất cả câu" : "Chỉ xem câu sai"}
        </Link>
      </div>
      {saveError && <p role="alert" className="text-destructive">{saveError}</p>}
      {visible.length ? (
        <ol data-testid="session-detail" className="space-y-3">
          {visible.map((row) => (
            <li id={`cau-${row.seq + 1}`} className="scroll-mt-4" key={row.itemId}>
              <Card className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3>Câu {row.seq + 1} · {SECTION_LABEL[row.item.section]}</h3>
                  <AnswerStatus correct={row.correct} />
                </div>
                <p className="text-sm text-muted-foreground">Band {row.item.band}{row.item.tags.length > 0 && ` · ${row.item.tags.map(tagLabel).join(", ")}`} · {(row.ms / 1000).toFixed(1)} giây</p>
                {row.item.stem && <p lang="zh-Hant" className="line-clamp-1">{row.item.stem}</p>}
                <p>Đã chọn <strong>{LETTERS[row.chosen] ?? "Bỏ trống"}</strong> · Đáp án đúng <strong>{LETTERS[row.item.answer_index]}</strong></p>
                <button type="button" className={buttonVariants({ variant: "outline" })}
                  aria-pressed={!!notes?.marks.some(m => m.itemId === row.itemId)}
                  onClick={() => update(old => toggleMark(old, id, title, { itemId: row.itemId, number: row.seq + 1 }))}>
                  {notes?.marks.some(m => m.itemId === row.itemId) ? "Bỏ lưu câu" : "Lưu để ôn"}
                </button>
                <Details label="Xem câu hỏi và đáp án">
                  <Question item={row.item} selected={row.chosen} onSelect={() => {}} answer={row.item.answer_index} />
                </Details>
              </Card>
            </li>
          ))}
        </ol>
      ) : <Card><p className="text-muted-foreground">{onlyMistakes ? "Lượt làm này không có câu sai để xem lại." : "Chưa có câu hỏi để xem lại."}</p></Card>}
      <Link href="/" className={buttonVariants({ variant: "outline" })}>Về tổng quan</Link>
    </div>
  );
}
