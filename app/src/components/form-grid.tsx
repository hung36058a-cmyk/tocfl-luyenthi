"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { localFormSession } from "@/lib/store";

interface FormStatus {
  active: boolean;
  latest?: { sessionId: string; percent: number };
}

export function FormGrid({ forms, progress }: {
  forms: { id: string }[];
  progress: Record<string, FormStatus>;
}) {
  const [local, setLocal] = useState<Record<string, string>>({});

  useEffect(() => {
    const sessions: Record<string, string> = {};
    for (const form of forms) {
      const record = localFormSession(form.id);
      if (record) sessions[form.id] = record.id;
    }
    setLocal(sessions);
  }, [forms]);

  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {forms.map((form) => {
        const status = progress[form.id];
        const localId = local[form.id];
        const ongoing = status?.active || (localId && localId !== status?.latest?.sessionId);
        return (
          <li key={form.id} className="min-w-0">
            <Link href={`/forms/run?id=${form.id}`} prefetch={false} className="flex h-full flex-col gap-2 rounded-2xl border border-border bg-card p-4 hover:border-primary hover:bg-primary-soft">
              <span className="flex flex-wrap items-center justify-between gap-2 font-heading text-xl">
                {form.id} <ArrowRight size={20} strokeWidth={1.75} aria-hidden className="text-primary" />
              </span>
              <span className="text-sm text-muted-foreground">
                {ongoing ? "Đang làm" : status?.latest ? `Gần nhất: ${Math.round(status.latest.percent)}% đúng` : "Chưa làm"}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
