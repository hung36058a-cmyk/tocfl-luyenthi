"use client";

import Link from "next/link";
import { ArrowRight, Circle, CircleCheck, CirclePause } from "lucide-react";
import { localFormSession, type FormStatus } from "@/lib/store";
import { formPosition } from "@/lib/exam-progress";

export function FormGrid({ forms, progress }: {
  forms: { id: string }[];
  progress: Record<string, FormStatus>;
}) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {forms.map(({ id }) => {
        const status = progress[id];
        const local = localFormSession(id);
        const answered = local && local.id !== status?.latest?.sessionId
          ? local.state.responses.length : status?.answered;
        const active = answered !== undefined;
        const latest = status?.latest;
        const Icon = active ? CirclePause : latest ? CircleCheck : Circle;
        return (
          <li key={id} className="min-w-0">
            <Link href={`/forms/run?id=${id}`} prefetch={false}
              className={`flex h-full flex-col gap-2 rounded-2xl border p-3 hover:border-primary sm:p-4 ${
                active ? "border-warning/60 bg-warning/10" : "border-border bg-card hover:bg-primary-soft"
              }`}>
              <span className="flex items-center justify-between font-heading text-xl">
                {id} <ArrowRight size={18} aria-hidden className="text-primary" />
              </span>
              <span className={`flex items-center gap-1.5 text-sm ${active ? "font-semibold text-warning" : latest ? "text-success" : "text-muted-foreground"}`}>
                <Icon size={16} aria-hidden />{active ? "Đang làm" : latest ? "Đã nộp" : "Chưa làm"}
              </span>
              {active ? <span className="text-sm font-medium tabular-nums">{formPosition(answered)}</span>
                : latest && <span className="text-sm">Gần nhất {Math.round(latest.percent)}% đúng</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
