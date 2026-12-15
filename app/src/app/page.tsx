"use client";

import { useEffect, useState } from "react";
import { Overview } from "@/components/overview";
import { Skeleton } from "@/components/ui/page-state";
import { ability, topGaps, type Resp } from "@/lib/dashboard";
import { tagLabel } from "@/lib/display";
import { itemsById, listResponses } from "@/lib/store";

export default function Home() {
  const [weakSkills, setWeakSkills] = useState<string[] | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const responses = (await listResponses()) as Resp[];
      if (!live) return;
      const items = await itemsById(responses.map((response) => response.itemId));
      if (!live) return;
      const progress = ability(responses, items);
      setWeakSkills(topGaps(progress.tags).map((tag) => tagLabel(tag.tag)));
    })().catch(() => { if (live) setWeakSkills([]); });
    return () => { live = false; };
  }, []);

  if (weakSkills === null) return <Skeleton className="min-h-64" label="Đang tải tổng quan…" />;
  return <Overview weakSkills={weakSkills} />;
}
