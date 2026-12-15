import hashlib

from pipeline.parse.common import read_json
from pipeline.qa.build import irt, meta_view, tags_for
from pipeline.qa.check import SCHEMA, check_items, meta_schema


def make(tmp_path, **kw):
    raw = tmp_path / "data" / "raw" / "abc-x.pdf"
    raw.parent.mkdir(parents=True, exist_ok=True)
    raw.write_bytes(b"pdf")
    audio = tmp_path / "data" / "audio" / "e" / "1.mp3"
    audio.parent.mkdir(parents=True, exist_ok=True)
    audio.write_bytes(b"mp3")
    item = {"id": "e-q1", "exam_id": "e", "source_url": "https://x/y.pdf", "source_file": "data/raw/abc-x.pdf!in/a.pdf",
            "source_sha256": hashlib.sha256(b"pdf").hexdigest(), "fetched_at": "2026-12-08T00:00:00Z",
            "license_note": "test", "source_page": 1, "band": "A", "level": 1, "section": "listening",
            "part": "1", "stem": None, "options": ["a", "b", "c"], "answer_index": 2,
            "audio_path": "data/audio/e/1.mp3", "transcript": "t", "tags": ["detail"],
            "irt": {"a": 1.0, "b": -2.0, "c": 0.3333}, "verified": False}
    item.update(kw)
    return item


def errs(tmp_path, items):
    return check_items(items, read_json(SCHEMA), root=tmp_path)


def test_valid_item_passes(tmp_path):
    assert errs(tmp_path, [make(tmp_path)]) == []


def test_image_paths_and_empty_stem(tmp_path):
    rel = "data/pages/0123456789ab/crops/q1.png"
    item = make(tmp_path, stem="", options=["A", "B", "C"], image_paths=[rel])
    assert any("crop missing" in e for e in errs(tmp_path, [item]))
    png = tmp_path / rel
    png.parent.mkdir(parents=True)
    png.write_bytes(b"test")
    assert errs(tmp_path, [item]) == []
    assert any("schema" in e for e in errs(tmp_path, [dict(item, image_paths=[])]))


def test_failures_detected(tmp_path):
    assert any("answer_index" in e for e in errs(tmp_path, [make(tmp_path, answer_index=3)]))
    assert any("provenance" in e for e in errs(tmp_path, [make(tmp_path, license_note="")]))
    assert any("mismatch" in e for e in errs(tmp_path, [make(tmp_path, source_sha256="0" * 64)]))
    assert any("audio" in e for e in errs(tmp_path, [make(tmp_path, audio_path="data/audio/e/9.mp3")]))
    assert any("schema" in e for e in errs(tmp_path, [make(tmp_path, options=["a", "b"], answer_index=0)]))
    dup = errs(tmp_path, [make(tmp_path), make(tmp_path, id="e-q2")])
    assert any("duplicate stem" in e for e in dup)


def test_meta_view_validates_without_content(tmp_path):
    import jsonschema
    m = meta_view(make(tmp_path))
    assert "stem" not in m and "answer_index" not in m
    jsonschema.validate(m, meta_schema(read_json(SCHEMA)))


def test_irt_cold_start():
    level, p = irt("B", 4, (0.75, 1.0), True)
    assert level == 4 and p == {"a": 1.0, "b": 0.7, "c": 0.25}
    level, p = irt("A", 3, None, False)
    assert level == 1 and p["b"] == -1.6 and p["c"] == 0.3333


def test_tags_rule():
    assert tags_for("B", "reading", 1, None, "") == ["vocab", "grammar"]
    assert tags_for("C", "reading", None, "reading comprehension", "這篇文章主要在說什麼？") == ["main-idea"]
    assert tags_for("A", "listening", 3, None, "") == ["detail"]


def test_restore_blank():
    from pipeline.parse.crops import restore_blank
    assert restore_blank("奇怪的        。") == "奇怪的______。"
    assert restore_blank("a______b") == "a______b"
    assert restore_blank("很大的\n買菜。") is None
