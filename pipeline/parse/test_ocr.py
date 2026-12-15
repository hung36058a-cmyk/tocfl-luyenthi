import pymupdf
import pytest

from . import blocks, ocr
from .common import read_json


def test_synthetic_scan_writes_text_and_word_confidences(tmp_path):
    if not ocr.available():
        pytest.skip("Tesseract with chi_tra is unavailable")

    pdf = tmp_path / "scan.pdf"
    with pymupdf.open() as source:
        page = source.new_page(width=400, height=140)
        page.insert_text((36, 66), "12345", fontsize=28)
        pixmap = page.get_pixmap(dpi=300)
    with pymupdf.open() as scan:
        page = scan.new_page(width=400, height=140)
        page.insert_image(page.rect, pixmap=pixmap)
        assert not page.get_text().strip()
        scan.save(pdf)

    out = tmp_path / "out"
    result = ocr.ocr_page(pdf, 1, out)
    assert result == read_json(out / "p001.ocr.json")
    assert result["engine"] == "tesseract" and result["lang"] == "chi_tra"
    assert result["dpi"] == 300 and result["psm"] in (6, 4)
    assert result["words"] and 0 <= result["mean_conf"] <= 100
    assert all(0 <= word["conf"] <= 100 for word in result["words"])
    assert "123" in (out / "p001.txt").read_text(encoding="utf-8")  # OCR may misread a digit; text accuracy is checked in layer b
    assert ocr.ocr_page(pdf, 1, out) == result


@pytest.mark.parametrize(("first", "second", "mode"), [(90, 91, 6), (79, 89, 4), (79, 78, 6)])
def test_page_segmentation_retry(monkeypatch, first, second, mode):
    calls = []

    def words(_, psm):
        calls.append(psm)
        return [{"conf": first if psm == 6 else second}]

    monkeypatch.setattr(ocr, "tsv_words", words)
    _, psm, conf = ocr.ocr_png("unused.png")
    assert psm == mode and conf == (first if mode == 6 else second)
    assert calls == ([6] if first >= ocr.LOW_CONF else [6, 4])


def test_ocr_shared_passage_and_picture_options():
    lines = [
        {"page": pno, "x": 50, "y": y, "text": text}
        for pno, texts in [(1, ["Shared passage"]), (2, ["1. Stem", "(A) One", "(B) Two", "(C) Three"])]
        for y, text in enumerate(texts, 1)
    ]
    qs, _ = blocks.parse_booklet(lines, single_item=True, ocr_conf={1: 79})
    assert qs[0]["text_source"] == "ocr" and qs[0]["text_pages"] == [1, 2]
    assert qs[0]["parse_status"] == "uncertain" and "mean confidence" in qs[0]["reasons"][0]

    for line, label in zip(lines[2:], "ABC"):
        line["text"] = f"({label})"
    lines.append({"page": 2, "x": 50, "y": 5, "text": "stray picture text"})
    qs, _ = blocks.parse_booklet(lines, single_item=True, ocr_conf={2: 95})
    assert qs[0]["options"] == ["", "", ""] and qs[0]["parse_status"] == "uncertain"
