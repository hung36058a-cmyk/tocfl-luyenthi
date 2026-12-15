"""Tests for parse helpers. All inputs are synthetic (made up here), never exam content."""
import zipfile

import pymupdf
import pytest

from pipeline.parse import audio, blocks, extract


def L(text, x=90, y=0, page=1):
    return {"page": page, "x": x, "y": y, "text": text}


def rows(texts, x=90, y0=100, step=20, page=1):
    return [L(t, x, y0 + i * step, page) for i, t in enumerate(texts)]


def test_safe_entry():
    assert extract.is_safe_entry("dir/a.pdf")
    for bad in ("../x", "a/../../x", "/etc/x", "C:\\x", "\\\\host\\x", "a\\..\\..\\x", ""):
        assert not extract.is_safe_entry(bad), bad


def test_archive_type_by_magic(tmp_path):
    z = tmp_path / "fake.rar"
    with zipfile.ZipFile(z, "w") as f:
        f.writestr("a.txt", "x")
    assert extract.archive_type(z) == "zip"
    r = tmp_path / "r.rar"
    r.write_bytes(b"Rar!\x1a\x07\x01\x00rest")
    assert extract.archive_type(r) == "rar"
    (tmp_path / "n.rar").write_bytes(b"hello")
    assert extract.archive_type(tmp_path / "n.rar") is None


def test_single_column_question_with_group_passage():
    lines = [L("第二部分", x=260, y=50)] + [L("（一）", y=70)] + rows(
        ["Alpha beta gamma passage line one", "passage line two",
         "1. What is alpha?", "（A）one", "（B）two", "（C）three", "（D）four"], y0=100)
    qs, groups = blocks.parse_booklet(lines, "reading")
    assert len(qs) == 1
    q = qs[0]
    assert q["qno"] == 1 and q["part"] == 2 and q["stem"] == "What is alpha?"
    assert q["options"] == ["one", "two", "three", "four"]
    assert q["passage"] == "Alpha beta gamma passage line one\npassage line two"
    assert q["parse_status"] == "ok"


def test_two_column_cloze_assigns_options_by_column():
    lines = [L("（一）", y=50), L("text with blank 1 and 2", y=70),
             L("1.", x=90, y=100), L("2.", x=300, y=100)]
    for i, k in enumerate("ABCD"):
        lines += [L(f"（{k}）left{k}", x=118, y=120 + 20 * i), L(f"（{k}）right{k}", x=328, y=120 + 20 * i)]
    lines.sort(key=lambda z: (round(z["y"] / blocks.ROW_TOL), z["x"]))
    qs, _ = blocks.parse_booklet(lines, "reading")
    assert [q["qno"] for q in qs] == [1, 2]
    assert qs[0]["options"] == ["leftA", "leftB", "leftC", "leftD"]
    assert qs[1]["options"] == ["rightA", "rightB", "rightC", "rightD"]
    assert all(q["parse_status"] == "ok" for q in qs)


def test_picture_options_are_uncertain_not_filled():
    qs, _ = blocks.parse_booklet(rows(["1. sentence", "(A)", "(B)", "(C)"]), "reading")
    assert qs[0]["options"] == ["", "", ""]
    assert qs[0]["parse_status"] == "uncertain" and qs[0]["reasons"]
    qs, _ = blocks.parse_booklet(rows(["1.", "2."], step=100), "listening")
    assert all(q["parse_status"] == "uncertain" and q["options"] == [] for q in qs)


def test_example_on_instruction_page_is_skipped():
    lines = rows(["例題如下", "1. example stem", "(A) ex1", "(B) ex2", "(C) ex3"], page=1)
    lines += rows(["1. real stem", "(A) r1", "(B) r2", "(C) r3"], page=2)
    qs, _ = blocks.parse_booklet(lines, "reading")
    assert len(qs) == 1 and qs[0]["stem"] == "real stem" and qs[0]["source_page"] == 2


def test_previewed_stems_then_options():
    lines = rows(["5. first question?", "6. second question?"], step=40, page=1)
    lines += rows(["5.", "（A）a", "（B）b", "（C）c", "（D）d", "6.", "（A）e", "（B）f", "（C）g", "（D）h"], page=2)
    qs, _ = blocks.parse_booklet([L("x", y=10)] + lines, "listening")
    # start numbering at 5 is allowed (<= MAX_SKIP)
    assert [(q["qno"], q["stem"], q["options"][0]) for q in qs] == [(5, "first question?", "a"),
                                                                     (6, "second question?", "e")]


