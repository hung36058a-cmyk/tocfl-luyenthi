import type { State } from "@tocfl-cat/cat-engine";
import { CAT_COUNT } from "./cat-order.ts";
import { FORM_SECTION_SIZE } from "./form-order.ts";

export function formPosition(answered: number) {
  if (answered >= FORM_SECTION_SIZE * 2) return "Chờ nộp bài";
  return `Câu ${answered + 1}/${FORM_SECTION_SIZE * 2} · ${answered < FORM_SECTION_SIZE ? "Nghe" : "Đọc"}`;
}

export function examPosition(state: State) {
  const answered = state.responses.length;
  if ("form_id" in state.config && state.config.form_id) return formPosition(answered);
  const done = new Set(state.responses.map(r => r.itemId));
  for (const section of ["listening", "reading"] as const) {
    const pool = state.bank.filter(item => item.section === section);
    if (pool.filter(item => done.has(item.id)).length < Math.min(CAT_COUNT, pool.length)) {
      return `Câu ${answered + 1}/${CAT_COUNT * 2} · ${section === "listening" ? "Nghe" : "Đọc"}`;
    }
  }
  return "Chờ nộp bài";
}

// Tracks before the resume point are newly mounted and no longer report "ended".
export function audioCheckpoint(
  tracks: ReadonlyArray<Pick<HTMLAudioElement, "ended" | "currentTime">>,
  previous?: { index: number; seconds: number; ended: boolean },
) {
  if (!tracks.length || previous?.ended) return previous;
  const start = previous?.index ?? 0;
  const index = tracks.findIndex((track, i) => i >= start && !track.ended);
  if (index === -1) return { index: tracks.length - 1, seconds: 0, ended: true };
  const floor = previous && index === previous.index ? previous.seconds : 0;
  return { index, seconds: Math.max(floor, tracks[index].currentTime), ended: false };
}
