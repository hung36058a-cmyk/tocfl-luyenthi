"""QA layer (a): validate data/manifest.json (+ manifest.meta.json). Any failure -> exit 1."""
import json
import sys
from functools import lru_cache

import jsonschema

from pipeline.parse.common import ROOT, read_json, sha256_file

from .build import CONTENT_FIELDS, MANIFEST, META, STATS, content_hash, is_ocr, load_verification, ocr_audit, ocr_rejection

SCHEMA = ROOT / "packages" / "item-bank" / "item.schema.json"
PROVENANCE = ("source_url", "source_file", "source_sha256", "fetched_at", "license_note")


def meta_schema(schema):
    """Same schema minus the content fields that ADR 0002 keeps out of the repo."""
    s = json.loads(json.dumps(schema))
    s["required"] = [r for r in s["required"] if r not in CONTENT_FIELDS]
    for f in CONTENT_FIELDS:
        s["properties"].pop(f)
    for k in ("if", "then", "else"):
        s.pop(k)
    return s


@lru_cache(maxsize=None)
def file_sha(rel):
    path = ROOT / rel
    return sha256_file(path) if path.is_file() else None


def check_items(items, schema, root=ROOT, hash_files=True):
    """-> list of error strings."""
    errors, ids, hashes = [], set(), {}
    validator = jsonschema.Draft202012Validator(schema, format_checker=jsonschema.FormatChecker())
    for it in items:
        iid = it.get("id", "?")
        errors += [f"{iid}: schema: {e.message}" for e in validator.iter_errors(it)]
        if iid in ids:
            errors.append(f"{iid}: duplicate id")
        ids.add(iid)
        if isinstance(it.get("options"), list) and isinstance(it.get("answer_index"), int) \
                and it["answer_index"] >= len(it["options"]):
            errors.append(f"{iid}: answer_index out of range")
        missing = [f for f in PROVENANCE if not it.get(f)]
        if missing:
            errors.append(f"{iid}: missing provenance {missing}")
        elif hash_files:
            raw = it["source_file"].split("!", 1)[0]
            got = file_sha(raw) if root == ROOT else (sha256_file(root / raw) if (root / raw).is_file() else None)
            if got != it["source_sha256"]:
                errors.append(f"{iid}: source_sha256 mismatch for {raw} ({got})")
        if "stem" in it and "options" in it:
            h = content_hash(it)
            if h in hashes:
                errors.append(f"{iid}: duplicate stem+options of {hashes[h]}")
            hashes[h] = iid
        if isinstance(it.get("image_paths"), list):
            pages = (root / "data" / "pages").resolve()
            for rel in it["image_paths"]:
                if not isinstance(rel, str):
                    continue  # already reported by schema validation
                try:
                    image = (root / rel).resolve()
                    valid = image.is_relative_to(pages) and image.is_file()
                except (OSError, RuntimeError, ValueError):
                    valid = False
                if not valid:
                    errors.append(f"{iid}: crop missing or outside data/pages ({rel})")
        if it.get("section") == "listening" and not (it.get("audio_path") and (root / it["audio_path"]).is_file()):
            errors.append(f"{iid}: listening audio missing ({it.get('audio_path')})")
    return errors


def check_ocr_items(items, verification, cells):
    errors = []
    for item in items:
        if not is_ocr(item):
            continue
        item_id = item["id"]
        audit = ocr_audit(item, verification)
        expected = (True, audit["verified_by"]) if audit and audit["verified"] else (False, None)
        if (item["verified"], item["verified_by"]) != expected:
            errors.append(f"{item_id}: OCR verification does not match the source review")
        if f"{item['band']}|{item['section']}" not in cells:
            errors.append(f"{item_id}: OCR cell statistics missing")
        elif reason := ocr_rejection(item, audit, cells):
            errors.append(f"{item_id}: {reason}")
    return errors


def main():
    schema = read_json(SCHEMA)
    errors = []
    if not MANIFEST.exists():
        errors.append("data/manifest.json missing (run: python -E -s -m pipeline.qa build)")
    else:
        items = read_json(MANIFEST)["items"]
        errors += check_items(items, schema)
        cells = read_json(STATS).get("ocr_cell_review", {}) if STATS.exists() else {}
        errors += check_ocr_items(items, load_verification(), cells)
        print(f"manifest: {len(items)} items checked")
    if META.exists():
        meta = read_json(META)["items"]
        ms = meta_schema(schema)
        v = jsonschema.Draft202012Validator(ms, format_checker=jsonschema.FormatChecker())
        errors += [f"meta {m.get('id')}: {e.message}" for m in meta for e in v.iter_errors(m)]
        errors += [f"meta {m.get('id')}: content field {f} leaked" for m in meta for f in CONTENT_FIELDS if f in m]
        print(f"manifest.meta: {len(meta)} items checked")
    for e in errors[:50]:
        print("FAIL", e)
    print(f"{len(errors)} error(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
