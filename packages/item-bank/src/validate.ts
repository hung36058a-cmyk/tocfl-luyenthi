// Validates items against item.schema.json (same schema as pipeline/qa/check.py).
import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";

const addFormats = addFormatsModule as unknown as (ajv: Ajv2020) => Ajv2020;

/** Fields kept out of the repo by ADR 0002; manifest.meta.json must not contain them. */
export const CONTENT_FIELDS = ["stem", "options", "answer_index", "transcript"];

export const itemSchema = JSON.parse(readFileSync(new URL("../item.schema.json", import.meta.url), "utf8"));

export function metaSchema(schema = itemSchema) {
  const s = structuredClone(schema);
  s.required = s.required.filter((r: string) => !CONTENT_FIELDS.includes(r));
  for (const f of CONTENT_FIELDS) delete s.properties[f];
  delete s.if;
  delete s.then;
  delete s.else;
  return s;
}

function compile(schema: object) {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  return ajv.compile(schema);
}

const validateFull = compile(itemSchema);
const validateMeta = compile(metaSchema());

/** Returns error strings; empty = valid. meta=true validates manifest.meta.json-shaped items. */
export function validateItems(items: Array<Record<string, unknown>>, meta = false): string[] {
  const v = meta ? validateMeta : validateFull;
  const errors: string[] = [];
  const ids = new Set<unknown>();
  for (const it of items) {
    if (!v(it as unknown)) for (const e of v.errors ?? []) errors.push(`${it.id}: ${e.instancePath} ${e.message}`);
    if (ids.has(it.id)) errors.push(`${it.id}: duplicate id`);
    ids.add(it.id);
    if (meta) for (const f of CONTENT_FIELDS) if (f in it) errors.push(`${it.id}: content field ${f} leaked`);
  }
  return errors;
}
