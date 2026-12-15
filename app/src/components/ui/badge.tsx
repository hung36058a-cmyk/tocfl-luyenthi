import * as React from "react";
import { cn } from "@/lib/utils";

export function Badge({ className, ...props }: React.ComponentProps<"span">) {
  return <span className={cn("inline-flex items-center rounded-full bg-muted px-3 py-1 text-sm font-semibold text-muted-foreground", className)} {...props} />;
}

export function UnverifiedBadge() {
  return (
    <Badge className="border border-border bg-card text-warning" title="Câu hỏi này chưa được kiểm tra lại với đề gốc.">
      Chưa đối chiếu bản gốc
    </Badge>
  );
}
