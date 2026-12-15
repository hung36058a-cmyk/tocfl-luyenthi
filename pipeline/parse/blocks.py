"""Pure text-layout helpers: turn positioned PDF lines into question blocks / transcripts / answers.

A "line" is a dict {page, x, y, text} (PDF points, origin top-left). Text is copied verbatim;
only surrounding whitespace is stripped. Nothing is ever filled in: anything not confidently
parsed is kept with parse_status "uncertain" and a reason.
"""
import re
from bisect import bisect_right

from .ocr import LOW_CONF

ANCHOR = re.compile(r"^(\d{1,3})\s*[.．](?!\d)\s*(.*)$")
OPTION = re.compile(r"[（(]\s*([A-F])\s*[）)]")
GROUP = re.compile(r"^[（(]([一二三四五六七八九十]+)[）)]\s*$")
PART_A = re.compile(r"^第([一二三四五六七八九十])部分")
PART_B = re.compile(r"^([一二三四五六七八九十])、\s*\S")
BLANK = re.compile(r"[（(]\s*(\d{1,3})\s*[）)]")
CN_NUM = "一二三四五六七八九十"
ROW_TOL = 4  # points: lines whose tops differ less than this are on the same row
MAX_GAP = 30  # points: a continuation line further below than this is not part of the block
MAX_SKIP = 5  # an anchor may skip at most this many numbers (else it is treated as stray text)
BLANK_TEXT = "______"
BLANK_MIN_W, BLANK_MAX_W = 15, 150  # points: width of a drawn fill-in blank
BLANK_NEAR = 30  # points: a blank this close to a text piece on its row belongs to it
BLANK_LABEL = re.compile(r"\d{1,3}|[IVX]{1,4}|[ⅠⅡⅢⅣⅤⅥ]")
INTRO = re.compile(r"請(你在)?聽|聽完後?請回答")
ROMAN = re.compile(r"^(IV|V?I{1,3}|V|[ⅠⅡⅢⅣⅤⅥ])\s*[.．、]\s*(.*)$")


def page_lines(page, pno, blanks=False):
    """Positioned non-empty lines of a PyMuPDF page, in reading order (row, then x).
    blanks=True: drawn underlines on a text row become '______' (see insert_blanks)."""
    out = []
    for b in page.get_text("rawdict" if blanks else "dict")["blocks"]:
        for ln in b.get("lines", []):
            if blanks:
                chars = [(c["bbox"][0], c["bbox"][2], c["c"]) for s in ln["spans"] for c in s["chars"]]
                t = "".join(c[2] for c in chars)
            else:
                chars, t = None, "".join(s["text"] for s in ln["spans"])
            if t.strip():
                x0, y0, x1, y1 = ln["bbox"]
                out.append({"page": pno, "x": x0, "y": y0, "x1": x1, "y1": y1, "text": t, "chars": chars})
    if blanks:
        segs = [(d["rect"].x0, d["rect"].x1, (d["rect"].y0 + d["rect"].y1) / 2) for d in page.get_drawings()
                if d["rect"].height < 3 and BLANK_MIN_W <= d["rect"].width <= BLANK_MAX_W]
        out = insert_blanks(out, segs)
    for ln in out:
        ln.pop("chars", None)
    return merge_rows(sorted(out, key=lambda l: (round(l["y"] / ROW_TOL), l["x"])), page.rect.width)


