"""W1 Harvester: dò trang 模擬試題 của SC-TOP, tải file, băm sha256, ghi sources.json + fetch-log.

File tải về là dữ liệu không tin cậy: chỉ đọc byte để băm/ghi, không bao giờ mở/chạy/giải nén ở đây.
"""
from __future__ import annotations

import hashlib
import json
import re
import shutil
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote, urljoin, urlparse

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"
RAW = DATA / "raw"
INBOX = DATA / "inbox"
PAGES = DATA / "pages"
SOURCES = DATA / "sources.json"
FETCH_LOG = RAW / "fetch-log.jsonl"

BASE = "https://tocfl.edu.tw/tocfl/index.php/exam/test/page/1"
# Hai tab của trang "華語文能力測驗 免費下載試題": đề giấy (第1–5輯) và đề dạng ngân hàng (2024+).
PAGES_TO_SCAN = {
    "paper": BASE + "?pressBtn=(%E9%A1%8C%E6%9C%AC)",  # 題本
    "bank": BASE + "?pressBtn=(%E9%A1%8C%E5%BA%AB)",  # 題庫
}
LICENSE_NOTE = (
    "© 國家華語測驗推動工作委員會 (SC-TOP). 本題庫版權為華測會所有，僅供學習使用，不可作為營利用途。"
    " Không phân phối lại (ADR 0002). Xem docs/SOURCES.md"
)
UA = "tocfl-cat-harvester/0.1 (non-commercial study tool)"
CHUNK = 1 << 20
# Bản ngôn ngữ khác của Band A chỉ khác phần hướng dẫn; giữ bản _en.
OTHER_LANGS = re.compile(r"_(ja|ko|fr|spa|ger|tha|vie|id)(_|\.)")


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(CHUNK), b""):
            h.update(block)
    return h.hexdigest()


def safe_name(name: str) -> str:
    return re.sub(r"[^\w.\-]", "_", name)


def raw_path(sha: str, name: str) -> Path:
    return RAW / f"{sha[:12]}-{safe_name(name)}"


def find_raw(sha: str, verify: bool = True) -> Path | None:
    for p in RAW.glob(f"{sha[:12]}-*"):
        if not verify or sha256_file(p) == sha:
            return p
    return None


def kind_of(name: str) -> str:
    n = name.lower()
    if n.endswith(".pdf"):
        return "pdf"
    if n.endswith(".xlsx"):
        return "xlsx"
    if "mp3" in n:
        return "audio"
    return "archive"


def classify(url: str, collection: str) -> dict | None:
    """Trả về metadata nếu URL là file cần lấy (Band A/B/C, bản phồn thể), ngược lại None."""
    path = urlparse(url).path
    name = unquote(path.rsplit("/", 1)[-1])
    low = name.lower()
    if collection == "bank":
        m = re.match(r"([ABC])_([LR])_(.+)_(T|MP3|Answer|Listening Script)\.(rar|xlsx)$", name)
        if not m:
            return None  # bỏ Novice, bản giản thể _S, trang hướng dẫn
        band, skill = m.group(1), {"L": "listening", "R": "reading"}[m.group(2)]
    else:
        m = re.search(r"Band([ABC])", name) or re.match(r"(?:\d_)?Table\d_\w+_([ABC])\.pdf$", name)
        if not m or "answer_sheet" in low or OTHER_LANGS.search(low):
            return None
        if re.search(r"_s(_\d+)?\.pdf$", low):
            return None  # giản thể
        band = m.group(1)
        skill = "listening" if ("ls_" in low or "listening" in low or "mp3" in low) else "reading"
    rel = path.split("/assets/files/", 1)[-1]
    return {
        "id": safe_name(f"{collection}-{rel.replace('/', '-')}").lower(),
        "url": url,
        "band": band,
        "kind": kind_of(name),
        "skill": skill,
        "collection": collection,
        "license_note": LICENSE_NOTE,
        "expected_sha256": None,
    }


def discover(session) -> list[dict]:
    found: dict[str, dict] = {}
    PAGES.mkdir(parents=True, exist_ok=True)
    for collection, page in PAGES_TO_SCAN.items():
        r = session.get(page, timeout=60)
        r.raise_for_status()
        (PAGES / f"mock-{collection}.html").write_bytes(r.content)
        for href in re.findall(r'href="([^"]*/assets/files/[^"]+)"', r.text):
            url = urljoin(page, href.replace("&amp;", "&"))
            meta = classify(url, collection)
            if meta:
                found.setdefault(meta["url"], meta)
    return list(found.values())


def load_sources() -> list[dict]:
    return json.loads(SOURCES.read_text(encoding="utf-8")) if SOURCES.exists() else []


