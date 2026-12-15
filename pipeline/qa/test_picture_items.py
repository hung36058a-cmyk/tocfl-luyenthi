import json

import pymupdf

from pipeline.parse.common import write_json
from pipeline.parse.crops import crop_spec
from pipeline.qa import build

KEY = "0123456789ab"


def setup_bank(tmp_path, monkeypatch, questions):
    data = tmp_path / "data"
    pages = data / "pages"
    for name, path in {
        "ROOT": tmp_path, "DATA": data, "PAGES": pages, "MANIFEST": data / "manifest.json",
        "META": data / "manifest.meta.json", "STATS": data / "stats.json",
        "REJECTS": data / "rejects.json", "VERIFICATION": data / "verification.jsonl",
    }.items():
        monkeypatch.setattr(build, name, path)

    write_json(data / "sources.json", [{"url": "https://example.org/test.pdf", "license_note": "test"}])
    monkeypatch.setattr(build, "fetch_log", lambda: {
        f"data/raw/{KEY}-test.pdf": {
            "url": "https://example.org/test.pdf", "sha256": KEY + "0" * 52,
            "fetched_at": "2026-12-09T00:00:00Z",
        },
    })
    monkeypatch.setattr(build, "load_segments", lambda: {})
    out = pages / KEY
    write_json(out / "meta.json", {"collection": "paper"})
    write_json(out / "questions.json", questions)
    answers = {}
    for q in questions:
        answers.setdefault(q["exam_id"], {})[q["qno"]] = 1
    write_json(out / "answers.json", {"answers": answers})
    with pymupdf.open() as doc:
        page = doc.new_page(width=200, height=100)
        page.insert_text((20, 30), "Crop fixture")
        ink = page.get_pixmap().tobytes("png")
        blank = page.get_pixmap(clip=pymupdf.Rect(0, 60, 200, 100)).tobytes("png")
    for q in questions:
        if q.get("crop"):
            index, inputs, files = crop_spec(out / "crops", q)
            write_json(index, inputs)
            for span, file in zip(inputs["spans"], files):
                file.write_bytes(blank if span["page"] > 1 else ink)


def picture(**overrides):
    return {
        "qno": 1, "exam_id": "test-exam", "band": "A", "section": "reading", "part": 3,
        "source_page": 1, "stem": "unreviewed OCR text", "text_source": "ocr", "text_pages": [1],
        "options": [], "option_labels": [], "parse_status": "uncertain",
        "reasons": ["no option labels in text layer (options are probably pictures)",
                    "page 1 OCR mean confidence 40.0 below 80"],
        "crop": {"page": 1, "y0": 20, "y1": 120},
        **overrides,
    }


def test_picture_item_uses_crop_and_option_labels(tmp_path, monkeypatch):
    other = picture(qno=2, parse_status="ok", options=["one", "two", "three", "four"],
                    option_labels=list("ABCD"), reasons=[], crop=None, text_source="text", stem="A ______ B")
    detected = picture(qno=3, option_labels=list("ABC"), text_layer_stem="（請看圖片）",
                       stem="A different question")
    setup_bank(tmp_path, monkeypatch, [picture(), other, detected])
    items, rejects = build.build()
    assert not rejects
    first, _, third = items
    assert first["image_paths"] == [f"data/pages/{KEY}/crops/q1.png"]
    assert first["options"] == ["A", "B", "C", "D"]
    assert first["stem"] == "" and first["irt"]["c"] == 0.25
    assert first["source_file"] == f"data/raw/{KEY}-test.pdf" and first["answer_index"] == 1
    assert "display=image" in first["notes"] and not first["verified"]
    assert third["options"] == ["A", "B", "C"] and third["irt"]["c"] == 0.3333
    assert third["stem"] == "（請看圖片）"


def test_picture_item_rejects_unknown_option_count(tmp_path, monkeypatch):
    setup_bank(tmp_path, monkeypatch, [picture()])
    items, rejects = build.build()
    assert not items
    assert [r["reason"] for r in rejects] == ["picture item: option count unknown"]


def test_other_uncertainty_blocks_image_item(tmp_path, monkeypatch):
    q = picture(option_labels=list("ABC"))
    q["reasons"].append("duplicate question number")
    setup_bank(tmp_path, monkeypatch, [q])
    items, rejects = build.build()
    assert not items
    assert [r["reason"] for r in rejects] == ["parse uncertain"]


def test_crop_audit_is_tied_to_png_bytes(tmp_path, monkeypatch):
    from pipeline.qa import build
    monkeypatch.setattr(build, "ROOT", tmp_path)
    png = tmp_path / "data/pages/0123456789ab/crops/q1.png"
    png.parent.mkdir(parents=True)
    png.write_bytes(b"one")
    item = {"id": "x-q1", "image_paths": ["data/pages/0123456789ab/crops/q1.png"]}
    rec = {"verified": True, "verified_by": "t", "checked": build.crop_audit_key(item)}
    assert build.crop_audit(item, {"x-q1": rec}) is rec
    png.write_bytes(b"two")  # re-rendered crop -> old check no longer counts
    assert build.crop_audit(item, {"x-q1": rec}) is None


def write_verification(*records):
    build.VERIFICATION.write_text("".join(json.dumps(v) + "\n" for v in records), encoding="utf-8")


