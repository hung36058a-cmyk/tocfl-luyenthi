"""Build items from W2 output: data/manifest.json, manifest.meta.json, stats.json, rejects.json.

Only copies text that W2 extracted from the source (or that layer-(b) verification copied from the
page image). Never writes new content.
"""
import hashlib
import json
import re
import unicodedata
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from pathlib import PurePosixPath

from pipeline.parse.common import AUDIO, DATA, EXTRACTED, PAGES, ROOT, read_json, write_json
from pipeline.parse.crops import (
    CROP_CHECK, OCR_CHECK, cached, crop_spec, is_blank, kind_of, legacy_file_passage, needs_crop,
    question_item_id, read_verification, text_candidate, text_review,
)

MANIFEST = DATA / "manifest.json"
META = DATA / "manifest.meta.json"
STATS = DATA / "stats.json"
REJECTS = DATA / "rejects.json"
VERIFICATION = DATA / "verification.jsonl"

BASE = [-2.0, -1.2, -0.4, 0.4, 1.2, 2.0]  # ADR 0003 base(level 1..6)
BAND_LEVELS = {"A": (1, 2), "B": (3, 4), "C": (5, 6)}
CONTENT_FIELDS = ("stem", "options", "answer_index", "transcript")
FUZZY_THRESHOLD = 0.85
MAIN_IDEA = ("主要", "主旨", "標題", "題目", "大意")
INFERENCE = ("意思", "可能", "推測", "可以知道", "覺得", "認為", "看法", "態度", "為什麼", "暗示")


def fetch_log():
    """{relative raw path: first ok log entry}."""
    out = {}
    for line in (DATA / "raw" / "fetch-log.jsonl").read_text(encoding="utf-8").splitlines():
        e = json.loads(line)
        if e.get("status") == "ok":
            out.setdefault(e["file"], e)
    return out


def provenance(meta, sha12, log, licenses):
    """Provenance of a booklet page dir: the raw download it came from (archive for bank files)."""
    if meta.get("parent_sha12"):
        idx = read_json(EXTRACTED / meta["parent_sha12"] / "index.json")
        raw_name = idx["parent_file"]
        inner = next(f for f in idx["files"] if f["path"] == meta["inner_path"])
        source_file = f"data/raw/{raw_name}!{meta['inner_path']}"
        inner_note = f"inner_sha256={inner['sha256']}"
    else:
        raw_name = next(k for k in log if PurePosixPath(k).name.startswith(sha12 + "-")).split("/")[-1]
        source_file, inner_note = f"data/raw/{raw_name}", None
    e = log[f"data/raw/{raw_name}"]
    return {"source_url": e["url"], "source_file": source_file, "source_sha256": e["sha256"],
            "fetched_at": e["fetched_at"], "license_note": licenses.get(e["url"], "")}, inner_note


def load_answers():
    ans = defaultdict(dict)
    for p in sorted(PAGES.glob("*/answers.json")):
        for exam, a in read_json(p)["answers"].items():
            for k, v in a.items():
                ans[exam].setdefault(int(k), (v, p.parent.name))
    return ans


def load_transcripts():
    tr = defaultdict(dict)
    for p in sorted(PAGES.glob("*/transcripts.json")):
        for exam, a in read_json(p).items():
            for k, v in a.items():
                tr[exam].setdefault(int(k), v)
    return tr


def load_segments():
    out = {}
    for p in AUDIO.glob("*/segments.json"):
        d = read_json(p)
        out[d["exam_id"]] = d
    return out


def tags_for(band, section, part, kind, question):
    """Rule-based tags from part / question type only (DECISIONS #22)."""
    if section == "reading":
        gap = kind in ("gap filling", "paragraph completion") or (band == "A" and part in (3, 4)) or (
            band in "BC" and part == 1 and kind is None)
        if gap:
            return ["vocab", "grammar"]
        if kind in ("sentence comprehension", "picture description") or (band == "A" and part in (1, 2)):
            return ["vocab"]
    if any(w in question for w in MAIN_IDEA):
        return ["main-idea"]
    if any(w in question for w in INFERENCE):
        return ["inference"]
    return ["detail"]


def irt(band, n_options, pos, is_paper):
    """ADR 0003 cold start; level = lower level of the band in the first half of the paper, else
    upper; bank files have no position → band midpoint (DECISIONS #22)."""
    lo, hi = BAND_LEVELS[band]
    if is_paper:
        level, part_pos = (lo if pos[0] < 0.5 else hi), pos[1]
        b = BASE[level - 1] + 0.6 * (part_pos - 0.5)
    else:
        level, b = lo, (BASE[lo - 1] + BASE[hi - 1]) / 2
    c = 0.25 if n_options == 4 else round(1 / n_options, 4)
    return level, {"a": 1.0, "b": round(b, 4), "c": c}


