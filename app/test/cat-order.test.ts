import test from "node:test";
import assert from "node:assert/strict";
import { answer, startSession } from "@tocfl-cat/cat-engine";
import { CAT_COUNT, nextCatItem } from "../src/lib/cat-order.ts";

test("CAT starts with listening, resumes in order and finishes after reading", () => {
  const bank = (["reading", "listening"] as const).flatMap(section =>
    Array.from({ length: 50 }, (_, i) => ({
      id: section + i, section, irt: { a: 1, b: i / 10 - 2.5, c: 0.25 }, tags: [],
    })));
  for (const seed of [1, 17, 2026]) {
    let state = startSession(bank, { seed, maxItems: 2 * CAT_COUNT });
    for (let n = 0; n < 2 * CAT_COUNT; n++) {
      const item = nextCatItem(state)!;
      assert.equal(item.section, n < CAT_COUNT ? "listening" : "reading");
      assert.equal(nextCatItem(JSON.parse(JSON.stringify(state)))?.id, item.id);
      state = answer(state, item.id, n % 3 === 0, 1000);
    }
    assert.equal(nextCatItem(state), null);
  }
});
