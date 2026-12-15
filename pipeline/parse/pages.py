"""Step 2: per-page text + 150 dpi PNG for every PDF (raw or extracted from an archive)."""
import pymupdf

from .common import EXTRACTED, PAGES, raw_files, read_json, write_json

DPI = 150


def pdf_inputs(only=None):
    """Yield dicts describing every PDF with its provenance. key = sha12 of the PDF itself."""
    for sha12, info in raw_files().items():
        if only and sha12 not in only:
            continue
        if info["name"].lower().endswith(".pdf"):
            yield {"key": sha12, "path": info["path"], "name": info["name"], "parent_sha12": None,
                   "inner_path": None, "source": info["source"]}
        idx = EXTRACTED / sha12 / "index.json"
        if idx.exists():
            for f in read_json(idx)["files"]:
                if f["path"].lower().endswith(".pdf"):
                    yield {"key": f["sha256"][:12], "path": EXTRACTED / sha12 / f["path"],
                           "name": f["path"].rsplit("/", 1)[-1], "parent_sha12": sha12,
                           "inner_path": f["path"], "sha256": f["sha256"], "source": info["source"]}


def process_pdf(item):
    """PyMuPDF text, pdfplumber fallback for empty pages; pages still empty need OCR."""
    out = PAGES / item["key"]
    meta_path = out / "meta.json"
    if meta_path.exists():
        return read_json(meta_path)
    out.mkdir(parents=True, exist_ok=True)
    doc = pymupdf.open(item["path"])
    no_text = []
    plumber = None
    for i, page in enumerate(doc, 1):
        t = page.get_text()
        if not t.strip():
            if plumber is None:
                import pdfplumber
                plumber = pdfplumber.open(item["path"])
            t = plumber.pages[i - 1].extract_text() or ""
        if not t.strip():
            no_text.append(i)
        (out / f"p{i:03d}.txt").write_text(t, encoding="utf-8")
        page.get_pixmap(dpi=DPI).save(out / f"p{i:03d}.png")
    if plumber:
        plumber.close()
    meta = {"file": item["name"], "pages": doc.page_count, "needs_ocr_pages": no_text,
            "parent_sha12": item["parent_sha12"], "inner_path": item["inner_path"],
            "source_id": item["source"].get("id"), "band": item["source"].get("band"),
            "skill": item["source"].get("skill"), "collection": item["source"].get("collection")}
    write_json(meta_path, meta)  # written last: marks the PDF as done (idempotency)
    return meta


def run(only=None):
    n_pdf = n_pages = 0
    ocr = []
    for item in pdf_inputs(only):
        m = process_pdf(item)
        n_pdf += 1
        n_pages += m["pages"]
        if m["needs_ocr_pages"]:
            ocr.append((item["key"], m["file"], m["needs_ocr_pages"]))
    write_json(PAGES / "needs_ocr.json", [{"key": k, "file": f, "pages": p} for k, f, p in ocr])
    print(f"pages: {n_pdf} PDFs, {n_pages} pages, {len(ocr)} PDFs with pages lacking a text layer")
    return n_pdf, n_pages, ocr
