// FSRS scheduling for the mistake log (sổ lỗi). Pure: the caller passes `now`.
import { createEmptyCard, fsrs, type Card, type Grade } from "ts-fsrs";

/** User-selectable reasons for a mistake. Stored as-is; nothing is generated. */
export const REASONS = ["không biết từ", "ngữ pháp", "nghe không kịp", "đọc sai đề", "đoán"] as const;

/** ts-fsrs Rating values 1..4 (Again, Hard, Good, Easy). */
export const GRADES = [
  { grade: 1, label: "Quên" },
  { grade: 2, label: "Khó" },
  { grade: 3, label: "Được" },
  { grade: 4, label: "Dễ" },
] as const;

const scheduler = fsrs();

export const newCard = (now: Date): Card => createEmptyCard(now);

/** `card` may be a parsed JSON card (dates as strings); ts-fsrs accepts both. */
export function rate(card: Card, grade: Grade, now: Date): Card {
  return scheduler.next(card, now, grade).card;
}
