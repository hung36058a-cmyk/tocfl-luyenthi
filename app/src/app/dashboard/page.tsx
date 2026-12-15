"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ScoreLine, TechnicalDetails } from "@/components/score-line";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/page-state";
import { ProgressBar } from "@/components/ui/progress";
import { ability, BANDS, heatmap, MIN_TAG_N, topGaps, type Resp } from "@/lib/dashboard";
import { LETTERS, SECTION_LABEL, tagLabel } from "@/lib/display";
import { bandOf } from "@/lib/score";
import { itemsById, listAllCards, listResponses, listSnapshots } from "@/lib/store";
import type { Item } from "@/lib/items";

interface DashboardData {
  responses: Resp[];
  items: Map<string, Item>;
  cards: Map<string, { due: number; reason: string | null }>;
  snapshots: { id: number; theta: number }[];
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const responses = (await listResponses()) as Resp[];
        const items = await itemsById(responses.map((response) => response.itemId));
        const cards = await listAllCards();
        const snapshots = (await listSnapshots()).reverse();
        if (live) setData({ responses, items, cards, snapshots });
      } catch (err) {
        if (live) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => { live = false; };
  }, []);

  if (error) {
    return (
      <div className="space-y-4">
        <h1>Tiến độ</h1>
        <Card className="space-y-3">
          <h2>Không tải được tiến độ</h2>
          <p role="alert" className="text-sm text-destructive">{error}</p>
        </Card>
      </div>
    );
  }

  if (!data) return <Skeleton className="min-h-64" label="Đang tải tiến độ…" />;

  const { responses, items, cards, snapshots } = data;

  if (!responses.length) {
    return (
      <div className="space-y-4">
        <h1>Tiến độ</h1>
        <Card className="space-y-3">
          <h2>Bắt đầu theo dõi tiến độ</h2>
          <p className="text-muted-foreground">Kỹ năng và câu cần ôn sẽ xuất hiện sau khi bạn làm bài.</p>
          <Link href="/exam" className={buttonVariants()}>Luyện thi</Link>
        </Card>
      </div>
    );
  }

  const overall = ability(responses, items);
  const gaps = topGaps(overall.tags);
  const cells = heatmap(responses, items);
  const dueCount = [...cards.values()].filter((card) => card.due <= Date.now()).length;
  const mistakes = responses.filter((response) => !response.correct && items.has(response.itemId)).reverse();

  return (
    <div className="space-y-4">
      <h1>Tiến độ</h1>
      <Card className="space-y-3">
        <h2>Trình độ ước tính</h2>
        <p className="font-heading text-2xl text-primary" data-testid="overall"><ScoreLine s={overall} /></p>
        <p className="text-muted-foreground">Dựa trên {overall.n} câu khác nhau đã trả lời.</p>
        <TechnicalDetails theta={overall.theta} se={overall.se}>
          <p>Mỗi câu được tính theo lần trả lời gần nhất.</p>
          {!!overall.tags.length && (
            <ul className="space-y-1">
              {overall.tags.map((tag) => (
                <li key={tag.tag}>{tagLabel(tag.tag)} · θ ± SE = {tag.theta.toFixed(2)} ± {tag.se.toFixed(2)}</li>
              ))}
            </ul>
          )}
        </TechnicalDetails>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-4">
          <h2>Kỹ năng từ mạnh đến yếu</h2>
          <ul className="space-y-4" data-testid="tag-table">
            {overall.tags.map((tag) => (
              <li key={tag.tag} className="space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="font-semibold">{tagLabel(tag.tag)}</span>
                  <span className="text-sm text-muted-foreground">{tag.n} câu{tag.n < MIN_TAG_N && " · Chưa đủ dữ liệu"}</span>
                </div>
                <ProgressBar value={100 * (Math.max(-4, Math.min(4, tag.theta)) + 4) / 8} label={`Mức ước tính của kỹ năng ${tagLabel(tag.tag)}`} />
              </li>
            ))}
          </ul>
          {!overall.tags.length && <p className="text-muted-foreground">Chưa đủ dữ liệu kỹ năng. Hãy làm thêm câu hỏi.</p>}
          {!!gaps.length && <p data-testid="gaps" className="text-sm text-muted-foreground">Nên luyện thêm {gaps.map((tag) => tagLabel(tag.tag)).join(", ")}.</p>}
        </Card>

        <Card className="space-y-4">
          <h2>Kết quả theo Band</h2>
          <div className="grid grid-cols-2 gap-2" data-testid="heatmap">
            {cells.map((cell) => (
              <div key={`${cell.band}-${cell.section}`} className="min-w-0 rounded-xl bg-muted p-3">
                <h3 className="font-sans text-sm font-semibold text-muted-foreground">Band {cell.band} · {SECTION_LABEL[cell.section]}</h3>
                {cell.n ? (
                  <>
                    <p className="font-heading text-xl">{Math.round(100 * cell.correct / cell.n)}%</p>
                    <p className="text-sm text-muted-foreground">{cell.correct}/{cell.n} câu đúng</p>
                  </>
                ) : <p className="text-sm">Chưa làm</p>}
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card className="space-y-3">
        <h2>Tiến bộ qua các lượt làm</h2>
        {snapshots.length ? <Timeline points={snapshots} /> : <p className="text-muted-foreground">Nộp bài để xem tiến bộ qua từng lượt.</p>}
      </Card>

      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2>Sổ lỗi ({mistakes.length})</h2>
          <Link href="/review" className={buttonVariants({ variant: "outline" })}>Ôn tập ({dueCount} thẻ đến hạn)</Link>
        </div>
        {mistakes.length ? (
          <ul className="divide-y divide-border" data-testid="mistakes">
            {mistakes.map((mistake) => {
              const item = items.get(mistake.itemId)!;
              const card = cards.get(mistake.itemId);
              return (
                <li key={`${mistake.sessionId}-${mistake.itemId}`}>
                  <Link href={`/history?id=${mistake.sessionId}#cau-${mistake.seq + 1}`} className="flex min-h-11 items-center justify-between gap-3 rounded-lg px-2 py-3 hover:bg-muted">
                    <div className="min-w-0 space-y-1">
                      <span className="block">{SECTION_LABEL[item.section]} · Band {item.band} · Câu {mistake.seq + 1}</span>
                      {item.stem && <p lang="zh-Hant" className="line-clamp-1">{item.stem}</p>}
                      <p className="text-sm text-muted-foreground">
                        Đã chọn {LETTERS[mistake.chosen] ?? "Bỏ trống"} · Đáp án {LETTERS[item.answer_index]} · {(mistake.ms / 1000).toFixed(1)} giây
                        {card?.reason && ` · ${card.reason}`}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {new Date(mistake.createdAt).toLocaleDateString("vi-VN")}
                        {card && ` · Ôn lại ${new Date(card.due).toLocaleDateString("vi-VN")}`}
                      </p>
                    </div>
                    <ArrowRight aria-hidden size={20} strokeWidth={1.75} className="shrink-0 text-primary" />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : <p className="text-muted-foreground">Chưa có câu sai cần ôn. Hãy tiếp tục luyện thi.</p>}
      </Card>
    </div>
  );
}

function Timeline({ points }: { points: { id: number; theta: number }[] }) {
  const width = 600;
  const x = (index: number) => points.length > 1 ? 60 + 520 * index / (points.length - 1) : 320;
  const y = { A: 115, B: 68, C: 21 };
  const levels = points.map((point) => bandOf(point.theta).band);

  return (
    <figure className="space-y-2">
      <svg viewBox={`0 0 ${width} 138`} className="h-auto w-full" role="img" aria-label="Biểu đồ Band ước tính theo thứ tự nộp bài" data-testid="timeline">
        {BANDS.map((band) => (
          <g key={band}>
            <line x1={60} x2={580} y1={y[band]} y2={y[band]} stroke="var(--border)" />
            <text x={0} y={y[band] + 5} fontSize={20} fill="var(--muted-foreground)">Band {band}</text>
          </g>
        ))}
        <polyline points={levels.map((band, index) => `${x(index)},${y[band]}`).join(" ")} fill="none" stroke="var(--primary)" strokeWidth={2} />
        {levels.map((band, index) => (
          <circle key={points[index].id} cx={x(index)} cy={y[band]} r={4} fill="var(--primary)">
            <title>{`Lượt ${index + 1} · Band ${band}`}</title>
          </circle>
        ))}
      </svg>
      <figcaption className="flex flex-wrap justify-between gap-2 text-sm text-muted-foreground">
        <span>Lượt đầu · Band {levels[0]}</span>
        {points.length > 1 && <span>Lượt gần nhất · Band {levels.at(-1)}</span>}
      </figcaption>
    </figure>
  );
}
