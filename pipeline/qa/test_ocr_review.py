from .build import ocr_audit, ocr_audit_key, ocr_cell_review, ocr_rejection
from .check import check_ocr_items


def test_ocr_review_gate_uses_exact_source_and_current_sample():
    item = {
        "id": "test-1", "band": "B", "section": "reading", "source_file": "test.pdf",
        "source_sha256": "test-sha", "source_page": 2, "stem": "synthetic test prompt",
        "options": ["x", "y", "z"], "answer_index": 0, "verified": False, "verified_by": None,
        "notes": "booklet=test; text_source=ocr; text_pages=1,2",
    }
    sample = [dict(item, id=f"test-{n}") for n in range(1, 12)]
    reviews = {
        candidate["id"]: {
            "id": candidate["id"], "verified": n != 0, "verified_by": "agent:test@2026-12-09",
            "checked": ocr_audit_key(candidate),
        }
        for n, candidate in enumerate(sample[:10])
    }
    cells = ocr_cell_review(sample, reviews)
    assert cells == {"B|reading": {"candidates": 11, "checked": 10, "errors": 1}}
    assert ocr_rejection(sample[0], ocr_audit(sample[0], reviews), cells) == "ocr source mismatch"
    assert ocr_rejection(sample[-1], None, cells) == "ocr not verified (cell error rate 10.00%)"
    verified = dict(sample[1], verified=True, verified_by=reviews[sample[1]["id"]]["verified_by"])
    assert check_ocr_items([verified], reviews, cells) == []
    assert check_ocr_items([dict(verified, stem="changed test prompt")], reviews, cells)
    assert ocr_audit(item, {item["id"]: {"verified": True, "verified_by": "agent:test"}}) is None

    boundary = {"B|reading": {"checked": 20, "errors": 1}}
    assert ocr_rejection(sample[-1], None, boundary) == "ocr not verified (cell error rate 5.00%)"
    assert ocr_rejection(item, ocr_audit(item, reviews), boundary) == "ocr source mismatch"
