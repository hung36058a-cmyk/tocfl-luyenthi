import { Button } from "./button";
import { Card } from "./card";

export function Skeleton({ label = "Đang tải…", className }: { label?: string; className?: string }) {
  return (
    <Card className={className}>
      <div role="status">
        <span className="sr-only">{label}</span>
        <div aria-hidden className="space-y-4">
          <div className="h-7 w-1/2 rounded-lg bg-muted" />
          <div className="h-4 w-4/5 rounded-lg bg-muted" />
          <div className="h-11 w-full rounded-lg bg-muted" />
        </div>
      </div>
    </Card>
  );
}

export function LoadError({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <Card className="space-y-3">
      <p role="alert" className="text-destructive">{message}</p>
      {retry && <Button variant="outline" onClick={retry}>Thử lại</Button>}
    </Card>
  );
}
