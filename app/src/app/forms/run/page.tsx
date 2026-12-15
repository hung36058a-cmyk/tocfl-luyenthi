"use client";

import { useEffect, useState } from "react";
import type { BankItem } from "@tocfl-cat/cat-engine";
import { Exam } from "@/components/exam";
import { LoadError, Skeleton } from "@/components/ui/page-state";
import { getForm } from "@/lib/store";

export default function FixedFormRunner() {
  const [id, setId] = useState<string | null>(null);
  const [bank, setBank] = useState<BankItem[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("id");
    setId(requested);
    if (!requested) {
      setBank([]);
      return;
    }
    let live = true;
    setBank(null);
    setError(false);
    getForm(requested)
      .then((result) => { if (live) setBank(result?.bank ?? []); })
      .catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [attempt]);

  if (!id) return <LoadError message="Thiếu mã đề." />;
  if (error) return <LoadError message="Chưa tải được đề." retry={() => setAttempt((value) => value + 1)} />;
  if (bank === null) return <Skeleton className="min-h-64" label="Đang tải đề…" />;
  if (!bank.length) return <LoadError message="Không tìm thấy đề này hoặc đề chưa có câu hỏi trong ngân hàng của bạn." />;

  return <Exam key={id} form={{ id, bank }} />;
}