def test_paragraph_completion_pool():
    lines = rows(["第四部分"], x=260) + rows(["Some text （1） more （2） end."], y0=150) + rows(
        ["(A) aa", "(B) bb", "(C) cc"], y0=200)
    qs, _ = blocks.parse_booklet(lines, "reading")
    assert [q["qno"] for q in qs] == [1, 2]
    assert qs[0]["options"] == ["aa", "bb", "cc"] and qs[0]["parse_status"] == "uncertain"


def test_merge_rows_joins_bare_label_with_text():
    merged = blocks.merge_rows([L("(B)", x=227, y=510), L("text", x=260, y=511), L("3.", x=90, y=600),
                                L("4.", x=300, y=600)])
    assert [m["text"] for m in merged] == ["(B) text", "3.", "4."]


def test_script_blocks():
    lines = rows(["第一部分", "1.", "M: hi", "F: bye", "2.", "M: q2",
                  "請聽這段對話，然後回答下面的兩個問題。", "dialogue line", "3. question three?",
                  "4. question four?", "請聽下一段", "5. q five?", "現在請聽對話。", "late dialogue"])
    t = blocks.parse_script(lines)
    assert t[1] == {"text": "M: hi\nF: bye", "shared": None, "part": 1}
    assert t[3]["shared"] == t[4]["shared"] == "請聽這段對話，然後回答下面的兩個問題。\ndialogue line"
    assert t[5]["shared"] == "請聽下一段\n現在請聽對話。\nlate dialogue"


def test_script_spoken_options_stay_with_question():
    t = blocks.parse_script(rows(["1. what?", "(A) x", "(B)", "y", "2. next?"]))
    assert t[1]["text"] == "what?\n(A) x\n(B)\ny" and t[2]["text"] == "next?"


def test_answer_tokens_flag_misprint():
    toks = "Part 1 1 B 2 A 3 C 44 D 5 A".split()
    ans, issues = blocks.parse_answer_tokens(toks)
    assert ans == {1: 1, 2: 0, 3: 2, 5: 0}
    assert issues[0]["printed_qno"] == 44


def test_page_lines_from_real_pdf_layout(tmp_path):
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((90, 100), "1. Stem here")
    page.insert_text((118, 120), "(A) opt")
    page.insert_text((300, 100), "2. Other")
    lines = blocks.page_lines(page, 1)
    assert [ln["text"] for ln in lines] == ["1. Stem here", "2. Other", "(A) opt"]


def test_paper_audio_map():
    names = {s: s for s in ["0-1", "1-00000x", "1-01-0", "1-01-1", "1-02", "2-03"]}
    q, ctx, problems = audio.paper_map(names)
    assert sorted(q) == [1, 2, 3] and q[1] == "1-01-1" and ctx == {1: "1-01-0"} and not problems


def test_segments_from_silences():
    ev = [("start", 2.0), ("end", 4.0), ("start", 6.0), ("end", 8.0)]
    assert audio.segments_from_silences(ev, 10.0) == [(0.0, 2.0), (4.0, 6.0), (8.0, 10.0)]


@pytest.mark.skipif(not __import__("shutil").which("ffmpeg"), reason="ffmpeg missing")
def test_split_long_file_only_when_count_matches(tmp_path):
    import subprocess
    src = tmp_path / "long.mp3"
    # synthetic: tone 1s, silence 2s, tone 1s
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=f=440:d=1", "-f", "lavfi", "-i",
                    "anullsrc=r=44100:cl=mono:d=2", "-f", "lavfi", "-i", "sine=f=440:d=1",
                    "-filter_complex", "[0][1][2]concat=n=3:v=0:a=1", str(src)], check=True)
    segs, n = audio.split_long_file(src, 3, tmp_path)
    assert segs is None and n == 2  # count mismatch -> no cut
    segs, n = audio.split_long_file(src, 2, tmp_path)
    assert n == 2 and [s["qno"] for s in segs] == [1, 2] and (tmp_path / "2.mp3").exists()


# --- round 2 fixes -----------------------------------------------------------------------------

