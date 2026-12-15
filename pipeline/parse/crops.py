"""Choose and render full-width crops of original booklet pages."""
import json
import re

import pymupdf

from .common import DATA, PAGES, read_json, write_json
from .pages import DPI, pdf_inputs

CROP_REASONS = {
    "no option labels in text layer (options are probably pictures)",
    "some options have no text (probably pictures)",
    "stem/passage has no text (probably an image)",
    "group passage has no text (probably an image)",
    "reading-comprehension passage has no text (probably an image)",
    "picture-description item requires the source image",
    "needs OCR",
    "shared option pool (paragraph completion); passage boundary is heuristic",
    "drawn blank spans several text pieces; position uncertain",
    "drawn line partly under text; blank position uncertain",
}
CROP_REASON_PATTERN = re.compile(
    r"page \d+ OCR mean confidence -?\d+\.\d+ below \d+"
    r"|page \[[\d, ]+\] has no text layer \(needs OCR\)(?:: stem/passage may be incomplete)?"
    r"|option labels not sequential(?:: [A-F]+)?"
    r"|unexpected option count \d+"
)
CROP_CHECK = "crop shows qno, all option labels, nothing cut; crop-audit="
OCR_CHECK = "stem+options+passage vs page PNG, answer vs answer key; ocr-audit="


def needs_crop(q, text_issue=None, *, ocr_verified=False):
    """Whether a source crop can replace this question's text.

    Before QA, render OCR candidates with an unknown audit status so a failed audit has a fallback.
    """
    if q["parse_status"] == "ok":
        return text_issue is not None or (q.get("text_source") == "ocr" and not ocr_verified)
    reasons = q.get("reasons", [])
    return (q["parse_status"] == "uncertain" and bool(reasons)
            and all(r in CROP_REASONS or CROP_REASON_PATTERN.fullmatch(r) for r in reasons))


def read_verification(path):
    if not path.exists():
        return {}
    records = (json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip())
    return {record["id"]: record for record in records}


def question_item_id(q):
    return f"{q['exam_id'].lower()}-q{q['qno']}"


def text_review(q, verification):
    record = verification.get(question_item_id(q), {})
    if q.get("text_source") == "ocr" or (record.get("checked") or "").startswith((CROP_CHECK, OCR_CHECK)):
        return {}
    return record


def kind_of(meta):
    """Question type from the bank archive name."""
    src = meta.get("source_id") or ""
    for kind in ("gap_20filling", "paragraph_20completion", "reading_20comprehension",
                 "sentence_20comprehension", "picture_20description", "monologue", "dialogue"):
        if kind in src:
            return kind.replace("_20", " ")
    return None


def legacy_file_passage(questions, kind):
    if kind == "reading comprehension":
        return next((q["preamble"] for q in questions if q.get("preamble")), None)
    return None


def restore_blank(stem):
    """Recover a drawn blank whose text layer preserves an inline run of spaces (#23)."""
    if "_" in stem:
        return stem
    out, n = re.subn(r"[ 　]{3,}", "______", stem, count=1)
    return out if n else None


def text_candidate(q, kind, file_passage, fix):
    """Effective stem, options, and any text issue that a source crop can replace."""
    passage = (q.get("passage") or q.get("preamble") or file_passage or "").strip()
    stem = fix.get("stem", (passage + "\n\n" + q["stem"]).strip() if passage else q["stem"])
    options = fix.get("options", q["options"])
    if "stem" not in fix:
        if kind == "reading comprehension" and not passage:
            return stem, options, "passage missing (not in text layer)"
        if (q.get("band") == "A" and q.get("section") == "reading"
                and (kind == "gap filling" or q.get("part") == 3)):
            if q.get("text_source") == "ocr":
                if "_" not in stem:
                    return stem, options, "gap blank position unavailable in OCR"
            elif (restored := restore_blank(stem)) is None:
                return stem, options, "gap blank position lost in text layer"
            else:
                stem = restored
    if not 3 <= len(options) <= 4 or any(not o.strip() for o in options):
        return stem, options, f"options count/empty ({len(options)})"
    if not stem and q.get("section") == "reading":
        return stem, options, "empty stem"
    return stem or None, options, None


