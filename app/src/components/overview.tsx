"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { resume, listDueCards, listSnapshots, type SessionRecord } from "@/lib/store";
import { bandOf, summarize } from "@/lib/score";
import { confidence } from "@/lib/display";
import { TechnicalDetails } from "./score-line";
import { OfflinePanel } from "./offline-panel";
import { Button, buttonVariants } from "./ui/button";
import { Card } from "./ui/card";
import { Skeleton } from "./ui/page-state";
import { StatCard } from "./ui/stat-card";

interface Snapshot {
  id: number;
  sessionId: string;
  createdAt: number;
  theta: number;
  se: number;
  percent: number;
  nItems: number;
}

export function Overview({ weakSkills }: { weakSkills: string[] }) {
  const [rec, setRec] = useState<SessionRecord | null>();
  const [history, setHistory] = useState<Snapshot[]>();
  const [due, setDue] = useState<number>();
  const [errors, setErrors] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    function failed(section: string) {
      if (live) setErrors((previous) => [...previous, section]);
    }
    resume().then((record) => { if (live) setRec(record); }).catch(() => failed("bài đang làm"));
    listSnapshots().then((rows) => { if (live) setHistory(rows); }).catch(() => failed("lịch sử"));
    listDueCards().then((cards) => { if (live) setDue(cards.length); }).catch(() => failed("lịch ôn tập"));
    return () => { live = false; };
  }, [attempt]);

  const activeScore = rec?.state.responses.length ? summarize(rec.state) : null;
  const latest = history?.[0];
  const estimate = activeScore ?? (latest ? { ...latest, ...bandOf(latest.theta) } : null);

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1>Tổng quan</h1>
        <p className="text-muted-foreground">Luyện Nghe và Đọc TOCFL theo nhịp của bạn.</p>
      </header>
      {errors.length > 0 && (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <p role="alert" className="text-destructive">Chưa tải được {errors.join(", ")}.</p>
          <Button variant="outline" onClick={() => {
            setErrors([]);
            setAttempt((value) => value + 1);
          }}>Thử lại</Button>
        </Card>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {rec === undefined && !errors.includes("bài đang làm") ? <Skeleton className="sm:col-span-2" /> : (
          <Card className="space-y-4 bg-primary-soft sm:col-span-2">
            <h2 className="text-2xl">{rec ? "Tiếp tục bài đang làm" : "Bắt đầu thi thích ứng"}</h2>
            <p className="text-muted-foreground">{rec ? `Đã trả lời ${rec.state.responses.length} câu.` : "Bài thi điều chỉnh độ khó theo câu trả lời của bạn."}</p>
            <Link href={rec?.state.config.form_id ? `/forms/run?id=${rec.state.config.form_id}` : "/exam"} className={buttonVariants()}>
              {rec ? "Tiếp tục" : "Bắt đầu bài thi"} <ArrowRight size={20} strokeWidth={1.75} aria-hidden />
            </Link>
          </Card>
        )}
        {history === undefined && !estimate && !errors.includes("lịch sử") ? <Skeleton /> : (
          <StatCard
            label="Trình độ ước tính"
            value={estimate ? <span data-testid="score">Band {estimate.band}</span> : "Chưa có ước tính"}
            description={estimate ? confidence(estimate.se) : "Làm bài để có ước tính đầu tiên."}
          >
            {activeScore
              ? <p className="text-sm text-muted-foreground"><span>Điểm hiện tại</span> · bài đang làm, {rec?.state.responses.length} câu</p>
              : estimate && <p className="text-sm text-muted-foreground">Theo lần làm gần nhất · {latest?.nItems} câu</p>}
            {estimate && <TechnicalDetails theta={estimate.theta} se={estimate.se} />}
          </StatCard>
        )}
        {due === undefined && !errors.includes("lịch ôn tập") ? <Skeleton /> : (
          <StatCard
            label="Ôn tập hôm nay"
            value={due === undefined ? "Chưa có thông tin" : `${due} thẻ đến hạn`}
            description={due ? "Ôn lại những câu từng trả lời sai." : due === 0 ? "Bạn đã ôn hết thẻ đến hạn." : "Bạn có thể mở trang ôn tập để thử lại."}
          >
            <Link href="/review" className={`${buttonVariants({ variant: "outline" })} mt-auto self-start`}>Mở ôn tập</Link>
          </StatCard>
        )}
        <Card className="space-y-3">
          <h2>Đề cố định</h2>
          <p className="text-muted-foreground">Chọn trong 240 đề từ Band A đến C, mỗi đề có 100 câu.</p>
          <Link href="/forms" className={buttonVariants({ variant: "outline" })}>Xem đề cố định</Link>
        </Card>
        <OfflinePanel />
        <Card className="space-y-3">
          <h2>Kỹ năng cần luyện thêm</h2>
          {weakSkills.length ? (
            <ul className="list-disc space-y-1 pl-5">{weakSkills.map((skill) => <li key={skill}>{skill}</li>)}</ul>
          ) : <p className="text-muted-foreground">Làm thêm bài để biết bạn nên luyện kỹ năng nào trước.</p>}
          <Link href="/dashboard" className={buttonVariants({ variant: "ghost" })}>Xem tiến độ</Link>
        </Card>
      </div>
      <Card className="space-y-3">
        <h2>Lịch sử gần đây</h2>
        {history === undefined && !errors.includes("lịch sử") ? <Skeleton label="Đang tải lịch sử…" /> : history?.length ? (
          <ul data-testid="history" className="divide-y divide-border">
            {history.slice(0, 5).map((entry) => (
              <li key={entry.id}>
                <Link href={`/history?id=${entry.sessionId}`} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg px-2 py-2 hover:bg-muted">
                  <span>{new Date(entry.createdAt).toLocaleString("vi-VN")}</span>
                  <span className="flex items-center gap-2 text-sm text-muted-foreground">
                    Band {bandOf(entry.theta).band} · {entry.nItems} câu · {entry.percent.toFixed(0)}% đúng <ArrowRight size={20} strokeWidth={1.75} aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="text-muted-foreground">{history ? "Kết quả sẽ xuất hiện ở đây sau khi bạn nộp bài." : "Lịch sử hiện chưa tải được."}</p>}
      </Card>
      <footer className="text-xs text-muted-foreground">
        <p>Trình độ được ước tính từ các câu đã làm. Điểm TOCFL chính thức do SC‑TOP công bố. Đề © SC‑TOP, dùng để học.</p>
      </footer>
    </div>
  );
}
