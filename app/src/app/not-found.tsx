import Link from "next/link";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <Card className="space-y-4">
      <h1>Không tìm thấy trang</h1>
      <p className="text-muted-foreground">Hãy chọn một đề hoặc lượt làm khác từ trang tổng quan.</p>
      <Link href="/" className={buttonVariants({ variant: "outline" })}>Về tổng quan</Link>
    </Card>
  );
}