def test_bank_file_passage_shared_by_every_question():
    lines = rows(["Shared passage line one", "line two", "1. first?", "(A) a", "(B) b", "(C) c", "(D) d",
                  "2. second?", "(A) e", "(B) f", "(C) g", "(D) h"])
    qs, groups = blocks.parse_booklet(lines, "reading", single_item=True)
    assert [q["group_id"] for q in qs] == ["file", "file"]
    assert all(q["passage"] == "Shared passage line one\nline two" for q in qs)
    assert all(q["parse_status"] == "ok" for q in qs) and "preamble" not in qs[0]


def test_ocr_page_before_question_marks_uncertain():
    lines = rows(["1. first?", "(A) a", "(B) b", "(C) c", "(D) d"], page=2)
    qs, _ = blocks.parse_booklet(lines, "reading", single_item=True, ocr_pages=[1])
    assert qs[0]["parse_status"] == "uncertain" and "needs OCR" in qs[0]["reasons"][0]
    # paper booklet: an OCR cover page does not taint a stand-alone question on a later page
    qs, _ = blocks.parse_booklet(lines, "reading", ocr_pages=[1])
    assert qs[0]["parse_status"] == "ok"
    # ...but does when the question's group started on the OCR-less page range
    g = [L("（一）", y=50, page=1)] + rows(["passage"], page=1) + lines
    qs, _ = blocks.parse_booklet(g, "reading", ocr_pages=[2])
    assert qs[0]["parse_status"] == "uncertain"


def test_roman_printed_questions_split_to_their_qno():
    pre = ["Intro about the talk. 請聽這段話，然後回答三個問題：", "Ⅰ. q one?", "II.", "q two", "wraps?",
           "Ⅲ. q three?", "現在請聽這段話。"]
    body = []
    for n in (1, 2, 3):
        body += [f"{n}.", "（A）a", "（B）b", "（C）c", "（D）d"]
    qs, _ = blocks.parse_booklet(rows(pre + body), "listening", single_item=True)
    assert [q["stem"] for q in qs] == ["q one?", "q two\nwraps?", "q three?"]
    assert all(q["passage"] == "Intro about the talk. 請聽這段話，然後回答三個問題：\n現在請聽這段話。" for q in qs)
    assert all(q["parse_status"] == "ok" for q in qs)
    qs, _ = blocks.parse_booklet(rows(pre[:3] + body), "listening", single_item=True)  # 2 printed, 3 asked
    assert all(q["parse_status"] == "uncertain" for q in qs)


def R(text, x0, x1, y=100, h=18):
    step = (x1 - x0) / len(text)
    return {"page": 1, "x": x0, "y": y, "x1": x1, "y1": y + h, "text": text,
            "chars": [(x0 + i * step, x0 + (i + 1) * step, c) for i, c in enumerate(text)]}


def test_drawn_blank_between_text_pieces():
    out = blocks.insert_blanks([R("1. AB", 76, 136), R("CD", 192, 220)], [(143, 185, 116)])
    assert [l["text"] for l in out] == ["1. AB______CD"]
    out = blocks.insert_blanks([R("1. AB", 76, 136)], [(143, 185, 116)])  # blank at line end
    assert out[0]["text"] == "1. AB______"
    out = blocks.insert_blanks([R("1. AB", 76, 136)], [(300, 340, 116), (140, 180, 300)])  # far away / other row
    assert out[0]["text"] == "1. AB"


def test_drawn_blank_over_spaces_vs_emphasis():
    out = blocks.insert_blanks([R("AB    CD", 0, 80)], [(20, 60, 116)])
    assert out[0]["text"] == "AB______CD" and "note" not in out[0]
    out = blocks.insert_blanks([R("ABCDEFGH", 0, 80)], [(20, 60, 116)])  # underlined words
    assert out[0]["text"] == "ABCDEFGH" and "note" not in out[0]
    out = blocks.insert_blanks([R("AB  CDEF", 0, 80)], [(20, 60, 116)])  # half spaces, half text
    assert out[0]["text"] == "AB  CDEF" and "uncertain" in out[0]["note"]
    out = blocks.insert_blanks([R("AB  3  CD", 0, 90)], [(20, 70, 116)])  # numbered blank already in text
    assert out[0]["text"] == "AB  3  CD" and "note" not in out[0]