def test_ocr_mismatch_falls_back_to_crop_and_verified_ocr_stays_text(tmp_path, monkeypatch):
    mismatch = picture(parse_status="ok", reasons=[], part=1, options=["one", "two", "three"],
                       option_labels=list("ABC"), text_layer_stem="Source text layer")
    verified = dict(mismatch, qno=2, stem="Another question with verified text")
    unverified = dict(mismatch, qno=3, stem="Completely separate OCR question")
    setup_bank(tmp_path, monkeypatch, [mismatch, verified, unverified])
    reviews = []
    for q in (mismatch, verified):
        candidate = {
            "id": f"test-exam-q{q['qno']}", "source_file": f"data/raw/{KEY}-test.pdf",
            "source_sha256": KEY + "0" * 52, "source_page": 1, "stem": q["stem"],
            "options": q["options"], "answer_index": 1,
            "notes": f"booklet={KEY}; answer_src={KEY}; text_source=ocr; text_pages=1",
        }
        reviews.append({"id": candidate["id"], "checked": build.ocr_audit_key(candidate),
                        "verified_by": "test", "verified": q is verified})
    write_verification(*reviews)
    items, rejects = build.build()
    assert not rejects
    first, second, third = items
    assert first["image_paths"] == [f"data/pages/{KEY}/crops/q1.png"]
    assert first["options"] == ["A", "B", "C"] and first["stem"] == "Source text layer"
    assert not first["verified"] and not build.is_ocr(first)
    assert second["verified"] and build.is_ocr(second)
    assert "image_paths" not in second and second["options"] == verified["options"]
    assert third["image_paths"] == [f"data/pages/{KEY}/crops/q3.png"] and not third["verified"]
    assert build.read_json(build.STATS)["ocr_cell_review"]["A|reading"]["errors"] == 1


def test_audit_supplies_option_count_for_nonblank_crops(tmp_path, monkeypatch):
    q = picture(crop=[{"page": 2, "y0": 0, "y1": 100}, {"page": 1, "y0": 0, "y1": 100}])
    setup_bank(tmp_path, monkeypatch, [q])
    images = [f"data/pages/{KEY}/crops/q1-2.png"]
    key = build.crop_audit_key({"image_paths": images})
    audit = {"id": "test-exam-q1", "checked": key, "n_options": 3,
             "verified": True, "verified_by": "test"}
    write_verification(dict(audit, checked="stale"))
    items, rejects = build.build()
    assert not items and rejects[0]["reason"] == "picture item: option count unknown"
    write_verification(audit)
    items, rejects = build.build()
    assert not rejects
    assert items[0]["image_paths"] == images and items[0]["options"] == ["A", "B", "C"]
    assert items[0]["verified"] and items[0]["irt"]["c"] == 0.3333


def test_fuzzy_duplicates_prefer_text_then_verified_crops_within_band_section(tmp_path, monkeypatch):
    crop = picture(stem="Where did the stndent go？", options=["school.", "station", "park"],
                   option_labels=list("ABC"))
    text = dict(crop, qno=2, exam_id="paper-exam", part=1, stem="Where did the student go?",
                text_source="text", options=["school", "station", "park"], reasons=[], parse_status="ok")
    audited = dict(crop, qno=3, stem="A library opens every evening", options=["true", "false", "unknown"])
    unaudited = dict(audited, qno=4, exam_id="other-exam", stem="A library opens, each evening.")
    other_band = dict(crop, qno=5, band="B")
    setup_bank(tmp_path, monkeypatch, [crop, unaudited, audited, text, other_band])
    key = build.crop_audit_key({"image_paths": [f"data/pages/{KEY}/crops/q3.png"]})
    write_verification({"id": "test-exam-q3", "checked": key, "verified": True, "verified_by": "test"})
    items, rejects = build.build()
    assert [item["id"] for item in items] == ["paper-exam-q2", "test-exam-q3", "test-exam-q5"]
    assert "image_paths" not in items[0] and items[1]["verified"]
    assert [(r["qno"], r["duplicate_of"]) for r in rejects] == [(1, "paper-exam-q2"), (4, "test-exam-q3")]
    assert all(r["reason"] == "duplicate (fuzzy text match)" for r in rejects)


def test_audit_option_counts_six_pool_and_spoken_options():
    # mirrors the rule in build(): audit 6 -> A–F pool; audit 0 in Band A with key <= C -> 3 spoken options
    def count(n, band, ans):
        if n == 0 and band == "A" and ans <= 2:
            n = 3
        return n if n in (3, 4, 6) else None
    assert count(6, "B", 5) == 6 and count(0, "A", 2) == 3
    assert count(0, "A", 3) is None and count(0, "B", 0) is None


def test_fuzzy_duplicate_skips_same_exam_and_absorbs_once():
    from pipeline.qa.build import fuzzy_duplicate
    passage = "林一正的孩子快要出生了他覺得現在的家太小了" * 3
    kept = [(passage, "paper-q41", "paper"), (passage, "paper-q42", "paper")]
    assert fuzzy_duplicate(passage, kept, "paper") is None  # siblings sharing a passage
    assert fuzzy_duplicate(passage, kept, "bank") == "paper-q41"
    assert fuzzy_duplicate(passage, kept, "bank") == "paper-q42"
    assert fuzzy_duplicate(passage, kept, "bank") is None