def content_hash(item):
    if item.get("image_paths"):
        return hashlib.sha256(json.dumps(["image", item["image_paths"]]).encode()).hexdigest()
    stem = item["stem"] or ""
    key = stem if stem.strip() else (item.get("transcript") or "")
    norm = [re.sub(r"\s+", "", x) for x in [key, *item["options"]]]  # line breaks differ between PDFs
    return hashlib.sha256(json.dumps(norm, ensure_ascii=False).encode()).hexdigest()


def fuzzy_text(stem, options):
    return "".join(c for s in (stem or "", *options) for c in s
                   if not c.isspace() and not unicodedata.category(c).startswith("P"))


def fuzzy_duplicate(text, kept, exam_id):
    """Questions of one exam that share a passage are distinct; a kept item absorbs one copy, so a
    duplicated 5-question testlet is matched question by question (DECISIONS #56)."""
    if not text:
        return None
    matcher = SequenceMatcher(None, autojunk=False)
    matcher.set_seq2(text)
    for n, (other, item_id, other_exam) in enumerate(kept):
        if other_exam == exam_id:
            continue
        matcher.set_seq1(other)
        if (matcher.real_quick_ratio() >= FUZZY_THRESHOLD
                and matcher.quick_ratio() >= FUZZY_THRESHOLD
                and matcher.ratio() >= FUZZY_THRESHOLD):
            del kept[n]
            return item_id
    return None


def load_verification():
    return read_verification(VERIFICATION)


def is_ocr(item):
    return "text_source=ocr" in (item.get("notes") or "").split("; ")


def ocr_audit_key(item):
    """Tie an audit to the exact candidate and its source pages."""
    notes = (item.get("notes") or "").split("; ")
    source_notes = [n for n in notes if n.startswith(("booklet=", "text_pages=", "answer_src="))]
    fields = [item["source_file"], item["source_sha256"], item["source_page"],
              item["stem"] or "", item["options"], item["answer_index"]]
    key = hashlib.sha256(json.dumps([fields, source_notes], ensure_ascii=False).encode()).hexdigest()
    return OCR_CHECK + key


def crop_audit_key(item):
    """Tie a crop check to the exact PNG bytes the learner will see."""
    h = hashlib.sha256()
    for rel in item["image_paths"]:
        h.update((ROOT / rel).read_bytes())
    return CROP_CHECK + h.hexdigest()


def crop_audit(item, verification):
    record = verification.get(item["id"])
    return record if record and record.get("checked") == crop_audit_key(item) else None


def ocr_audit(item, verification):
    record = verification.get(item["id"], {})
    if (record.get("checked") == ocr_audit_key(item) and record.get("verified_by")
            and isinstance(record.get("verified"), bool)):
        return record
    return None


def ocr_cell_review(items, verification):
    cells = {}
    for item in items:
        if not is_ocr(item):
            continue
        cell = cells.setdefault(f"{item['band']}|{item['section']}", {"candidates": 0, "checked": 0, "errors": 0})
        cell["candidates"] += 1
        if (audit := ocr_audit(item, verification)) is not None:
            cell["checked"] += 1
            cell["errors"] += not audit["verified"]
    return dict(sorted(cells.items()))


def ocr_rejection(item, audit, cells):
    cell = cells[f"{item['band']}|{item['section']}"]
    rate = cell["errors"] / cell["checked"] if cell["checked"] else 0
    if audit and audit["verified"]:
        return None
    if audit:
        return "ocr source mismatch"
    # OCR text is only trusted after a layer-(b) match (first full audit: 77/77 mismatched)
    return f"ocr not verified (cell error rate {rate:.2%})"


def booklets():
    """[(sha12, meta, questions)] ordered so the better copy of a duplicated exam comes first."""
    out = []
    for p in sorted(PAGES.glob("*/questions.json")):
        qs = read_json(p)
        out.append((p.parent.name, read_json(p.parent / "meta.json"), qs))
    return sorted(out, key=lambda b: -sum(q["parse_status"] == "ok" for q in b[2]))


def option_counts(booklet_rows):
    counts = defaultdict(Counter)
    seen = set()
    for _, _, questions in booklet_rows:
        for q in questions:
            group = q["exam_id"], q["part"]
            key = (*group, q["qno"])
            n = len(q["options"])
            if q["parse_status"] == "ok" and 3 <= n <= 4 and key not in seen:
                counts[group][n] += 1
                seen.add(key)
    return {group: min(count, key=lambda n: (-count[n], n)) for group, count in counts.items()}


