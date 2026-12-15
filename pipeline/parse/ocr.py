"""OCR fallback for PDF pages without a text layer (Tesseract via subprocess, chi_tra).

Pages are rendered at 300 dpi. The sidecar keeps the Tesseract TSV words, boxes, and confidences.
The booklet parser receives the recognized words as lines positioned in PDF points.
"""
import csv
import functools
import io
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from statistics import median
from threading import Lock

import pymupdf

DPI = 300
LANG = "chi_tra"
PSMS = (6, 4)  # 6 = uniform block (keeps rows whole); 4 tried when 6 scores below LOW_CONF
LOW_CONF = 80  # page mean word confidence below this -> questions on it are uncertain (DECISIONS)
DEFAULT_EXE = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
DEFAULT_TESSDATA = r"C:\Users\ADMIN\tessdata"
SPACE_GAP = 0.4  # word gap > this × line height -> a space between the words
SPLIT_GAP = 2.0  # word gap > this × line height -> separate line pieces (columns, like PyMuPDF)
RENDER_LOCK = Lock()  # PyMuPDF calls must not run concurrently in Python threads.


def tesseract_exe():
    """Tesseract on PATH, else the default Windows install path; None if missing."""
    return shutil.which("tesseract") or (DEFAULT_EXE if Path(DEFAULT_EXE).is_file() else None)


def tessdata():
    return os.environ.get("TESSDATA_PREFIX") or DEFAULT_TESSDATA


def _run(args):
    env = dict(os.environ, TESSDATA_PREFIX=tessdata(), OMP_THREAD_LIMIT="1")
    return subprocess.run([tesseract_exe(), *args], capture_output=True, env=env, check=True)


@functools.lru_cache(maxsize=None)
def version():
    out = _run(["--version"])
    return (out.stdout or out.stderr).decode("utf-8", "replace").split()[1]


def available():
    """True when tesseract runs and the chi_tra language data is present."""
    if not tesseract_exe():
        return False
    try:
        return LANG in _run(["--list-langs"]).stdout.decode("utf-8", "replace").split()
    except (OSError, subprocess.CalledProcessError):
        return False


def tsv_words(png, psm):
    """-> [{block, par, line, left, top, width, height, conf, text}] for non-empty words (pixels)."""
    out = _run([str(png), "stdout", "-l", LANG, "--psm", str(psm), "-c", "tessedit_create_tsv=1"]).stdout.decode("utf-8")
    words = []
    for r in csv.DictReader(io.StringIO(out), delimiter="\t", quoting=csv.QUOTE_NONE):
        if r.get("level") == "5" and (r.get("text") or "").strip():
            words.append({k: int(r[k]) for k in ("block_num", "par_num", "line_num", "left", "top",
                                                 "width", "height")}
                         | {"conf": float(r["conf"]), "text": r["text"].strip()})
    return words


def words_to_lines(words, pno, scale=72 / DPI):
    """Group TSV words into lines (PDF points). A line is split where the gap between two words is
    wider than SPLIT_GAP × line height (separate columns); words closer than SPACE_GAP × height are
    joined without a space (Chinese)."""
    rows = {}
    for w in words:
        rows.setdefault((w["block_num"], w["par_num"], w["line_num"]), []).append(w)
    out = []
    for ws in rows.values():
        ws.sort(key=lambda w: w["left"])
        h = max(w["height"] for w in ws)
        pieces = [[ws[0]]]
        for prev, w in zip(ws, ws[1:]):
            gap = w["left"] - (prev["left"] + prev["width"])
            if gap > SPLIT_GAP * h:
                pieces.append([w])
            else:
                pieces[-1].append(w)
        for p in pieces:
            text = p[0]["text"]
            for prev, w in zip(p, p[1:]):
                gap = w["left"] - (prev["left"] + prev["width"])
                text += (" " if gap > SPACE_GAP * h else "") + w["text"]
            x0 = min(w["left"] for w in p)
            y0 = min(w["top"] for w in p)
            out.append({"page": pno, "x": x0 * scale, "y": y0 * scale,
                        "x1": max(w["left"] + w["width"] for w in p) * scale,
                        "y1": max(w["top"] + w["height"] for w in p) * scale,
                        "text": text, "conf": round(sum(w["conf"] for w in p) / len(p), 1),
                        "n_words": len(p)})
    return sorted(out, key=lambda l: (l["y"], l["x"]))


