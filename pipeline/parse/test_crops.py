import pymupdf
import pytest

from pipeline.parse import blocks, crops, questions


@pytest.mark.parametrize("reason", [
    "page 1 OCR mean confidence 40.0 below 80",
    "needs OCR",
    "page [1, 2] has no text layer (needs OCR): stem/passage may be incomplete",
    "option labels not sequential: ABAD",
    "unexpected option count 5",
    "shared option pool (paragraph completion); passage boundary is heuristic",
    "drawn blank spans several text pieces; position uncertain",
    "drawn line partly under text; blank position uncertain",
])
def test_needs_crop_for_text_layout_uncertainty(reason):
    q = {"parse_status": "uncertain", "reasons": [reason]}
    assert crops.needs_crop(q)
    assert not crops.needs_crop(dict(q, reasons=[reason, "duplicate question number"]))


@pytest.mark.parametrize(("stem", "options", "source", "kind", "issue"), [
    ("No blank", ["a", "b", "c"], "ocr", "gap filling", "gap blank position unavailable in OCR"),
    ("No blank", ["a", "b", "c"], "text", "gap filling", "gap blank position lost in text layer"),
    ("Question", ["a", "b", "c"], "text", "reading comprehension", "passage missing (not in text layer)"),
    ("Question", ["a", "", "c"], "text", None, "options count/empty (3)"),
    ("Question", ["a", "b"], "text", None, "options count/empty (2)"),
    ("", ["a", "b", "c"], "text", None, "empty stem"),
])
def test_needs_crop_for_text_candidate_issue(stem, options, source, kind, issue):
    q = {"parse_status": "ok", "band": "A", "section": "reading",
         "stem": stem, "options": options, "text_source": source}
    assert crops.text_candidate(q, kind, None, {})[2] == issue
    assert crops.needs_crop(q, issue)


def test_synthetic_pdf_question_spans(tmp_path, monkeypatch):
    pdf = tmp_path / "synthetic.pdf"
    with pymupdf.open() as doc:
        page = doc.new_page(width=300, height=400)
        page.insert_text((40, 100), "1. First question")
        page.insert_text((40, 250), "2. Second question")
        doc.save(pdf)

    heights = {}
    lines = questions.doc_lines(pdf, page_heights=heights)
    qs, _ = blocks.parse_booklet(lines, page_heights=heights)
    first, second = [q["crop"] for q in qs]
    assert first["page"] == second["page"] == 1
    assert first["y0"] == lines[0]["y"]
    assert 100 < first["y1"] < second["y0"] == lines[1]["y"]
    assert second["y1"] == 400

    key = "0123456789ab"
    crops.write_json(tmp_path / key / "questions.json", qs)
    monkeypatch.setattr(crops, "DATA", tmp_path)
    monkeypatch.setattr(crops, "PAGES", tmp_path)
    monkeypatch.setattr(crops, "pdf_inputs", lambda _: [{"key": key, "path": pdf}])
    assert crops.run() == (2, 0)
    assert (tmp_path / key / "crops" / "q1.png").read_bytes().startswith(b"\x89PNG")
    assert crops.run() == (0, 2)
    qs[0]["crop"]["y1"] -= 10
    crops.write_json(tmp_path / key / "questions.json", qs)
    assert crops.run() == (1, 1)


@pytest.mark.parametrize("has_blank_page", [False, True])
def test_single_question_bank_crop_covers_all_pages(tmp_path, has_blank_page):
    pdf = tmp_path / "bank-single.pdf"
    with pymupdf.open() as doc:
        page = doc.new_page(width=300, height=400)
        page.insert_text((40, 100), "1. Question")
        page.insert_text((40, 180), "Example")
        page.draw_rect(pymupdf.Rect(40, 330, 100, 380), fill=(0, 0, 0))
        if has_blank_page:
            doc.new_page(width=300, height=500)
        doc.save(pdf)

    heights = {}
    lines = questions.doc_lines(pdf, page_heights=heights)
    qs, _ = blocks.parse_booklet(lines, single_item=True, page_heights=heights)

    assert [q["qno"] for q in qs] == [1]
    first = {"page": 1, "y0": 0, "y1": 400}
    if has_blank_page:
        assert qs[0]["crop"] == [first, {"page": 2, "y0": 0, "y1": 500}]
    else:
        assert qs[0]["crop"] == first


