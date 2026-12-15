import hashlib
import json
from collections import Counter

import pytest

from . import DIFFICULTY_TOLERANCE, assemble, content_key, generate, overlap_stats
from .blueprint import BLUEPRINT


def bank():
    items = []
    for band, sections in BLUEPRINT.items():
        for section, quotas in sections.items():
            for part, quota in enumerate(quotas, 1):
                group = f"{band}-{section}-{part}-testlet"
                for n in range(1, max(60, quota * 6) + 1):
                    item_id = f"{band}-{section}-{part}-q{n}"
                    items.append({
                        "id": item_id, "exam_id": group, "band": band, "section": section,
                        "part": str(part), "stem": item_id, "options": ["A", "B", "C", "D"],
                        "notes": "tags_by: rule; group=file" if n in (2, 10) else "",
                        "verified": n % 2 == 0, "irt": {"b": (n % 11 - 5) / 5},
                    })
    return items


def test_generate_full_forms(tmp_path):
    items = bank()
    path = tmp_path / "manifest.json"
    path.write_text(json.dumps({"items": items}), encoding="utf-8")
    # shortcut: 10 forms/band keeps the test fast; the real 80/band run is checked by the CLI stats
    result = generate(path, count=10)
    assert result == generate(path, count=10)
    assert result["generated_from"] == hashlib.sha256(path.read_bytes()).hexdigest()
    forms = result["forms"]
    assert Counter(form["band"] for form in forms) == {"A": 10, "B": 10, "C": 10}
    assert len({form["id"] for form in forms}) == 30
    assert len({tuple(frozenset(ids) for ids in form["sections"].values()) for form in forms}) == 30

    by_id = {item["id"]: item for item in items}
    testlets = {item["id"].rsplit("-q", 1)[0] for item in items if item["notes"]}
    used_testlets = set()
    for form in forms:
        combined = form["sections"]["listening"] + form["sections"]["reading"]
        assert len(combined) == len(set(combined)) == 100
        assert len({content_key(by_id[item_id]) for item_id in combined}) == 100
        for section, ids in form["sections"].items():
            quotas = BLUEPRINT[form["band"]][section]
            assert len(ids) == 50
            assert [int(by_id[item_id]["part"]) for item_id in ids] == [
                part for part, quota in enumerate(quotas, 1) for _ in range(quota)
            ]
            assert form["shortfall"][section] == {}
            target = result["stats"][form["band"]][section]["bank_mean_b"]
            assert abs(form["mean_b"][section] - target) <= DIFFICULTY_TOLERANCE
            for group in testlets:
                first, last = f"{group}-q2", f"{group}-q10"
                if first in ids or last in ids:
                    assert ids[ids.index(first) + 1] == last
                    used_testlets.add(group)
    assert used_testlets == testlets


def test_shortfall_uses_next_part_and_skips_unknown(caplog):
    items = [item for item in bank() if not (
        item["band"] == "A" and item["section"] == "listening" and item["part"] == "1"
    )]
    example = next(item for item in items if item["band"] == "A" and item["section"] == "listening")
    items.append({**example, "id": "unknown", "part": "other"})
    for item in items:
        if item["band"] == "A" and item["section"] == "listening" and item["part"] == "3":
            item["part"] = "dialogue"
    forms, stats = assemble(items, count=2)
    form = forms[0]
    assert form["shortfall"]["listening"] == {"1": 12}
    assert stats["A"]["listening"]["shortfalls"] == {"1": 24}
    assert Counter(item_id.rsplit("-", 2)[1] for item_id in form["sections"]["listening"]) == {
        "2": 27, "3": 13, "4": 10,
    }
    assert "unknown part" in caplog.text


def test_each_shortfall_prefers_its_own_next_part():
    items = [item for item in bank() if not (
        item["band"] == "A" and item["section"] == "reading" and item["part"] in ("2", "4")
    )]
    for item in items:
        if item["band"] == "A" and item["section"] == "reading":
            item["notes"] = ""
    forms, _ = assemble(items, count=2)
    form = forms[0]
    assert form["shortfall"]["reading"] == {"2": 15, "4": 7}
    assert Counter(item_id.rsplit("-", 2)[1] for item_id in form["sections"]["reading"]) == {
        "1": 15, "3": 23, "5": 12,
    }


def test_content_keys_and_oversize_testlet():
    items = bank()
    for item in items:
        if item["band"] == "A" and item["section"] == "reading" and item["part"] == "5":
            if int(item["id"].rsplit("-q", 1)[1]) <= 8:
                item["notes"] = "group=oversize"
    first = next(item for item in items if item["id"] == "A-listening-1-q1")
    second = next(item for item in items if item["id"] == "A-listening-1-q3")
    first["stem"], second["stem"] = "Ｆｏｏ\tbar", "foo bar"
    assert content_key(first) == content_key(second)
    forms, _ = assemble(items, count=5)
    for form in forms[:5]:
        assert not {first["id"], second["id"]} <= set(form["sections"]["listening"])
        assert not any(f"A-reading-5-q{n}" in form["sections"]["reading"] for n in range(1, 9))


def test_pairwise_overlap_uses_every_pair():
    result = overlap_stats([range(50), range(35, 85), range(60, 110)])
    assert result == {"max": 0.5, "mean": pytest.approx((0.3 + 0 + 0.5) / 3)}


def test_crop_items_with_bare_labels_are_distinct():
    a = {"stem": "", "options": ["A", "B", "C"], "image_paths": ["data/pages/0123456789ab/crops/q1.png"]}
    b = dict(a, image_paths=["data/pages/0123456789ab/crops/q2.png"])
    assert content_key(a) != content_key(b)