def test_drawn_blank_from_real_pdf_and_uncertain_note(tmp_path):
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((76, 100), "1. Ab")
    page.insert_text((160, 100), "cd")
    page.draw_rect(pymupdf.Rect(110, 99, 150, 99.7), fill=(0, 0, 0), color=None)
    for i, k in enumerate("ABC"):
        page.insert_text((104, 120 + 20 * i), f"({k}) o{k}")
    qs, _ = blocks.parse_booklet(blocks.page_lines(page, 1, blanks=True), "reading")
    assert qs[0]["stem"] == "Ab______cd" and qs[0]["parse_status"] == "ok"
    lines = rows(["1. x", "(A) a", "(B) b", "(C) c"])
    lines[0]["note"] = "drawn line partly under text; blank position uncertain"
    qs, _ = blocks.parse_booklet(lines, "reading")
    assert qs[0]["parse_status"] == "uncertain" and lines[0]["note"] in qs[0]["reasons"]


def test_script_intro_variant_starts_new_block():
    t = blocks.parse_script(rows(["請聽這段對話，然後回答兩個問題。", "d1", "1. a?", "2. b?",
                                  "下面是對話。請你在聽完這段對話後，回答下面三個問題：", "d2", "3. c?",
                                  "以下是報導，聽完後請回答五個問題。", "d3", "4. d?"]))
    assert t[1]["shared"] == t[2]["shared"] != t[3]["shared"]
    assert t[3]["shared"].endswith("d2") and t[4]["shared"].endswith("d3")


def test_mark_duplicates(tmp_path, monkeypatch):
    from pipeline.parse import common, questions
    monkeypatch.setattr(questions, "PAGES", tmp_path)
    ok, bad = {"qno": 1, "parse_status": "ok"}, {"qno": 1, "parse_status": "uncertain"}
    for key, q in (("bbb", ok), ("aaa", bad), ("ccc", ok)):
        common.write_json(tmp_path / key / "questions.json", [q])
    assert questions.mark_duplicates([("aaa", "e"), ("bbb", "e"), ("ccc", "e")]) == 2
    got = {k: common.read_json(tmp_path / k / "questions.json")[0].get("duplicate_of") for k in ("aaa", "bbb", "ccc")}
    assert got == {"aaa": "bbb", "bbb": None, "ccc": "bbb"}


def _layout():
    tr = {1: {"shared": None}, 2: {"shared": "ctx"}, 3: {"shared": "ctx"}, 4: {"shared": "s4"}}
    part_of = {1: 1, 2: 1, 3: 1, 4: 2}
    return audio.transcript_groups(tr, part_of), part_of


def test_transcript_groups():
    groups, _ = _layout()
    assert groups == [[1], [2, 3], [4]]
    assert audio.transcript_groups({1: {"shared": "x"}, 2: {"shared": "x"}}, {1: 1, 2: 2}) is None


def test_sequence_map_part_names():
    groups, part_of = _layout()
    names = ["0-1", "1-00000", "1-01", "1-02", "1-03", "1-04", "2-00000", "2-05", "3-00000"]
    files = {n: (n, {}) for n in names}
    qmap, cmap = audio.sequence_map(files, groups, part_of, lambda p: 1)
    assert {q: v[0] for q, v in qmap.items()} == {1: "1-01", 2: "1-03", 3: "1-04", 4: "2-05"}
    assert cmap[2][0] == "1-02"
    del files["1-04"]
    assert audio.sequence_map(files, groups, part_of, lambda p: 1)[0] is None


def test_sequence_map_plain_numbers_checks_intro_durations():
    groups, part_of = _layout()
    names = [f"{i:03d}" for i in range(1, 10)]  # 001 short, 002 intro, 003-006 part 1, 007 intro, 008, 009 short
    files = {n: (n, {}) for n in names}
    dur = {"001": 3, "002": 100, "007": 100, "009": 4}
    qmap, cmap = audio.sequence_map(files, groups, part_of, lambda p: dur.get(p, 30))
    assert {q: v[0] for q, v in qmap.items()} == {1: "003", 2: "005", 3: "006", 4: "008"} and cmap[2][0] == "004"
    dur["007"] = 30  # intro not where expected -> no mapping
    assert audio.sequence_map(files, groups, part_of, lambda p: dur.get(p, 30))[0] is None
