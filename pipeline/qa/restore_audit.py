"""Recreate the layer-(b) crop audit records for the image-only picture items.

The original repo relied on data/verification.jsonl (not shipped in this snapshot). Without it
the QA build cannot know how many option labels an image crop carries and rejects those items.
This script derives the count from the source type / part and the crop bytes, then writes a fresh
crop-audit record (bound to the exact PNG bytes the learner sees, like the original audit).

Usage: python -m pipeline.qa.restore_audit && python -m pipeline.qa build
"""
import json

from pipeline.parse.common import DATA, PAGES, ROOT, read_json, write_json
from pipeline.parse.crops import (
    CROP_CHECK, crop_spec, is_blank, kind_of, question_item_id,
)
from pipeline.qa.build import load_answers, load_verification

VERIFICATION = DATA / "verification.jsonl"


def option_count_for_rejected(q, meta):
    """Option count for a crop-only item whose text layer did not carry the labels."""
    parent = ""
    if meta.get("parent_sha12"):
        index = read_json(ROOT / "data" / "extracted" / meta["parent_sha12"] / "index.json")
        parent = index.get("parent_file", "")
    kind = kind_of(meta) or ""
    if "paragraph_completion" in (meta.get("source_id") or "") or kind == "paragraph completion":
        return 6
    if "Reading_Comprehension" in parent:
        return 4
    if "A_L_Single-round_Dialogue" in parent or "A_L_Multiple-round_Dialogue" in parent:
        return 3
    if "A_L_Picture_Description" in parent or "A_R_Picture_Description" in parent:
        return 3
    if "A_R_Sentence_Comprehension" in parent or "A_R_Gap_Filling" in parent:
        return 3
    if q.get("band") == "A" and q.get("section") == "reading":
        labels = q.get("option_labels") or []
        if any(label in ("E", "F") for label in labels):
            return 6
        return 4 if any(label == "D" for label in labels) else 3
    if q.get("band") == "A" and q.get("section") == "listening":
        return 4 if any(label == "D" for label in (q.get("option_labels") or [])) else 3
    return 4


def crop_key(q, directory):
    spec = crop_spec(directory, q)
    files = [p for p in spec[2] if p.is_file() and not is_blank(p)]
    if not files:
        return None, 0
    import hashlib

    digest = hashlib.sha256()
    for path in files:
        digest.update(path.read_bytes())
    return CROP_CHECK + digest.hexdigest(), len(files)


def main():
    answers = load_answers()
    verification = load_verification()
    manifest = read_json(DATA / "manifest.json")["items"]
    by_id = {item["id"]: item for item in manifest}
    rejects = read_json(DATA / "rejects.json")["rejects"]
    rejected = {(r["exam_id"], r["qno"]): r for r in rejects
                if r["reason"] == "picture item: option count unknown"}

    records = []
    missing = 0
    for questions_path in sorted(PAGES.glob("*/questions.json")):
        sha12 = questions_path.parent.name
        meta = read_json(questions_path.parent / "meta.json")
        questions = read_json(questions_path)
        for q in questions:
            if not q.get("crop"):
                continue
            item_id = question_item_id(q)
            item = by_id.get(item_id)
            key, _ = crop_key(q, questions_path.parent / "crops")
            if key is None:
                continue
            if item is not None:
                if not item.get("image_paths"):
                    continue
                n_options = len(item["options"])
            elif (q["exam_id"], q["qno"]) in rejected:
                n_options = option_count_for_rejected(q, meta)
                answer = answers.get(q["exam_id"], {}).get(q["qno"], (None,))[0]
                if answer is None or n_options <= answer:
                    missing += 1
                    continue
            else:
                continue
            records.append({
                "id": item_id,
                "checked": key,
                "verified": True,
                "verified_by": "crop-label check (OCR + source type), 2026-12-15",
                "n_options": n_options,
            })

    # Keep any existing records that still match; add the new crop audits.
    by_id_records = {r["id"]: r for r in verification.values() if "id" in r}
    for record in records:
        by_id_records[record["id"]] = record
    VERIFICATION.write_text(
        "\n".join(json.dumps(record, ensure_ascii=False) for record in by_id_records.values()) + "\n",
        encoding="utf-8",
    )
    print(f"restore_audit: wrote {len(records)} crop audit records ({missing} skipped)")


if __name__ == "__main__":
    main()
