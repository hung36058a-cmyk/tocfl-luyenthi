import assert from "node:assert/strict";
import test from "node:test";
import { reviewIds, savedWords, toggleMark, toggleWord, type StudyBook } from "../src/lib/study-book.ts";

test("saved words deduplicate across exams and preserve manual entries", () => {
  let book: StudyBook = { manual: ["學生"], exams: [] };
  const mark = { itemId: "first", number: 1 };
  for (const id of ["session1", "session2"]) {
    book = toggleMark(book, id, "A-01", mark);
    book = toggleWord(book, "學生", id);
    book = toggleWord(book, "時間", id);
  }
  assert.deepEqual(savedWords(book), ["時間", "學生"]);
  assert.equal(book.exams.length, 2);
  book = toggleWord(book, "時間", "session1");
  assert.ok(savedWords(book).includes("時間"));
  book = toggleWord(book, "時間");
  assert.deepEqual(savedWords(book), ["學生"]);
  book = toggleMark(book, "session1", "A-01", mark);
  assert.equal(book.exams.find(g => g.id === "session1")?.marks.length, 0);
  assert.ok(savedWords(book).includes("學生"));
});

test("marking twice removes the same question and keeps the others ordered", () => {
  let book: StudyBook = { manual: [], exams: [] };
  for (const number of [5, 2, 4, 4]) book = toggleMark(book, "id", "CAT", { itemId: "q" + number, number });
  assert.deepEqual(book.exams[0].marks.map(m => m.number), [2, 5]);
});

test("review only contains saved questions from submitted attempts, regardless of correctness", () => {
  let book: StudyBook = { manual: [], exams: [] };
  const first = { itemId: "first", number: 1 };
  const second = { itemId: "second", number: 2 };
  const submitted = new Set(["old"]);
  book = toggleMark(book, "old", "CAT", first);
  book = toggleMark(book, "new", "A-01", second);
  assert.deepEqual([...reviewIds(book, submitted)], ["first"]);
  book = toggleMark(book, "new", "A-01", first);
  assert.equal(reviewIds(book, submitted).size, 0);
  submitted.add("new");
  assert.deepEqual([...reviewIds(book, submitted)], ["first", "second"]);
  book = toggleMark(book, "new", "A-01", second);
  assert.deepEqual([...reviewIds(book, submitted)], ["first"]);
});
