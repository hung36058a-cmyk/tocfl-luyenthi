// Pure aggregations for /dashboard and /history/[id]. No DB access: callers pass responses + items.
import { DEFAULT_CONFIG, eap, estimate, type Estimate } from "@tocfl-cat/cat-engine";
import { toBankItem, type Item } from "./items.ts";
import { bandOf } from "./score.ts";

export interface Resp {
  sessionId: string;
  seq: number;
  itemId: string;
  chosen: number;
  correct: boolean;
  ms: number;
  createdAt: number;
}

/** Tags with fewer answers than this are "chưa đủ dữ liệu" and never count as a gap. */
export const MIN_TAG_N = 3;

/**
 * Overall θ ± SE and per-tag θ (EAP via cat-engine) from `resps` in answer order.
 * Only the latest answer per item counts: the same item answered again in a later session is not new evidence.
 */
export function ability(resps: Resp[], items: Map<string, Item>) {
  const latest = new Map(resps.filter((r) => items.has(r.itemId)).map((r) => [r.itemId, r]));
  const bank = [...items.values()].map((it) => toBankItem(it, null));
  const responses = [...latest.values()].map((r) => ({ itemId: r.itemId, correct: r.correct, ms: r.ms }));
  const est = estimate({ bank, config: DEFAULT_CONFIG, responses });
  return { theta: est.theta, se: est.se, n: responses.length, ...bandOf(est.theta), tags: tagRows(est.perTag) };
}

export type TagRow = Estimate & { tag: string; n: number };

/** Strong → weak. */
export function tagRows(perTag: Record<string, Estimate & { n: number }>): TagRow[] {
  return Object.entries(perTag)
    .map(([tag, e]) => ({ tag, ...e }))
    .sort((x, y) => y.theta - x.theta || x.tag.localeCompare(y.tag));
}

/** Lowest θ among tags with n ≥ MIN_TAG_N (empty = chưa đủ dữ liệu). */
export function topGaps(rows: TagRow[], k = 3): TagRow[] {
  return rows
    .filter((r) => r.n >= MIN_TAG_N)
    .sort((x, y) => x.theta - y.theta || x.tag.localeCompare(y.tag))
    .slice(0, k);
}

export const BANDS = ["A", "B", "C"] as const;
export const SECTIONS = ["listening", "reading"] as const;

export interface Cell {
  band: (typeof BANDS)[number];
  section: (typeof SECTIONS)[number];
  n: number;
  correct: number;
}

/** Raw accuracy per band × section over every answer (repeats included). */
export function heatmap(resps: Resp[], items: Map<string, Item>): Cell[] {
  const cells = BANDS.flatMap((band) => SECTIONS.map((section) => ({ band, section, n: 0, correct: 0 })));
  for (const r of resps) {
    const it = items.get(r.itemId);
    const cell = it && cells.find((c) => c.band === it.band && c.section === it.section);
    if (!cell) continue;
    cell.n++;
    if (r.correct) cell.correct++;
  }
  return cells;
}

/** One session's answers with θ before/after each, recomputed by replaying through EAP with current item params. */
export function replay(resps: Resp[], items: Map<string, Item>) {
  const obs: { irt: ReturnType<typeof toBankItem>["irt"]; correct: boolean }[] = [];
  let before = eap(obs).theta;
  return [...resps]
    .sort((x, y) => x.seq - y.seq)
    .filter((r) => items.has(r.itemId))
    .map((r) => {
      const item = items.get(r.itemId)!;
      const irt = toBankItem(item, null).irt;
      obs.push({ irt, correct: r.correct });
      const after = eap(obs);
      const row = { ...r, item, b: irt.b, before, after: after.theta, se: after.se, delta: after.theta - before };
      before = after.theta;
      return row;
    });
}
