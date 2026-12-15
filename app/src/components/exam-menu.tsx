"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, AudioLines } from "lucide-react";
import { CAT_COUNT } from "@/lib/cat-order";
import { BANDS } from "@/lib/dashboard";
import { fixedFormProgress, listFixedForms, type FixedFormMeta } from "@/lib/store";
import { FormGrid } from "./form-grid";
import { Button } from "./ui/button";
import { LoadError, Skeleton } from "./ui/page-state";

export function ExamMenu({ position, starting, status, onStart }: {
  position?: string;
  starting: boolean;
  status: string;
  onStart: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [band, setBand] = useState<string | null>(null);
  const [forms, setForms] = useState<FixedFormMeta[] | null>(null);
  const [progress, setProgress] = useState<Awaited<ReturnType<typeof fixedFormProgress>>>({});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get("band");
    if (initial && BANDS.some(value => value === initial)) setBand(initial);
  }, []);

  useEffect(() => {
    let live = true;
    Promise.all([listFixedForms(), fixedFormProgress()]).then(([list, history]) => {
      if (live) { setForms(list); setProgress(history); }
    }).catch(() => { if (live) setForms([]); });
    return () => { live = false; };
  }, [attempt]);

  const visible = forms?.filter(form => form.band === band);
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1>Luyện thi</h1>
        <p className="text-muted-foreground">Chọn một band để xem đề hoặc chọn CAT để thi thích ứng.</p>
      </header>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" role="group" aria-label="Chọn hình thức thi">
        {BANDS.map(value => (
          <button key={value} type="button" aria-pressed={band === value} onClick={() => setBand(value)}
            className="flex flex-col items-start gap-2 rounded-2xl border border-border bg-card p-4 text-left hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary-soft">
            <span className="font-heading text-xl font-semibold">Band {value}</span>
            <span className="text-sm text-muted-foreground">{forms ? forms.filter(form => form.band === value).length + " đề" : "Đề cố định"}</span>
          </button>
        ))}
        <button type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}
          className={`flex flex-col items-start gap-2 rounded-2xl border p-4 text-left ${position ? "border-warning/60 bg-warning/10 text-warning" : "border-transparent bg-primary text-primary-foreground hover:bg-primary-hover"}`}>
          <span className="flex w-full items-center justify-between font-heading text-xl font-semibold">CAT {position && <span className="sr-only">Đang làm</span>} <ArrowRight size={20} aria-hidden /></span>
          <span className="text-sm">{!position ? "Thi thích ứng" : position}</span>
        </button>
      </div>
      {band && <section className="space-y-4">
        <h2>Đề Band {band}</h2>
        <p className="text-muted-foreground">50 câu Nghe, sau đó 50 câu Đọc.</p>
        {!visible ? <Skeleton label="Đang tải đề…" /> : visible.length ?
          <FormGrid forms={visible} progress={progress} /> :
          <LoadError message="Chưa tải được danh sách đề." retry={() => { setForms(null); setAttempt(n => n + 1); }} />}
      </section>}
      <dialog ref={dialog} aria-labelledby="cat-title" className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-2xl border border-border bg-card p-6 text-foreground shadow-xl backdrop:bg-black/50">
        <div className="space-y-4">
          <h2 id="cat-title">{!position ? "Bắt đầu thi CAT?" : "Tiếp tục thi CAT?"}</h2>
          {position && <p className="font-semibold text-warning">Đang làm · {position}</p>}
          <p>{CAT_COUNT} câu Nghe trước, sau đó {CAT_COUNT} câu Đọc trong 60 phút. Độ khó thay đổi theo câu trả lời của bạn.</p>
          <p className="flex gap-3 rounded-xl bg-primary-soft p-4"><AudioLines aria-hidden className="shrink-0 text-primary" />Bật âm thanh. Sau mỗi đoạn ghi âm, bạn có 10 giây để trả lời trước khi tự chuyển câu.</p>
          {status && <p role="alert" className="text-destructive">{status}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={starting} onClick={() => dialog.current?.close()}>Hủy</Button>
            <Button onClick={onStart} disabled={starting}>{starting ? "Đang tải…" : !position ? "Bắt đầu" : "Tiếp tục"}</Button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
