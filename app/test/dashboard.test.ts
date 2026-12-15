// Unit tests for dashboard aggregations and FSRS scheduling, on synthetic responses (no DB, no exam content).
import { test } from "node:test";
import assert from "node:assert/strict";
import { eap } from "@tocfl-cat/cat-engine";
import { ability, heatmap, replay, tagRows, topGaps, type Resp } from "../src/lib/dashboard.ts";
import type { Item } from "../src/lib/items.ts";
import { newCard, rate } from "../src/lib/review.ts";

function item(id: string, band: "A" | "B" | "C", section: "listening" | "reading", tags: string[], b = 0): Item {
  return { id, exam_id: "SYN", band, level: 3, section, part: "x", stem: "", options: ["", "", "", ""], answer_index: 0, tags, irt: { a: 1, b, c: 0.25 }, verified: true };
}
const items = new Map(
  [
    item("v1", "A", "reading", ["vocab"], -1),
    item("v2", "A", "reading", ["vocab"], 0),
    item("v3", "B", "listening", ["vocab"], 1),
    item("g1", "B", "reading", ["grammar"], -1),
    item("g2", "B", "reading", ["grammar"], 0),
    item("g3", "C", "reading", ["grammar"], 1),
    item("d1", "C", "listening", ["detail"], 0),
  ].map((it) => [it.id, it]),
);
let seq = 0;
const r = (itemId: string, correct: boolean, sessionId = "s1"): Resp => ({ sessionId, seq: seq++, itemId, chosen: correct ? 0 : 1, correct, ms: 1000, createdAt: 0 });

// vocab all right, grammar all wrong, detail only 1 answer.
const resps = [r("v1", true), r("g1", false), r("v2", true), r("g2", false), r("v3", true), r("g3", false), r("d1", true)];

test("per-tag ranking is strong → weak", () => {
  const { tags } = ability(resps, items);
  assert.equal(tags.at(-1)!.tag, "grammar");
  for (let i = 1; i < tags.length; i++) assert.ok(tags[i - 1].theta >= tags[i].theta);
  assert.deepEqual(Object.fromEntries(tags.map((t) => [t.tag, t.n])), { vocab: 3, grammar: 3, detail: 1 });
});

test("top-3 gaps: lowest θ among tags with n ≥ 3 only", () => {
  const gaps = topGaps(ability(resps, items).tags);
  assert.deepEqual(gaps.map((g) => g.tag), ["grammar", "vocab"]); // detail (n=1) excluded
  assert.deepEqual(topGaps(tagRows({ a: { theta: -3, se: 1, n: 2 } })), []); // chưa đủ dữ liệu
  const many = tagRows(Object.fromEntries(["a", "b", "c", "d"].map((t, i) => [t, { theta: i, se: 0.5, n: 5 }])));
  assert.deepEqual(topGaps(many).map((g) => g.tag), ["a", "b", "c"]);
});

test("overall θ uses only the latest answer per item", () => {
  const again = [...resps, r("g1", true, "s2")];
  const a = ability(again, items);
  assert.equal(a.n, 7);
  assert.ok(a.theta > ability(resps, items).theta);
  assert.ok(a.se > 0 && a.se < 1);
});

test("heatmap counts band × section, all answers", () => {
  const cells = heatmap([...resps, r("v1", false, "s2"), r("missing", true)], items);
  const get = (band: string, section: string) => cells.find((c) => c.band === band && c.section === section)!;
  assert.equal(cells.length, 6);
  assert.deepEqual([get("A", "reading").n, get("A", "reading").correct], [3, 2]);
  assert.deepEqual([get("B", "reading").n, get("B", "reading").correct], [2, 0]);
  assert.deepEqual([get("C", "listening").n, get("C", "listening").correct], [1, 1]);
  assert.equal(get("A", "listening").n, 0);
});

test("Δθ replay: before/after chain, sums to final θ, sign follows correctness", () => {
  const rows = replay([...resps].reverse(), items); // order restored by seq
  assert.deepEqual(rows.map((x) => x.itemId), resps.map((x) => x.itemId));
  assert.equal(rows[0].before, eap([]).theta);
  for (let i = 1; i < rows.length; i++) assert.equal(rows[i].before, rows[i - 1].after);
  for (const x of rows) assert.equal(Math.sign(x.delta), x.correct ? 1 : -1);
  const total = rows.reduce((s, x) => s + x.delta, 0);
  const final = eap(resps.map((x) => ({ irt: items.get(x.itemId)!.irt!, correct: x.correct })));
  assert.ok(Math.abs(rows[0].before + total - final.theta) < 1e-9);
  assert.equal(rows[2].b, 0);
});

test("FSRS: one Good review schedules the card into the future", () => {
  const now = new Date("2026-12-09T00:00:00Z");
  const card = newCard(now);
  assert.ok(card.due.getTime() <= now.getTime());
  const next = rate(JSON.parse(JSON.stringify(card)), 3, now); // as stored in the DB
  assert.ok(next.due.getTime() > now.getTime());
  assert.equal(next.reps, 1);
});