@pytest.mark.parametrize("third_page", [2, 3])
def test_bank_testlet_crop_uses_context_and_own_question(tmp_path, third_page):
    pdf = tmp_path / "bank-testlet.pdf"
    with pymupdf.open() as doc:
        for _ in range(4):
            doc.new_page(width=300, height=400)
        doc[0].insert_text((40, 100), "Shared notice")
        doc[1].insert_text((40, 60), "Notice continued")
        doc[1].insert_text((40, 100), "1. First question")
        doc[1].insert_text((40, 180), "2. Second question")
        doc[third_page - 1].insert_text((40, 250), "(A) a (B) b (C) c")
        doc[third_page - 1].insert_text((40, 320), "3. Third question")
        doc[3].insert_text((40, 300), "Last question continued")
        doc.save(pdf)

    heights = {}
    lines = questions.doc_lines(pdf, page_heights=heights)
    qs, _ = blocks.parse_booklet(lines, single_item=True, page_heights=heights)
    assert [q["qno"] for q in qs] == [1, 2, 3]
    first, second, third = [next(line["y"] for line in lines if line["text"].startswith(f"{n}."))
                            for n in range(1, 4)]
    context = [{"page": 1, "y0": 0, "y1": 400}, {"page": 2, "y0": 0, "y1": first}]
    second_span = [{"page": 2, "y0": second, "y1": third - 0.5}]
    if third_page == 3:
        second_span = [{"page": 2, "y0": second, "y1": 400}, {"page": 3, "y0": 0, "y1": third - 0.5}]
    last_span = [{"page": page, "y0": 0, "y1": 400} for page in range(third_page, 5)]
    last_span[0]["y0"] = third
    assert qs[0]["crop"] == [context[0], {"page": 2, "y0": 0, "y1": second - 0.5}]
    assert qs[1]["crop"] == context + second_span
    assert qs[2]["crop"] == context + last_span


@pytest.mark.parametrize("numbered_notice", [False, True])
def test_bank_testlet_with_unreliable_numbers_crops_whole_document(tmp_path, numbered_notice):
    pdf = tmp_path / "bank-ambiguous.pdf"
    with pymupdf.open() as doc:
        page = doc.new_page(width=300, height=400)
        if numbered_notice:
            page.insert_text((40, 100), "1. First rule in notice")
            page.insert_text((40, 200), "2. Second rule in notice")
            page = doc.new_page(width=300, height=500)
            page.insert_text((40, 100), "1. First question")
            page.insert_text((40, 200), "2. Second question")
        else:
            page.insert_text((40, 100), "(A) a (B) b (C) c")
            page = doc.new_page(width=300, height=500)
            page.insert_text((40, 100), "Passage with (1) and (2).")
        doc.save(pdf)

    heights = {}
    lines = questions.doc_lines(pdf, page_heights=heights)
    qs, _ = blocks.parse_booklet(lines, single_item=True, page_heights=heights)

    assert [q["qno"] for q in qs] == [1, 2]
    assert [q["crop"] for q in qs] == [
        [{"page": 1, "y0": 0, "y1": 400}, {"page": 2, "y0": 0, "y1": 500}],
    ] * 2


