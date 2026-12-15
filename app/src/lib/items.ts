// Manifest item helpers shared by the seed script and the server.
import type { BankItem, Section } from "@tocfl-cat/cat-engine";

/** A manifest item (packages/item-bank/item.schema.json). */
export interface Item {
  id: string;
  exam_id: string;
  band: "A" | "B" | "C";
  level: number;
  section: Section;
  part: string;
  stem: string | null;
  options: string[];
  answer_index: number;
  image_paths?: string[];
  audio_path?: string | null;
  transcript?: string | null;
  tags: string[];
  irt?: { a: number; b: number; c: number };
  verified: boolean;
  notes?: string | null;
  [k: string]: unknown;
}

function note(item: Item, key: string): string | null {
  const m = (item.notes ?? "").match(new RegExp(`(?:^|;)\\s*${key}=([^;]+)`));
  return m ? m[1].trim() : null;
}

/** Shared dialogue/passage audio for the item, if any (notes: `context_audio=data/audio/...`). */
export const contextAudio = (item: Item) => note(item, "context_audio");

/**
 * Testlet id. Paper exams: `group=` note, scoped by exam. Bank files (one passage/dialogue per file):
 * the whole file is a group when it has more than one item in that section.
 */
export function groupIds(items: Item[]): Map<string, string | null> {
  const count = new Map<string, number>();
  for (const it of items) count.set(`${it.exam_id}|${it.section}`, (count.get(`${it.exam_id}|${it.section}`) ?? 0) + 1);
  return new Map(
    items.map((it) => {
      const g = note(it, "group");
      if (g) return [it.id, `${it.exam_id}:${g}`];
      if (it.exam_id.startsWith("bank-") && (count.get(`${it.exam_id}|${it.section}`) ?? 0) > 1) return [it.id, it.exam_id];
      return [it.id, null];
    }),
  );
}

/** Same cold-start rule as ADR 0003 when the pipeline left irt out. */
export function toBankItem(item: Item, groupId: string | null): BankItem {
  const irt = item.irt ?? { a: 1, b: [-2, -1.2, -0.4, 0.4, 1.2, 2][item.level - 1] ?? 0, c: 0.25 };
  return { id: item.id, irt, section: item.section, tags: item.tags, ...(groupId ? { group_id: groupId } : {}) };
}
