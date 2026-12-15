"""Step 3: question blocks, answer keys and listening transcripts per document.

Writes into data/pages/<sha12>/: questions.json (booklets), answers.json (keys),
transcripts.json (listening scripts). data/pages/summary.json aggregates counts.
"""
import re
from collections import Counter
from pathlib import PurePosixPath

import pymupdf

from . import blocks, ocr
from .common import PAGES, raw_files, read_json, write_json
from .pages import pdf_inputs

PAPER = re.compile(r"(ls|rd)_mock(\d*)_test_Band([ABC])", re.I)


def classify(item):
    """-> (role, exam_id, section) or None. role in booklet|answer|script."""
    name, parent = item["name"], item["parent_sha12"]
    if parent is None:
        m = PAPER.search(name)
        if not m:
            return None  # score tables etc.
        section = "listening" if m.group(1).lower() == "ls" else "reading"
        exam = f"paper-{m.group(3)}-{m.group(1).lower()}-mock{m.group(2) or 1}"
        low = name.lower()
        role = "answer" if "answer" in low else "script" if "_listen" in low else "booklet"
        return role, exam, section
    pname = raw_files()[parent]["name"]
    section = item["source"].get("skill")
    exam = "bank-" + PurePosixPath(item["inner_path"]).stem
    if pname.endswith("_T.rar"):
        return "booklet", exam, section
    if "Listening_Script" in pname or "Listening Script" in pname:
        return "script", exam, section
    return None


def doc_lines(path, blanks=False, scanned=None, page_heights=None):
    out = []
    with pymupdf.open(path) as doc:
        for pno, page in enumerate(doc, 1):
            if page_heights is not None:
                page_heights[pno] = page.rect.height
            if scanned and pno in scanned:
                lines = ocr.words_to_lines(scanned[pno]["words"], pno)
                lines.sort(key=lambda line: (round(line["y"] / blocks.ROW_TOL), line["x"]))
                lines = blocks.merge_rows(lines, page.rect.width, merge_option_labels=False)
            else:
                lines = blocks.page_lines(page, pno, blanks)
                if page_heights is not None and page.rotation:
                    for line in lines:
                        rect = pymupdf.Rect(line["x"], line["y"], line["x1"], line["y1"])
                        line["crop_y"] = (rect * page.rotation_matrix).y0
            out.extend(lines)
    return out


def mark_duplicates(booklets):
    """Paper exams downloaded twice (same exam_id, different file): the copy with most ok questions
    (then lowest sha12) is primary; every question of the other copies gets duplicate_of=<primary>."""
    by_exam = {}
    for key, exam in booklets:
        by_exam.setdefault(exam, []).append((key, read_json(PAGES / key / "questions.json")))
    marked = 0
    for copies in by_exam.values():
        if len(copies) < 2:
            continue
        copies.sort(key=lambda c: (-sum(q["parse_status"] == "ok" for q in c[1]), c[0]))
        for key, qs in copies[1:]:
            for q in qs:
                q["duplicate_of"] = copies[0][0]
            write_json(PAGES / key / "questions.json", qs)
            marked += 1
    return marked


def xlsx_answers(path):
    """Bank answer keys: a row with file id + answer is a 1-question item; a file-id row without
    answer is followed by answer rows (qno 1..n). Also returns audio ids per (exam, qno)."""
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True)
    answers, audio, issues, cur, n = {}, {}, [], None, 0
    for ws in wb.worksheets:
        for row in list(ws.iter_rows(values_only=True))[1:]:
            fid = str(row[1]).strip() if len(row) > 1 and row[1] else None
            ans = str(row[2]).strip() if len(row) > 2 and row[2] else None
            aud = str(row[3]).strip() if len(row) > 3 and row[3] else None
            if fid:
                cur, n = "bank-" + fid, 0
                answers.setdefault(cur, {})
            if ans is None or cur is None:
                continue
            n += 1
            if len(ans) == 1 and "A" <= ans <= "F":
                answers[cur][n] = ord(ans) - 65
            else:
                issues.append({"exam_id": cur, "qno": n, "value": ans, "reason": "not a letter A-F"})
            if aud:
                audio[f"{cur}#{n}"] = aud
    return answers, audio, issues


