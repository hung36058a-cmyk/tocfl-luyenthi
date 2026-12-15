"use client";

import { useRouter } from "next/navigation";
import { LoadError } from "@/components/ui/page-state";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const router = useRouter();
  return <LoadError message="Chưa tải được trang này." retry={() => { router.refresh(); reset(); }} />;
}
