"""Shared paths and helpers for the parse pipeline."""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"
RAW = DATA / "raw"
EXTRACTED = DATA / "extracted"
PAGES = DATA / "pages"
AUDIO = DATA / "audio"


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def write_json(path, obj):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(path)


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def raw_files():
    """{sha12: {"path", "name", "source"}} for every downloaded raw file, joined with sources.json."""
    sources = {s["expected_sha256"][:12]: s for s in read_json(DATA / "sources.json")}
    out = {}
    for p in sorted(RAW.iterdir()):
        if p.name == "fetch-log.jsonl" or p.name.startswith(".") or "-" not in p.name:
            continue
        sha12, name = p.name.split("-", 1)
        out[sha12] = {"path": p, "name": name, "source": sources.get(sha12, {})}
    return out
