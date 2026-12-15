import { ChevronDown } from "lucide-react";

export function Details({ label = "Chi tiết kỹ thuật", children }: { label?: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-xl border border-border bg-card">
      <summary className="flex min-h-11 list-none items-center justify-between gap-2 rounded-xl px-4 py-2 text-sm font-semibold hover:bg-muted [&::-webkit-details-marker]:hidden">
        {label}
        <ChevronDown aria-hidden size={20} strokeWidth={1.75} className="shrink-0 group-open:rotate-180" />
      </summary>
      <div className="space-y-2 px-4 pb-4 text-sm text-muted-foreground">{children}</div>
    </details>
  );
}
