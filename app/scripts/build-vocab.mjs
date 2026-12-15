// Adds pinyin (with tone marks) to data/vocab.raw.json and writes data/vocab.json.
// Usage: node app/scripts/build-vocab.mjs
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pinyin } from "pinyin-pro";
import * as OpenCC from "opencc-js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const raw = JSON.parse(await readFile(path.join(ROOT, "data", "vocab.raw.json"), "utf8"));
const t2s = OpenCC.Converter({ from: "tw", to: "cn" });

const words = raw.words.map(([word, meaning]) => {
  let py = "";
  try {
    py = pinyin(t2s(word), { toneType: "symbol", nonZh: "consecutive", type: "string" });
  } catch {
    py = "";
  }
  return [word, py, meaning];
});

const doc = {
  source: "CVDICT (CC BY-SA 4.0) — https://github.com/ph0ngp/CVDICT",
  words,
};
await writeFile(path.join(ROOT, "data", "vocab.json"), JSON.stringify(doc), "utf8");
console.log(`vocab.json: ${words.length} words`);