def build():
    log = fetch_log()
    licenses = {s["url"]: s["license_note"] for s in read_json(DATA / "sources.json")}
    answers, transcripts, segments = load_answers(), load_transcripts(), load_segments()
    verification = load_verification()
    candidates, items, rejects = [], [], []
    ocr_candidates, missing_ocr_crops = [], []
    seen_q, seen_hash = {}, {}
    kept_text = defaultdict(list)
    booklet_rows = booklets()
    typical_counts = option_counts(booklet_rows)

    def reject(exam, qno, sha12, reason, **kw):
        rejects.append({"exam_id": exam, "qno": qno, "booklet": sha12, "reason": reason, **kw})

    for sha12, meta, qs in booklet_rows:
        prov, inner_note = provenance(meta, sha12, log, licenses)
        is_paper = meta["collection"] == "paper"
        kind = kind_of(meta)
        by_part = defaultdict(list)
        for q in qs:
            by_part[q["part"]].append(q["qno"])
        qnos = sorted(q["qno"] for q in qs)
        file_passage = legacy_file_passage(qs, kind)
        for q in qs:
            exam, qno = q["exam_id"], q["qno"]
            if (exam, qno) in seen_q:
                reject(exam, qno, sha12, "duplicate booklet version", kept_booklet=seen_q[(exam, qno)])
                continue
            seen_q[(exam, qno)] = sha12
            parse_ok = q["parse_status"] == "ok"
            if not parse_ok and not needs_crop(q):
                reject(exam, qno, sha12, "parse uncertain", details=q.get("reasons", []))
                continue
            if qno not in answers.get(exam, {}):
                reject(exam, qno, sha12, "no answer key")
                continue
            official_ans, ans_src = answers[exam][qno]
            item_id = question_item_id(q)
            from_ocr = q.get("text_source") == "ocr"
            v = text_review(q, verification) if parse_ok else {}
            fix = v.get("corrections", {})
            stem, options, text_issue = text_candidate(q, kind, file_passage, fix)
            ans = fix.get("answer_index", official_ans)
            notes = ["tags_by: rule", f"booklet={sha12}", f"answer_src={ans_src}"]
            item = {"id": item_id, "exam_id": exam, **prov, "source_page": q["source_page"],
                    "band": q["band"], "section": q["section"]}
            ocr_notes = []
            ocr_audit_passed = False
            ocr_candidate = audit = None
            if parse_ok and not text_issue and from_ocr:
                ocr_notes = ["text_source=ocr", "text_pages=" + ",".join(map(str, q["text_pages"]))]
                ocr_candidate = dict(item, stem=stem, options=options, answer_index=ans,
                                     notes="; ".join(notes + ocr_notes))
                audit = ocr_audit(ocr_candidate, verification)
                ocr_audit_passed = bool(audit and audit["verified"])
                ocr_candidates.append(ocr_candidate)

            image_paths = []
            if needs_crop(q, text_issue, ocr_verified=ocr_audit_passed):
                spec = crop_spec(PAGES / sha12 / "crops", q)
                if cached(spec):
                    image_paths = [p.relative_to(ROOT).as_posix() for p in spec[2] if not is_blank(p)]
                if not image_paths:
                    if not parse_ok:
                        reject(exam, qno, sha12, "parse uncertain", details=q.get("reasons", []))
                    elif text_issue:
                        reject(exam, qno, sha12, text_issue)
                    else:
                        missing_ocr_crops.append((ocr_candidate, audit, sha12, qno))
                    continue

                item["image_paths"] = image_paths
                audit = crop_audit(item, verification)
                if audit and audit.get("verified") is False:
                    reject(exam, qno, sha12, "picture crop failed check", details=audit.get("problems", []))
                    continue
                v = audit if audit and audit.get("verified") is True else {}
                n = len(q.get("option_labels", []))
                if n not in (3, 4):
                    n = audit.get("n_options") if audit else None
                    # 6 = shared A–F option pool (paragraph completion); 0 = options spoken in the audio
                    # (Band A look-and-listen) -> 3, the Band A format, when the key is within A–C (#55)
                    if n == 0 and q["band"] == "A" and official_ans <= 2:
                        n = 3
                    if type(n) is not int or n not in (3, 4, 6):
                        n = typical_counts.get((exam, q["part"]))
                if n is None:
                    reject(exam, qno, sha12, "picture item: option count unknown")
                    continue
                options = list("ABCDEF"[:n])
                stem = q.get("text_layer_stem", "") if from_ocr else q["stem"]
                ans = official_ans
                notes.append("display=image")
            elif audit:
                v = audit
                notes.extend(ocr_notes)

            if not 0 <= ans < len(options):
                reject(exam, qno, sha12, f"answer_index {ans} out of range for {len(options)} options")
                continue
            if inner_note:
                notes.append(inner_note)
            if q.get("group_id"):
                notes.append(f"group={q['group_id']}")
            audio_path = audio_start = audio_end = transcript = None
            if q["section"] == "listening":
                seg = next((s for s in segments.get(exam, {}).get("segments", []) if s["qno"] == qno), None)
                path = AUDIO / exam / f"{qno}.mp3"
                if not seg or not path.exists():
                    reason = segments.get(exam, {}).get("reason", "no segments.json for exam")
                    reject(exam, qno, sha12, f"no audio: {reason}")
                    continue
                audio_path = path.relative_to(ROOT).as_posix()
                audio_start, audio_end = seg["start"], seg["end"]
                if seg.get("context_file"):
                    notes.append(f"context_audio=data/audio/{exam}/{seg['context_file']}")
                t = transcripts.get(exam, {}).get(qno)
                if t:
                    transcript = "\n\n".join(x for x in (t.get("shared"), t.get("text")) if x)
            pos = (qnos.index(qno) / max(len(qnos) - 1, 1),
                   by_part[q["part"]].index(qno) / max(len(by_part[q["part"]]) - 1, 1))
            level, params = irt(q["band"], len(options), pos, is_paper)
            tag_text = (stem or "") if image_paths else q["stem"] + (transcript or "")[-80:]
            item.update({
                "level": level, "part": str(q["part"]) if q["part"] is not None else (kind or "all"),
                "stem": stem, "options": options, "answer_index": ans,
                "audio_path": audio_path, "audio_start": audio_start, "audio_end": audio_end,
                "transcript": transcript, "tags": tags_for(q["band"], q["section"], q["part"], kind, tag_text),
                "difficulty_b": None, "irt": params,
                "verified": bool(v.get("verified")), "verified_by": v.get("verified_by"),
            })
            if v.get("reason"):
                notes.append(f"verify: {v['reason']}")
            item["notes"] = "; ".join(notes)
            extracted_stem = q["stem"] or q.get("passage") or q.get("preamble") or file_passage
            match_stem = extracted_stem if image_paths else fix.get("stem", extracted_stem)
            match_options = q["options"] if image_paths else options
            candidates.append((item, sha12, qno, fuzzy_text(match_stem, match_options)))

    cells = ocr_cell_review(ocr_candidates, verification)
    for item, audit, sha12, qno in missing_ocr_crops:
        reject(item["exam_id"], qno, sha12, ocr_rejection(item, audit, cells))

    def preference(row):
        item = row[0]
        if item.get("image_paths"):
            return 2 if item["verified"] else 3
        return 1 if is_ocr(item) else 0

    for item, sha12, qno, normalized in sorted(candidates, key=preference):
        h = content_hash(item)
        if h in seen_hash:
            reject(item["exam_id"], qno, sha12, "duplicate stem+options", duplicate_of=seen_hash[h])
            continue
        bucket = kept_text[item["band"], item["section"]]
        if item.get("image_paths") and (duplicate := fuzzy_duplicate(normalized, bucket, item["exam_id"])):
            reject(item["exam_id"], qno, sha12, "duplicate (fuzzy text match)", duplicate_of=duplicate)
            continue
        seen_hash[h] = item["id"]
        if normalized:
            bucket.append((normalized, item["id"], item["exam_id"]))
        items.append(item)

    items.sort(key=lambda i: i["id"])
    write_json(MANIFEST, {"items": items})
    write_json(META, {"items": [meta_view(i) for i in items]})
    write_json(REJECTS, {"count": len(rejects), "by_reason": dict(Counter(r["reason"].split(":")[0]
                         for r in rejects)), "rejects": rejects})
    bank_stats = stats(items)
    if cells:
        bank_stats["ocr_cell_review"] = cells
    write_json(STATS, bank_stats)
    print(f"items: {len(items)}  rejects: {len(rejects)}")
    print(json.dumps(bank_stats["band_section"], indent=1))
    if cells:
        print("ocr candidates and layer (b):", json.dumps(cells))
    return items, rejects


def meta_view(item):
    return {k: v for k, v in item.items() if k not in CONTENT_FIELDS}


def stats(items):
    def count(key):
        return dict(sorted(Counter(key(i) for i in items).items()))
    return {
        "total": len(items),
        "verified": sum(i["verified"] for i in items),
        "band_section": count(lambda i: f"{i['band']}|{i['section']}"),
        "band_section_collection_verified": count(
            lambda i: f"{i['band']}|{i['section']}|{i['exam_id'].split('-')[0]}|{i['verified']}"),
        "band_section_tag_verified": dict(sorted(Counter(
            f"{i['band']}|{i['section']}|{t}|{i['verified']}" for i in items for t in i["tags"]).items())),
    }