def insert_blanks(lines, segs):
    """Drawn underlines (x0, x1, y) that sit on a text row are fill-in blanks the text layer lost:
    put '______' where the line is (replacing spaces under it, or between the two text pieces it
    separates). An underline under real characters is emphasis and is left alone; one whose
    position is ambiguous adds a 'note' to the line instead (-> question marked uncertain).
    An underline on no text row (rules, borders) is ignored."""
    lines = [dict(l, chars=list(l["chars"])) for l in lines]
    for x0, x1, y in sorted(segs):
        row = [l for l in lines if l["y"] + 0.4 * (l["y1"] - l["y"]) <= y <= l["y1"] + 3]
        cover = [l for l in row if l["x"] < x1 - 2 and l["x1"] > x0 + 2]
        if len(cover) > 1:
            cover[0]["note"] = "drawn blank spans several text pieces; position uncertain"
            continue
        if cover:
            l = cover[0]
            under = [i for i, c in enumerate(l["chars"]) if x0 <= (c[0] + c[1]) / 2 <= x1]
            spaces = [i for i in under if not l["chars"][i][2].strip()]
            if under and len(spaces) < len(under):
                label = "".join(l["chars"][i][2] for i in under).strip()
                if spaces and not BLANK_LABEL.fullmatch(label):  # '  3  ' / ' II ': numbered blank, kept as is
                    l["note"] = "drawn line partly under text; blank position uncertain"
                continue  # underline under characters = emphasis, not a blank
            at = under[0] if under else sum((c[0] + c[1]) / 2 < x0 for c in l["chars"])
            l["chars"][at:at + len(under)] = [(x0, x1, BLANK_TEXT)]
        else:
            left = max((l for l in row if 0 <= x0 - l["x1"] + 2 < BLANK_NEAR), key=lambda l: l["x1"], default=None)
            right = min((l for l in row if 0 <= l["x"] - x1 + 2 < BLANK_NEAR), key=lambda l: l["x"], default=None)
            if not left and not right:
                continue
            if left:
                left["chars"] = left["chars"] + [(x0, x1, BLANK_TEXT)] + (right["chars"] if right else [])
                if right:
                    left["x1"] = right["x1"]
                    lines.remove(right)
                else:
                    left["x1"] = x1
            else:
                right["chars"] = [(x0, x1, BLANK_TEXT)] + right["chars"]
                right["x"] = x0
    for l in lines:
        l["text"] = "".join(c[2] for c in l["chars"])
    return lines


def merge_rows(lines, width=595, merge_option_labels=True):
    """Join a bare label ('(B)' or '3.') with the text that sits to its right on the same row."""
    out = []
    for ln in lines:
        prev = out[-1] if out else None
        if (prev and prev["page"] == ln["page"] and abs(prev["y"] - ln["y"]) < ROW_TOL
                and is_bare_label(prev["text"]) and not is_label(ln["text"])
                and (merge_option_labels or not OPTION.fullmatch(prev["text"].strip()))
                and ln["x"] > prev["x"]):
            prev["text"] = prev["text"].rstrip() + " " + ln["text"].strip()
            continue
        out.append(dict(ln))
    return out


def is_bare_label(t):
    t = t.strip()
    m = ANCHOR.match(t)
    return bool((m and not m.group(2)) or OPTION.fullmatch(t))


def is_label(t):
    t = t.strip()
    return bool(ANCHOR.match(t) or OPTION.match(t))


def part_header(text, x):
    t = text.strip()
    m = PART_A.match(t)
    if m:
        return CN_NUM.index(m.group(1)) + 1
    m = PART_B.match(t)
    if m and x > 150 and len(t) <= 12:  # centred short heading like "一、對話"
        return CN_NUM.index(m.group(1)) + 1
    return None


def split_options(text):
    """'(A) x (B) y' -> [('A','x'), ('B','y')]; text before the first label is ignored by caller."""
    marks = list(OPTION.finditer(text))
    return [(m.group(1), text[m.end(): marks[i + 1].start() if i + 1 < len(marks) else len(text)].strip())
            for i, m in enumerate(marks)]


def crop_position(line):
    return line["page"], line.get("crop_y", line["y"])


def crop_spans(page_heights, start, last_page, stop=None):
    end_page, end_y = stop if stop else (last_page + 1, 0)
    out = []
    for page in range(start[0], min(last_page, end_page) + 1):
        y0 = max(0, start[1]) if page == start[0] else 0
        y1 = min(page_heights[page], end_y) if page == end_page else page_heights[page]
        if y0 < y1:
            out.append({"page": page, "y0": y0, "y1": y1})
    return out


