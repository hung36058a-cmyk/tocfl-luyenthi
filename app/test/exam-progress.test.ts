import assert from "node:assert/strict";
import test from "node:test";
import { formPosition } from "../src/lib/exam-progress.ts";

test("progress shows the current question, then switches to reading and submission", () => {
  assert.equal(formPosition(0), "Câu 1/100 · Nghe");
  assert.equal(formPosition(49), "Câu 50/100 · Nghe");
  assert.equal(formPosition(50), "Câu 51/100 · Đọc");
  assert.equal(formPosition(99), "Câu 100/100 · Đọc");
  assert.equal(formPosition(100), "Chờ nộp bài");
});