def crop_spec(directory, q):
    crop = q.get("crop")
    spans = [crop] if isinstance(crop, dict) else (crop or [])
    name = f"q{q['qno']}"
    files = [directory / (f"{name}-{n}.png" if len(spans) > 1 else f"{name}.png")
             for n in range(1, len(spans) + 1)]
    return directory / f"{name}.json", {"dpi": DPI, "spans": spans, "trim": TRIM_PAD}, files


def is_blank(file, threshold=200):
    """True when no pixel is darker than threshold (a white strip between two spans)."""
    try:
        pix = pymupdf.Pixmap(str(file))
    except (RuntimeError, pymupdf.mupdf.FzErrorBase):  # unreadable is not blank; the crop check catches it
        return False
    if pix.alpha:
        pix = pymupdf.Pixmap(pix, 0)
    return not pix.samples.translate(None, bytes(range(threshold, 256)))  # C-speed: any byte left is dark


TRIM_PAD = 12  # px kept above/below the content when white rows are trimmed (DECISIONS #57)


def dark_rows(pix, threshold=200):
    """(first, last) pixel row containing a pixel darker than threshold, or None."""
    whites = bytes(range(threshold, 256))
    stride = pix.stride
    data = pix.samples
    rows = [y for y in range(pix.height) if data[y * stride:(y + 1) * stride].translate(None, whites)]
    return (rows[0], rows[-1]) if rows else None


def trimmed(page, clip):
    """Shrink a full-width clip vertically to its content: only all-white rows are dropped."""
    pix = page.get_pixmap(clip=clip, dpi=DPI)
    rows = dark_rows(pix)
    if not rows:
        return clip  # blank span: is_blank() drops it later
    scale = clip.height / pix.height
    y0 = clip.y0 + max(0, rows[0] - TRIM_PAD) * scale
    y1 = clip.y0 + min(pix.height, rows[1] + 1 + TRIM_PAD) * scale
    return pymupdf.Rect(clip.x0, y0, clip.x1, y1)


def cached(spec):
    index, inputs, files = spec
    # The parent directory already identifies the PDF by its content hash.
    return bool(files and all(f.is_file() for f in files)
                and index.is_file() and read_json(index) == inputs)


def render(doc, spec):
    index, inputs, files = spec
    index.parent.mkdir(parents=True, exist_ok=True)
    index.unlink(missing_ok=True)
    for span, file in zip(inputs["spans"], files):
        page = doc[span["page"] - 1]
        clip = pymupdf.Rect(page.rect.x0, span["y0"], page.rect.x1, span["y1"])
        tmp = file.with_suffix(".tmp.png")
        page.get_pixmap(clip=trimmed(page, clip), dpi=DPI).save(tmp)
        tmp.replace(file)
    write_json(index, inputs)


def run(only=None):
    rendered = reused = 0
    verification = read_verification(DATA / "verification.jsonl")
    for item in pdf_inputs(only):
        directory = PAGES / item["key"]
        questions = directory / "questions.json"
        if not questions.is_file():
            continue
        qs = read_json(questions)
        meta = directory / "meta.json"
        kind = kind_of(read_json(meta)) if meta.is_file() else None
        file_passage = legacy_file_passage(qs, kind)
        pending = []
        for q in qs:
            if not q.get("crop"):
                continue
            text_issue = None
            if q["parse_status"] == "ok":
                fix = text_review(q, verification).get("corrections", {})
                _, _, text_issue = text_candidate(q, kind, file_passage, fix)
            if not needs_crop(q, text_issue):
                continue
            spec = crop_spec(directory / "crops", q)
            if cached(spec):
                reused += 1
            else:
                pending.append(spec)
        if pending:
            with pymupdf.open(item["path"]) as doc:
                for spec in pending:
                    render(doc, spec)
                    rendered += 1
    print(f"crops: {rendered} questions rendered, {reused} reused")
    return rendered, reused
