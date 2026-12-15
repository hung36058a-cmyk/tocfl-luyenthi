"use client";

import { useState } from "react";
import { CloudDownload, Loader2 } from "lucide-react";
import { precacheAll } from "@/lib/offline";
import { Button } from "./ui/button";
import { Card } from "./ui/card";

type Status = "idle" | "running" | "done" | "error";

export function OfflinePanel() {
  const [status, setStatus] = useState<Status>("idle");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setStatus("running");
    setProgress({ done: 0, total: 0 });
    setError(null);
    try {
      const total = await precacheAll((p) => setProgress(p));
      setProgress({ done: total, total });
      setStatus("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus("error");
    }
  }

  const percent = progress && progress.total > 0 ? Math.round((100 * progress.done) / progress.total) : null;

  return (
    <Card className="space-y-3">
      <h2 className="flex items-center gap-2">Ngoại tuyến <CloudDownload size={20} strokeWidth={1.75} aria-hidden /></h2>
      <p className="text-sm text-muted-foreground">
        Sau khi tải, bạn có thể làm bài đầy đủ — kể cả nghe và xem hình câu hỏi — khi không có mạng, trên điện thoại hoặc máy tính.
      </p>
      {status === "running" && (
        <div className="space-y-2">
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${percent ?? 2}%` }} />
          </div>
          <p className="text-xs text-muted-foreground">
            {progress && progress.total > 0 ? `Đang tải ${progress.done}/${progress.total} tệp…` : "Đang chuẩn bị…"} Để yên trang này cho đến khi xong.
          </p>
        </div>
      )}
      {status === "done" && <p className="text-sm font-medium text-emerald-600 dark:text-emerald-400">Đã tải xong — bạn có thể dùng ngoại tuyến.</p>}
      {status === "error" && <p role="alert" className="text-sm text-destructive">Không tải được: {error}</p>}
      <Button onClick={start} disabled={status === "running"} variant={status === "done" ? "outline" : "default"}>
        {status === "running" ? (<><Loader2 className="animate-spin" size={18} aria-hidden /> Đang tải…</>) : status === "done" ? "Tải lại cho đầy đủ" : "Tải dữ liệu ngoại tuyến"}
      </Button>
    </Card>
  );
}
