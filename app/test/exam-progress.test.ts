import assert from "node:assert/strict";
import test from "node:test";
import { audioCheckpoint, formPosition } from "../src/lib/exam-progress.ts";

test("progress shows the current question, then switches to reading and submission", () => {
  assert.equal(formPosition(0), "Câu 1/100 · Nghe");
  assert.equal(formPosition(49), "Câu 50/100 · Nghe");
  assert.equal(formPosition(50), "Câu 51/100 · Đọc");
  assert.equal(formPosition(99), "Câu 100/100 · Đọc");
  assert.equal(formPosition(100), "Chờ nộp bài");
});

test("pausing twice during the question skips the completed dialogue, even before metadata loads", () => {
  const fresh = { ended: false, currentTime: 0 };
  const done = { ended: true, currentTime: 14 };
  const saved = audioCheckpoint([done, { ended: false, currentTime: 2.5 }]);
  assert.deepEqual(saved, { index: 1, seconds: 2.5, ended: false });
  assert.deepEqual(audioCheckpoint([fresh, fresh], saved), saved);
  assert.equal(audioCheckpoint([fresh, { ended: false, currentTime: 3 }], saved)?.seconds, 3);
  assert.equal(audioCheckpoint([fresh, done], saved)?.ended, true);
});
