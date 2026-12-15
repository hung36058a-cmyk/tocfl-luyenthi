"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FormGrid } from "@/components/form-grid";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/page-state";
import { BANDS } from "@/lib/dashboard";
import { fixedFormProgress, listFixedForms, type FixedFormMeta } from "@/lib/store";

type Progress = Record<string, { active: boolean; latest?: { sessionId: string; percent: number } }>;

export default function FormsPage() {
  const [forms, setForms] = useState<FixedFormMeta[] | null>(null);
  const [progress, setProgress] = useState<Progress>({});
  const [band, setBand] = useState<string>("A");

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("band");
    let live = true;
    (async () => {
      const loaded = await listFixedForms();
      const prog = loaded.length ? await fixedFormProgress() : {};
      if (!live) return;
      setForms(loaded);
      setProgress(prog);
      if (fromUrl && BANDS.includes(fromUrl as (typeof BANDS)[number])) setBand(fromUrl);
      else if (loaded.length) setBand(loaded[0].band);
    })().catch(() => { if (live) setForms([]); });
    return () => { live = false; };
  }, []);

  if (forms === null) return <Skeleton className="min-h-64" label="Đang tải danh sách đề…" />;

  const activeBand = BANDS.includes(band as (typeof BANDS)[number]) ? band : forms[0]?.band ?? "A";
  const visible = forms.filter((form) => form.band === activeBand);

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1>Đề cố định</h1>
        <p className="text-muted-foreground">Mỗi đề có 50 câu Nghe và 50 câu Đọc. Thanh tiến độ cho biết tỷ lệ câu đã đối chiếu với đề gốc.</p>
      </header>
      <nav aria-label="Chọn Band" className="inline-grid grid-cols-3 gap-2 rounded-2xl border border-border bg-card p-1">
        {BANDS.map((value) => (
          <Link
            key={value}
            href={`/forms?band=${value}`}
            scroll={false}
            aria-current={activeBand === value ? "page" : undefined}
            className={`${buttonVariants({ variant: "ghost" })} ${activeBand === value ? "bg-primary-soft" : "text-muted-foreground"}`}
          >
            Band {value}
          </Link>
        ))}
      </nav>
      {visible.length ? <FormGrid forms={visible} progress={progress} /> : (
        <Card className="space-y-3">
          <h2>Chưa có đề Band {activeBand}</h2>
          <p className="text-muted-foreground">Bạn có thể chọn Band khác hoặc thử bài thi thích ứng.</p>
          <Link href="/exam" className={buttonVariants({ variant: "outline" })}>Luyện thi thích ứng</Link>
        </Card>
      )}
    </div>
  );
}
