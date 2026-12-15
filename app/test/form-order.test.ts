import assert from "node:assert/strict";
import { test } from "node:test";
import { answer, startSession, type BankItem } from "@tocfl-cat/cat-engine";
import { fixedOrder, nextFixedItem, rawFormScores, type FixedForm } from "../src/lib/form-order.ts";

test("fixed forms preserve each section's order and resume at the reading boundary", () => {
  const bank: BankItem[] = (["reading", "listening"] as const).flatMap((section) =>
    Array.from({ length: 50 }, (_, n) => ({ id: `${section}-${n}`, section, irt: { a: 1, b: 0, c: 0.25 }, tags: [] })),
  );
  const form: FixedForm = {
    id: "A-01",
    band: "A",
    sections: {
      reading: bank.slice(0, 50).map((item) => item.id).reverse(),
      listening: bank.slice(50).map((item) => item.id).reverse(),
    },
  };
  const byId = new Map(bank.map((item) => [item.id, item]));
  const ordered = fixedOrder(form, byId);
  assert.ok(ordered);
  let state = startSession(ordered);
  for (const id of form.sections.listening) {
    assert.equal(nextFixedItem(state)?.id, id);
    state = answer(state, id, true, 1);
  }
  for (const id of form.sections.reading) {
    assert.equal(nextFixedItem(state)?.id, id);
    state = answer(state, id, false, 1);
  }
  assert.equal(nextFixedItem(state), null);
  assert.deepEqual(rawFormScores(state), { listening: 50, reading: 0 });
  form.sections.listening[0] = form.sections.listening[1];
  assert.equal(fixedOrder(form, byId), null);
});

import { reflow } from "../src/lib/display.ts";
test("reflow joins PDF line breaks but keeps paragraphs", () => {
  assert.equal(reflow("爸爸去世後\n什麼也沒留下\n\n13. 問題"), "爸爸去世後什麼也沒留下\n\n13. 問題");
});
