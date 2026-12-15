"use client";

import { Play } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { PLAY_LIMIT, type AudioPosition } from "@/lib/store";

/** The full sequence counts as one play. */
export function AudioPlayer({ srcs, exam = false, position, onComplete }: { position?: AudioPosition; srcs: string[]; exam?: boolean; onComplete?: () => void }) {
  const els = useRef<(HTMLAudioElement | null)[]>([]);
  const [plays, setPlays] = useState(position?.ended ? PLAY_LIMIT : 0);
  const start = position?.index ?? 0;
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);

  if (!srcs.length) return <p className="text-sm text-muted-foreground">Câu này chưa có bản ghi âm.</p>;

  function failed() {
    setError(true);
    setPlays(0);
    setPlaying(false);
  }

  async function play() {
    const first = els.current[start];
    if (!first) return;
    setError(false);
    setPlaying(true);
    try {
      first.currentTime = position?.seconds ?? 0;
      await first.play();
    } catch {
      failed();
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-muted p-3">
      {srcs.map((src, i) => (
        <audio
          key={src}
          ref={(el) => { els.current[i] = el; }}
          src={src}
          preload="auto"
          autoPlay={exam && i === start && !position?.ended}
          onLoadedMetadata={event => {
            if (i === start && position?.seconds && !position.ended) event.currentTarget.currentTime = position.seconds;
          }}
          onPlay={() => { if (i === start) { setPlaying(true); setPlays(n => n + 1); } }}
          onError={failed}
          onEnded={() => {
            const next = els.current[i + 1];
            if (next) {
              next.currentTime = 0;
              next.play().catch(failed);
            } else {
              setPlaying(false);
              onComplete?.();
            }
          }}
        />
      ))}
      <Button variant="outline" onClick={play} disabled={playing || plays >= PLAY_LIMIT}>
        <Play size={20} strokeWidth={1.75} aria-hidden /> {playing ? "Đang phát…" : exam && plays >= PLAY_LIMIT ? "Đã nghe" : "Nghe câu hỏi"}
      </Button>
      {!exam && <span role="status" className="text-sm text-muted-foreground">Còn {Math.max(0, PLAY_LIMIT - plays)} lượt nghe</span>}
      {error && <p role="alert" className="w-full text-sm text-destructive">Không phát được bản ghi âm. Nhấn nghe để thử lại.</p>}
    </div>
  );
}
