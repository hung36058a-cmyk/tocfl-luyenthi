import * as React from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("min-w-0 rounded-2xl border border-border bg-card p-5 md:p-6", className)} {...props} />;
}