def bank_question_starts(qs, numbered_lines, page_heights):
    """Find one unambiguous, vertically separable printed number for each question."""
    starts = []
    for qno, q in enumerate(qs, 1):
        candidates = numbered_lines.get(qno, [])
        anchors = q["_crop_starts"]
        if (q["qno"] != qno or len(candidates) != 1 or len(anchors) != 1
                or candidates[0] is not anchors[0]):
            return []
        page, y = crop_position(anchors[0])
        if not 0 <= y < page_heights.get(page, 0):
            return []
        if starts and (page, y - ROW_TOL) < starts[-1]:
            return []
        starts.append((page, y))
    return starts


def bank_question_crops(qs, numbered_lines, page_heights):
    """Use the full document or split it at reliably located question numbers."""
    top = (1, 0)
    last_page = max(page_heights)
    starts = bank_question_starts(qs, numbered_lines, page_heights) if len(qs) > 1 else []
    if not starts:
        full = crop_spans(page_heights, top, last_page)
        for q in qs:
            q["crop"] = dict(full[0]) if len(full) == 1 else [dict(span) for span in full]
        return

    context = crop_spans(page_heights, top, last_page, starts[0])
    for i, (q, start) in enumerate(zip(qs, starts)):
        stop = None
        if i + 1 < len(starts):
            page, y = starts[i + 1]
            stop = (page, y - 0.5)
        # For question 1, context and question are one continuous span across the pages.
        if i == 0:
            result = crop_spans(page_heights, top, last_page, stop)
        else:
            result = [dict(span) for span in context] + crop_spans(page_heights, start, last_page, stop)
        q["crop"] = result[0] if len(result) == 1 else result


def question_crops(qs, boundaries, group_starts, page_heights):
    """Attach full-width page spans for paper booklets using the parser's anchors."""
    # Anchors in the same row share a band, since vertical cropping cannot separate columns.
    rows = {}
    for line in boundaries:
        page, y = crop_position(line)
        row = (page, round(y / ROW_TOL))
        rows[row] = min(y, rows.get(row, y))
    cuts = sorted((page, y) for (page, _), y in rows.items())

    def snapped(line):
        page, y = crop_position(line)
        return page, rows.get((page, round(y / ROW_TOL)), y)

    first_by_group = {}
    for q in qs:
        if q["group_id"]:
            first_by_group.setdefault(q["group_id"], snapped(q["_crop_starts"][0]))
    shared = {gid: crop_spans(page_heights, snapped(start), first_by_group[gid][0], first_by_group[gid])
              for gid, start in group_starts.items() if gid in first_by_group}

    for q in qs:
        result = [dict(span) for span in shared.get(q["group_id"], [])]
        for line in q["_crop_starts"]:
            start = snapped(line)
            i = bisect_right(cuts, start)
            stop = (cuts[i][0], cuts[i][1] - 0.5) if i < len(cuts) else None
            last_page = q["_crop_last_page"]
            for span in crop_spans(page_heights, start, last_page, stop):
                if result and result[-1]["page"] == span["page"] and result[-1]["y1"] == span["y0"]:
                    result[-1]["y1"] = span["y1"]
                else:
                    result.append(span)
        if result:
            q["crop"] = result[0] if len(result) == 1 else result


