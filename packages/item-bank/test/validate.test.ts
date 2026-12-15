import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateItems } from "../src/validate.ts";

const fixture = JSON.parse(readFileSync(new URL("./fixtures.meta.json", import.meta.url), "utf8")).items[0];

test("valid meta item passes", () => {
  assert.deepEqual(validateItems([fixture], true), []);
});

test("missing provenance, bad band, leaked content and duplicate ids fail", () => {
  const { license_note, ...noLicense } = fixture;
  assert.ok(validateItems([noLicense], true).some((e) => e.includes("license_note")));
  assert.ok(validateItems([{ ...fixture, band: "D" }], true).length > 0);
  assert.ok(validateItems([{ ...fixture, source_sha256: "xyz" }], true).length > 0);
  assert.ok(validateItems([{ ...fixture, fetched_at: "yesterday" }], true).length > 0);
  assert.ok(validateItems([{ ...fixture, stem: "q" }], true).some((e) => e.includes("leaked")));
  assert.ok(validateItems([fixture, fixture], true).some((e) => e.includes("duplicate")));
});

test("full schema requires content fields", () => {
  assert.ok(validateItems([fixture]).some((e) => e.includes("stem")));
  const full = { ...fixture, stem: "prompt", options: ["a", "b", "c"], answer_index: 1 };
  assert.deepEqual(validateItems([full]), []);
  assert.deepEqual(validateItems([{ ...full, stem: null }]), []);
  assert.ok(validateItems([{ ...full, section: "reading", stem: null }]).length > 0);
});

test("only an item with crop paths can have an empty string stem", () => {
  const full = { ...fixture, stem: "", options: ["A", "B", "C"], answer_index: 1 };
  assert.ok(validateItems([full]).length > 0);
  assert.ok(validateItems([{ ...full, image_paths: [] }]).length > 0);
  assert.ok(validateItems([{ ...full, image_paths: ["data/pages/0123456789ab/p001.png"] }]).length > 0);
  const image = { ...full, image_paths: ["data/pages/0123456789ab/crops/q1.png"] };
  assert.deepEqual(validateItems([image]), []);
  const { stem, options, answer_index, ...meta } = image;
  assert.deepEqual(validateItems([meta], true), []);
});