def mean_conf(words):
    return sum(w["conf"] for w in words) / len(words) if words else 0.0


def ocr_png(png):
    """Return the selected TSV words, PSM and mean word confidence."""
    best = None
    for psm in PSMS:
        words = tsv_words(png, psm)
        res = (words, psm, mean_conf(words))
        if best is None or res[2] > best[2]:
            best = res
        if best[2] >= LOW_CONF:
            break
    return best


def ocr_page(pdf_path, pno, out_dir):
    """OCR page pno (1-based) of a PDF; writes p<NNN>.txt and p<NNN>.ocr.json in out_dir.
    Reuses complete output made with the same OCR settings."""
    from .common import read_json, write_json
    out_dir = Path(out_dir)
    meta_path = out_dir / f"p{pno:03d}.ocr.json"
    txt_path = out_dir / f"p{pno:03d}.txt"
    config = {"engine": "tesseract", "version": version(), "lang": LANG, "dpi": DPI,
              "psm_order": list(PSMS), "low_conf": LOW_CONF}
    if meta_path.exists() and txt_path.exists():
        cached = read_json(meta_path)
        if "words" in cached and all(cached.get(k) == v for k, v in config.items()):
            return cached
    out_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        png = Path(tmp) / "page.png"
        with RENDER_LOCK, pymupdf.open(pdf_path) as doc:
            doc[pno - 1].get_pixmap(dpi=DPI).save(png)
        words, psm, conf = ocr_png(png)
    lines = words_to_lines(words, pno)
    tmp_text = txt_path.with_suffix(".txt.tmp")
    tmp_text.write_text("\n".join(l["text"] for l in lines), encoding="utf-8")
    tmp_text.replace(txt_path)
    meta = {**config, "psm": psm, "mean_conf": conf, "words": words}
    write_json(meta_path, meta)
    return meta


def run(only=None):
    """OCR the pages identified by the page extraction step, with a per-page cache."""
    from concurrent.futures import ThreadPoolExecutor

    from .common import PAGES, read_json
    from .pages import pdf_inputs
    if not available():
        print(f"ocr: tesseract with {LANG} not found (PATH, {DEFAULT_EXE}, TESSDATA_PREFIX={tessdata()}); "
              "pages without a text layer stay unparsed")
        return []
    jobs = {}
    for item in pdf_inputs(only):
        out = PAGES / item["key"]
        for pno in read_json(out / "meta.json")["needs_ocr_pages"]:
            jobs.setdefault((item["key"], pno), (item["path"], pno, out))
    version()
    with ThreadPoolExecutor(max_workers=min(os.cpu_count() or 4, 8)) as ex:
        metas = list(ex.map(lambda job: ocr_page(*job), jobs.values()))
    confs = sorted(m["mean_conf"] for m in metas)
    if confs:
        print(f"ocr: {len(metas)} pages, mean_conf min {confs[0]:.1f} median {median(confs):.1f} "
              f"max {confs[-1]:.1f}, below {LOW_CONF}: {sum(c < LOW_CONF for c in confs)}")
        print(f"ocr: no words {sum(not m['words'] for m in metas)}; confidence bins "
              f"[0,50) {sum(c < 50 for c in confs)}, [50,80) {sum(50 <= c < 80 for c in confs)}, "
              f"[80,90) {sum(80 <= c < 90 for c in confs)}, [90,100] {sum(c >= 90 for c in confs)}; "
              f"PSM 6 {sum(m['psm'] == 6 for m in metas)}, PSM 4 {sum(m['psm'] == 4 for m in metas)}")
    return metas