def parse_booklet(lines, skill="reading", single_item=False, ocr_pages=(), ocr_conf=None, page_heights=None):
    """Return (questions, groups). Each question: qno, part, stem, options, source_page,
    group_id, passage, parse_status, reasons. ocr_pages lists scans still missing text."""
    qs, groups, gpage, passage_pages = [], {}, {}, {}
    boundaries, group_starts = [], {}
    numbered_lines = {}
    ocr_conf = ocr_conf or {}
    st = {"part": None, "group": None, "open": [], "last": 0, "example": False,
          "loose": [], "pool": [], "page": None, "preamble": None}

    def note(q, ln):
        if ln.get("note") and ln["note"] not in q["_reasons"]:
            q["_reasons"].append(ln["note"])

    def close_part():
        flush_pool()
        st["open"], st["group"], st["loose"], st["pool"] = [], None, [], []

    def flush_pool():
        # paragraph completion: blanks '(41)' in loose text + a shared A-F option pool
        if not st["pool"]:
            return
        passage = "\n".join(l["text"].strip() for l in st["loose"])
        nums = [int(n) for n in BLANK.findall(passage)]
        gid = f"pool-p{st['part']}"
        groups[gid] = passage
        passage_pages[gid] = {l["page"] for l in st["loose"]}
        context = st["loose"] + [o[3] for o in st["pool"]]
        start = min(context, key=crop_position)
        last_page = max(line["page"] for line in context)
        gpage[gid] = start["page"]
        boundaries.append(start)
        for n in nums:
            if n <= st["last"]:
                continue
            qs.append({"qno": n, "part": st["part"], "stem": "", "options": [o[1] for o in st["pool"]],
                       "option_labels": [o[0] for o in st["pool"]], "source_page": st["pool"][0][2],
                       "group_id": gid, "_text_pages": {o[2] for o in st["pool"] if o[1]},
                       "_crop_starts": [start], "_crop_last_page": last_page,
                       "_stem_lines": [],
                       "_reasons": ["shared option pool (paragraph completion); "
                                                     "passage boundary is heuristic"]})
            st["last"] = n
        st["pool"] = []

    def target(x):
        cands = [q for q in st["open"] if q["_x"] <= x + 5]
        return max(cands, key=lambda q: q["_x"]) if cands else None

    for ln in lines:
        t, x = ln["text"].strip(), ln["x"]
        a = ANCHOR.match(t)
        if single_item and page_heights and a:
            # Include numbers the parser skips, such as competing numbers inside a notice.
            numbered_lines.setdefault(int(a.group(1)), []).append(ln)
        if ln["page"] != st["page"]:
            st["page"], st["example"] = ln["page"], False  # examples live on instruction pages only
        p = part_header(t, x)
        if p is not None:
            boundaries.append(ln)
        if p is not None and not single_item:
            close_part()
            st["part"] = p
            continue
        if "例題" in t or t.startswith(("Example", "例：")):
            boundaries.append(ln)
            st["example"], st["loose"], st["open"] = True, [], []
            continue
        if st["example"]:
            continue
        g = GROUP.match(t)
        if g:
            flush_pool()
            boundaries.append(ln)
            st["open"], st["loose"] = [], []
            st["group"] = f"p{st['part']}-g{g.group(1)}"
            groups.setdefault(st["group"], "")
            gpage.setdefault(st["group"], ln["page"])
            group_starts.setdefault(st["group"], ln)
            continue
        prev = next((q for q in qs if a and q["qno"] == int(a.group(1))), None)
        if prev and not prev["options"] and not a.group(2).strip():
            # stems previewed first, then 'N.' repeated with the options (Band B/C listening)
            prev.update({"_x": x, "_y": ln["y"], "_page": ln["page"], "options_page": ln["page"]})
            boundaries.append(ln)
            prev["_crop_starts"].append(ln)
            prev["_crop_last_page"] = ln["page"]
            st["open"] = [o for o in st["open"] if abs(o["_x"] - x) > 20] + [prev]
            continue
        if a and st["last"] < int(a.group(1)) <= st["last"] + MAX_SKIP:
            boundaries.append(ln)
            q = {"qno": int(a.group(1)), "part": st["part"], "stem": a.group(2).strip(), "options": [],
                 "option_labels": [], "source_page": ln["page"], "group_id": st["group"],
                 "_x": x, "_y": ln["y"], "_page": ln["page"], "_reasons": [],
                 "_crop_starts": [ln], "_crop_last_page": ln["page"],
                 "_stem_lines": [(a.group(2).strip(), ln["page"])],
                 "_text_pages": {ln["page"]} if a.group(2).strip() else set()}
            if single_item and not qs:
                st["preamble"] = st["loose"]
            for l in st["loose"] + [ln]:
                note(q, l)
            st["last"] = q["qno"]
            st["open"] = [o for o in st["open"] if abs(o["_x"] - x) > 20] + [q]
            qs.append(q)
            # a group passage ends at its first question
            if st["group"] and not groups[st["group"]] and st["loose"]:
                groups[st["group"]] = "\n".join(l["text"].strip() for l in st["loose"])
                passage_pages[st["group"]] = {l["page"] for l in st["loose"]}
            st["loose"] = []
            continue
        opts = split_options(t) if OPTION.match(t) else []
        if opts:
            q = target(x)
            if q is None:
                st["pool"].extend((k, v, ln["page"], ln) for k, v in opts)
                continue
            for k, v in opts:
                q["options"].append(v)
                q["option_labels"].append(k)
                if v:
                    q["_text_pages"].add(ln["page"])
            note(q, ln)
            q["_y"], q["_page"] = ln["y"], ln["page"]
            q["_crop_last_page"] = ln["page"]
            continue
        q = target(x)
        if q is not None and q["_page"] == ln["page"] and 0 <= ln["y"] - q["_y"] <= MAX_GAP:
            if q["options"]:
                if ln["page"] in ocr_conf and not q["options"][-1]:
                    # An isolated label in a scan can sit above a picture. Keep it empty.
                    continue
                q["options"][-1] = (q["options"][-1] + t).strip()
            else:
                q["stem"] = (q["stem"] + "\n" + t).strip()
                q["_stem_lines"].append((t, ln["page"]))
            q["_text_pages"].add(ln["page"])
            q["_y"] = ln["y"]
            note(q, ln)
        else:
            st["open"] = []
            st["loose"].append(ln)
    close_part()
    if single_item and qs and st["preamble"]:
        passage_pages["file"] = file_passage(qs, groups, st["preamble"])
        gpage["file"] = 1
    if page_heights:
        if single_item:
            bank_question_crops(qs, numbered_lines, page_heights)
        else:
            question_crops(qs, boundaries, group_starts, page_heights)
    return finalize(qs, groups, skill, ocr_pages, gpage, single_item, ocr_conf, passage_pages), groups