def run(only=None):
    summary = {"booklet_questions": Counter(), "answers": 0, "answer_issues": 0,
               "transcripts": 0, "docs": Counter(), "uncertain_reasons": Counter()}
    paper_booklets = []
    for item in pdf_inputs(only):
        c = classify(item)
        if not c:
            continue
        role, exam, section = c
        out = PAGES / item["key"]
        band = item["source"].get("band")
        summary["docs"][role] += 1
        if role == "booklet":
            path = out / "questions.json"
            # always rebuilt (cheap; parser fixes must reach old output)
            needs_ocr = read_json(out / "meta.json")["needs_ocr_pages"]
            scanned = {}
            for pno in needs_ocr:
                sidecar = out / f"p{pno:03d}.ocr.json"
                if sidecar.exists():
                    result = read_json(sidecar)
                    if result.get("words"):
                        scanned[pno] = result
            page_heights = {}
            lines = doc_lines(item["path"], blanks=section == "reading", scanned=scanned,
                              page_heights=page_heights)
            qs, _ = blocks.parse_booklet(
                lines, section, page_heights=page_heights,
                single_item=item["parent_sha12"] is not None,
                ocr_pages=set(needs_ocr) - scanned.keys(),
                ocr_conf={pno: result["mean_conf"] for pno, result in scanned.items()},
            )
            source_id = item["source"].get("id", "")
            rc = "reading_20comprehension" in source_id
            for q in qs:
                q.update({"exam_id": exam, "section": section, "band": band})
                if rc and not q.get("passage"):
                    q["parse_status"] = "uncertain"
                    q.setdefault("reasons", []).append("reading-comprehension passage has no text "
                                                       "(probably an image)")
                if q["text_source"] == "ocr" and "picture_20description" in source_id:
                    q["parse_status"] = "uncertain"
                    q.setdefault("reasons", []).append("picture-description item requires the source image")
            write_json(path, qs)
            if item["parent_sha12"] is None:
                paper_booklets.append((item["key"], exam))
            for q in qs:
                summary["booklet_questions"][(band, section, q["parse_status"])] += 1
                for r in q.get("reasons", []):
                    summary["uncertain_reasons"][re.sub(r"\d+", "N", r.split(":")[0])] += 1
        elif role == "answer":
            path = out / "answers.json"
            if not path.exists():
                toks = " ".join(p.get_text() for p in pymupdf.open(item["path"])).split()
                ans, issues = blocks.parse_answer_tokens(toks)
                write_json(path, {"answers": {exam: ans}, "issues": issues})
            d = read_json(path)
            summary["answers"] += sum(len(v) for v in d["answers"].values())
            summary["answer_issues"] += len(d["issues"])
        elif role == "script":
            path = out / "transcripts.json"
            write_json(path, {exam: blocks.parse_script(doc_lines(item["path"]))})
            summary["transcripts"] += sum(len(v) for v in read_json(path).values())
    for sha12, info in raw_files().items():
        if info["name"].endswith(".xlsx") and (not only or sha12 in only):
            path = PAGES / sha12 / "answers.json"
            if not path.exists():
                ans, audio, issues = xlsx_answers(info["path"])
                write_json(path, {"answers": ans, "audio_ids": audio, "issues": issues})
            d = read_json(path)
            summary["docs"]["answer_xlsx"] += 1
            summary["answers"] += sum(len(v) for v in d["answers"].values())
            summary["answer_issues"] += len(d["issues"])
    summary["duplicate_booklets"] = mark_duplicates(paper_booklets)
    summary["booklet_questions"] = {"|".join(map(str, k)): v
                                    for k, v in sorted(summary["booklet_questions"].items())}
    if not only:
        write_json(PAGES / "summary.json", summary)
    print("questions:", {k: v for k, v in summary.items() if k != "uncertain_reasons"})
    print("uncertain reasons:", dict(summary["uncertain_reasons"]))
    return summary