def save_sources(sources: list[dict]) -> None:
    SOURCES.write_text(json.dumps(sources, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def merge(sources: list[dict], new: list[dict]) -> list[dict]:
    by_url = {s["url"]: s for s in sources}
    for n in new:
        by_url.setdefault(n["url"], n)  # giữ expected_sha256 đã ghim
    return list(by_url.values())


def log(entry: dict) -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    with open(FETCH_LOG, "a", encoding="utf-8") as f:
        f.write(json.dumps(entry, ensure_ascii=False) + "\n")


def store(tmp: Path, name: str) -> tuple[Path, str, int]:
    """Chuyển file tạm vào data/raw/<sha12>-<tên>; nếu hash đã có thì bỏ bản tạm."""
    sha, size = sha256_file(tmp), tmp.stat().st_size
    existing = find_raw(sha)
    if existing:
        tmp.unlink()
        return existing, sha, size
    dest = raw_path(sha, name)
    tmp.replace(dest)
    return dest, sha, size


def fetch(session, src: dict) -> bool:
    """Trả True nếu đã gọi mạng (để nghỉ giữa các lần tải)."""
    url = src["url"]
    # shortcut: tin tiền tố sha[:12] trong tên file thay vì băm lại ~3 GB mỗi lần; cần kiểm toàn vẹn thì gọi find_raw(verify=True)
    if src.get("expected_sha256") and find_raw(src["expected_sha256"], verify=False):
        return False  # đã có file, không tải lại
    name = unquote(urlparse(url).path.rsplit("/", 1)[-1])
    tmp = RAW / f".part-{safe_name(name)}"
    entry = {"url": url, "file": None, "sha256": None, "bytes": 0, "fetched_at": now_iso()}
    try:
        with session.get(url, stream=True, timeout=120) as r:
            if r.status_code != 200:
                raise RuntimeError(f"HTTP {r.status_code}")
            ctype = r.headers.get("Content-Type", "")
            if "text/html" in ctype:
                raise RuntimeError(f"nhận HTML thay vì file ({ctype}) - có thể bị chặn/login")
            with open(tmp, "wb") as f:
                for block in r.iter_content(CHUNK):
                    f.write(block)
        dest, sha, size = store(tmp, name)
    except Exception as e:  # noqa: BLE001 - ghi lỗi rồi đi tiếp file khác
        tmp.unlink(missing_ok=True)
        log({**entry, "status": f"error: {e}"})
        print(f"  LỖI {url}: {e}", file=sys.stderr)
        return True
    status = "ok"
    if src.get("expected_sha256") and src["expected_sha256"] != sha:
        status = "hash_mismatch"  # nguồn đổi nội dung; giữ hash cũ, để người xem quyết
    else:
        src["expected_sha256"] = sha
    log({**entry, "file": dest.relative_to(ROOT).as_posix(), "sha256": sha, "bytes": size, "status": status})
    print(f"  {status} {size:>12,} {dest.name}")
    return True


def scan_inbox(sources: list[dict], inbox: Path = INBOX) -> list[dict]:
    """Băm mọi file trong data/inbox/, chép vào data/raw/, đăng ký nguồn inbox://<tên>."""
    RAW.mkdir(parents=True, exist_ok=True)
    by_url = {s["url"]: s for s in sources}
    for p in sorted(inbox.iterdir()) if inbox.exists() else []:
        if not p.is_file() or p.name.startswith("."):
            continue
        url = f"inbox://{p.name}"
        sha = sha256_file(p)
        if by_url.get(url, {}).get("expected_sha256") == sha and find_raw(sha):
            continue
        dest = find_raw(sha)
        if not dest:
            dest = raw_path(sha, p.name)
            shutil.copyfile(p, dest)
        m = re.search(r"Band[ _-]?([ABC])\b|^([ABC])_", p.name)
        by_url[url] = {
            "id": safe_name(f"inbox-{p.name}").lower(),
            "url": url,
            "band": (m.group(1) or m.group(2)) if m else None,
            "kind": kind_of(p.name),
            "license_note": "Người dùng tự đặt vào data/inbox/; nguồn gốc/điều kiện do người dùng chịu trách nhiệm.",
            "expected_sha256": sha,
        }
        log({"url": url, "file": dest.relative_to(ROOT).as_posix() if dest.is_relative_to(ROOT) else str(dest),
             "sha256": sha, "bytes": p.stat().st_size, "fetched_at": now_iso(), "status": "inbox"})
    return list(by_url.values())


def main(argv: list[str] | None = None) -> int:
    import requests

    argv = sys.argv[1:] if argv is None else argv
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")  # console Windows cp1252 làm vỡ print tiếng Việt
    RAW.mkdir(parents=True, exist_ok=True)
    session = requests.Session()
    session.headers["User-Agent"] = UA
    sources = load_sources()
    if "--no-discover" not in argv:
        try:
            sources = merge(sources, discover(session))
        except Exception as e:  # noqa: BLE001 - mất mạng/bị chặn: vẫn chạy với sources.json cũ
            print(f"Không dò được trang nguồn: {e}", file=sys.stderr)
        save_sources(sources)
    for src in sources:
        if src["url"].startswith("http") and fetch(session, src):
            save_sources(sources)  # lưu sau mỗi file để dừng giữa chừng không mất hash
            time.sleep(1)  # lịch sự với server
    sources = scan_inbox(sources)
    save_sources(sources)
    n_ok = sum(1 for s in sources if s.get("expected_sha256"))
    print(f"Xong: {n_ok}/{len(sources)} nguồn có hash.")
    return 0