def file_passage(qs, groups, pre):
    """Bank file = one testlet: text before question 1 is shared by every question (group 'file').
    Printed listening questions 'I. … II. … III. …' inside it go to the stems of questions 1..n."""
    passage, roman, cur = [], [], None
    for line in pre:
        t = line["text"].strip()
        m = ROMAN.match(t)
        if m:
            cur = [(m.group(2).strip(), line["page"])]
            roman.append(cur)
        elif cur is not None and not t.startswith("現在請聽"):
            cur.append((t, line["page"]))
        else:
            cur = None
            passage.append((t, line["page"]))
    if roman and len(roman) == len(qs) and not any(q["stem"] for q in qs):
        for q, r in zip(qs, roman):
            q["stem"] = "\n".join(t for t, _ in r if t)
            q["_stem_lines"] = r
            q["_text_pages"].update(p for t, p in r if t)
    elif roman:
        passage = [(l["text"].strip(), l["page"]) for l in pre]
        for q in qs:
            q["_reasons"].append(f"{len(roman)} printed questions I/II/… for {len(qs)} questions")
    text = "\n".join(t for t, _ in passage).strip()
    if text:
        groups["file"] = text
        for q in qs:
            q["group_id"] = q["group_id"] or "file"
    return {p for t, p in passage if t}


