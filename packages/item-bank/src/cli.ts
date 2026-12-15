// Usage: node src/cli.ts [path]  (default ../../data/manifest.meta.json); exit 1 on errors.
import { existsSync, readFileSync } from "node:fs";
import { validateItems } from "./validate.ts";

const path = process.argv[2] ?? new URL("../../../data/manifest.meta.json", import.meta.url);
if (!existsSync(path)) {
  // Content-free clone (ADR 0002): nothing to validate. The pipeline regenerates this file locally.
  console.log("no manifest.meta.json — nothing to validate");
  process.exit(0);
}
const { items } = JSON.parse(readFileSync(path, "utf8"));
const errors = validateItems(items, true);
for (const e of errors.slice(0, 50)) console.error("FAIL", e);
console.log(`${items.length} items, ${errors.length} error(s)`);
process.exit(errors.length ? 1 : 0);