def test_crop_step_renders_ocr_candidates_even_with_ok_parse(tmp_path, monkeypatch):
    pdf = tmp_path / "synthetic.pdf"
    with pymupdf.open() as doc:
        page = doc.new_page()
        page.insert_text((40, 100), "Source page")
        doc.save(pdf)
    directory = tmp_path / "data" / "pages" / "sample"
    q = {"qno": 1, "exam_id": "example", "section": "reading", "band": "B", "parse_status": "ok",
         "stem": "Question", "options": ["a", "b", "c"], "crop": {"page": 1, "y0": 50, "y1": 180}}
    crops.write_json(directory / "questions.json", [
        dict(q, text_source="ocr"), dict(q, qno=2, text_source="text"),
        dict(q, qno=3, text_source="text", options=["a", "", "c"]),
    ])
    monkeypatch.setattr(crops, "DATA", tmp_path / "data")
    monkeypatch.setattr(crops, "PAGES", directory.parent)
    monkeypatch.setattr(crops, "pdf_inputs", lambda _: [{"key": directory.name, "path": pdf}])
    assert not crops.needs_crop(dict(q, text_source="ocr"), ocr_verified=True)
    assert crops.run() == (2, 0)
    assert sorted(p.name for p in (directory / "crops").glob("*.png")) == ["q1.png", "q3.png"]


def test_group_context_spans_earlier_page():
    lines = [
        {"page": 1, "x": 40, "y": 60, "text": "（一）"},
        {"page": 2, "x": 40, "y": 100, "text": "1. First"},
        {"page": 2, "x": 40, "y": 200, "text": "2. Second"},
        {"page": 2, "x": 40, "y": 300, "text": "第二部分"},
    ]
    qs, _ = blocks.parse_booklet(lines, page_heights={1: 400, 2: 400})
    context = [{"page": 1, "y0": 60, "y1": 400}, {"page": 2, "y0": 0, "y1": 100}]
    assert qs[0]["crop"] == [context[0], {"page": 2, "y0": 0, "y1": 199.5}]
    assert qs[1]["crop"] == [*context, {"page": 2, "y0": 200, "y1": 299.5}]


def test_shared_pool_crop_covers_options_before_a_passage_on_next_page():
    lines = [
        {"page": 1, "x": 40, "y": 100, "text": "(A) a (B) b (C) c"},
        {"page": 2, "x": 40, "y": 50, "text": "Passage with (1) and (2)."},
        {"page": 2, "x": 40, "y": 300, "text": "第二部分"},
    ]
    qs, _ = blocks.parse_booklet(lines, page_heights={1: 400, 2: 400})
    assert [q["qno"] for q in qs] == [1, 2]
    for q in qs:
        assert crops.needs_crop(q)
        assert q["crop"] == [{"page": 1, "y0": 100, "y1": 400},
                             {"page": 2, "y0": 0, "y1": 299.5}]


def test_is_blank_detects_white_strip(tmp_path):
    import pymupdf
    from pipeline.parse.crops import is_blank
    doc = pymupdf.open()
    page = doc.new_page(width=200, height=100)
    page.insert_text((20, 30), "A")
    white, text = tmp_path / "w.png", tmp_path / "t.png"
    page.get_pixmap(clip=pymupdf.Rect(0, 60, 200, 100)).save(white)
    page.get_pixmap(clip=pymupdf.Rect(0, 0, 200, 50)).save(text)
    assert is_blank(white) and not is_blank(text)


def test_trimmed_drops_only_white_rows():
    import pymupdf
    from pipeline.parse.crops import DPI, dark_rows, trimmed
    doc = pymupdf.open()
    page = doc.new_page(width=200, height=400)
    page.insert_text((20, 200), "A", fontsize=20)
    clip = pymupdf.Rect(0, 0, 200, 400)
    small = trimmed(page, clip)
    assert 150 < small.y0 < 190 and 195 < small.y1 < 230
    assert dark_rows(page.get_pixmap(clip=small, dpi=DPI)) is not None
    blank = pymupdf.Rect(0, 300, 200, 400)
    assert trimmed(page, blank) == blank