def finalize(qs, groups, skill, ocr_pages=(), gpage=None, whole_file=False, ocr_conf=None, passage_pages=None):
    ocr_conf = ocr_conf or {}
    seen = {}
    for q in qs:
        seen[q["qno"]] = seen.get(q["qno"], 0) + 1
    out = []
    for q in qs:
        r = list(q["_reasons"])
        labels, opts = q["option_labels"], q["options"]
        if seen[q["qno"]] > 1:
            r.append("duplicate question number")
        if not labels:
            r.append("no option labels in text layer (options are probably pictures)")
        elif labels != [chr(65 + i) for i in range(len(labels))]:
            r.append(f"option labels not sequential: {''.join(labels)}")
        elif not all(opts):
            r.append("some options have no text (probably pictures)")
        elif len(opts) not in (3, 4, 6):
            r.append(f"unexpected option count {len(opts)}")
        passage = groups.get(q["group_id"]) if q["group_id"] else None
        if skill == "reading" and not q["stem"] and not passage:
            r.append("stem/passage has no text (probably an image)")
        if q["group_id"] and q["group_id"] in groups and not passage:
            r.append("group passage has no text (probably an image)")
        # a bank file is one testlet: any earlier page may hold its passage
        first = 1 if whole_file else (gpage or {}).get(q["group_id"], q["source_page"])
        text_pages = q["_text_pages"] | (passage_pages or {}).get(q["group_id"], set())
        last = max(q["source_page"], q.get("options_page", 0), *text_pages)
        lost = [p for p in sorted(ocr_pages) if first <= p <= last]
        if lost:
            r.append(f"page {lost} has no text layer (needs OCR): stem/passage may be incomplete")
        item = {k: v for k, v in q.items() if not k.startswith("_")}
        ocr_text_pages = sorted(text_pages & ocr_conf.keys())
        item["text_source"] = "ocr" if ocr_text_pages else "text"
        if ocr_text_pages:
            item["text_pages"] = sorted(text_pages)
            text_layer_stem = "\n".join(t for t, page in q["_stem_lines"] if t and page not in ocr_conf)
            if text_layer_stem:
                item["text_layer_stem"] = text_layer_stem
        for pno in sorted((text_pages | {q["source_page"], last}) & ocr_conf.keys()):
            if ocr_conf[pno] < LOW_CONF:
                r.append(f"page {pno} OCR mean confidence {ocr_conf[pno]:.1f} below {LOW_CONF}")
        if passage:
            item["passage"] = passage
        item["parse_status"] = "uncertain" if r else "ok"
        if r:
            item["reasons"] = r
        out.append(item)
    return out


def is_intro(t):
    """'請聽這段對話，然後回答…' / '請你在聽完這段對話後，回答…' starts a new listening block;
    '現在請聽對話' does not."""
    return bool(INTRO.search(t)) and not t.startswith("現在請聽")


def parse_script(lines):
    """Listening script -> {qno: {"text", "shared", "part"}}.
    A bare 'N.' owns the lines after it (its own dialogue). 'N. question' lines share the
    context of their block: every plain line from the block's intro ('請聽…') to the next intro,
    whether the dialogue is printed before or after the questions."""
    out, ctx, block, cur, bare_opt, part = {}, [], [], None, False, None

    def close_block():
        shared = "\n".join(ctx) or None
        for q in block:
            out[q]["shared"] = shared
        ctx.clear()
        block.clear()

    for ln in lines:
        t = ln["text"].strip()
        if part_header(t, ln["x"]) is not None:
            close_block()
            cur, part = None, part_header(t, ln["x"])
            continue
        a = ANCHOR.match(t)
        if a:
            qno, rest = int(a.group(1)), a.group(2).strip()
            bare_opt = False
            if rest:
                out[qno] = {"text": rest, "shared": None, "part": part}
                block.append(qno)
                cur = None
            else:
                close_block()
                out[qno] = {"text": "", "shared": None, "part": part}
                cur = qno
            continue
        if is_intro(t):
            close_block()
            cur = None
        if cur is None and block and (OPTION.match(t) or bare_opt):
            # spoken options '(A) …' belong to the question just read (Band A)
            out[block[-1]]["text"] += "\n" + t
            bare_opt = bool(OPTION.fullmatch(t))
            continue
        if cur is not None:
            out[cur]["text"] = (out[cur]["text"] + "\n" + t).strip()
        else:
            ctx.append(t)
    close_block()
    return out


def parse_answer_tokens(tokens):
    """Answer-key tokens ['1','B','2','A',...] -> (answers {qno: index}, issues).
    A number is accepted only where the sequence expects it (catches printed typos)."""
    answers, issues, expect = {}, [], None
    i = 0
    while i < len(tokens) - 1:
        n, a = tokens[i], tokens[i + 1]
        if n.isdigit() and len(a) == 1 and "A" <= a <= "F":
            q = int(n)
            if expect is None or q == expect:
                answers[q] = ord(a) - 65
                expect = q + 1
            else:
                issues.append({"position_after": expect - 1, "printed_qno": q, "answer": a,
                               "reason": f"expected question {expect}, key prints {q}"})
                expect += 1
            i += 2
        else:
            i += 1
    return answers, issues
