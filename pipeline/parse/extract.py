"""Step 1: extract .rar/.zip archives from data/raw into data/extracted/<sha12>/ with 7-Zip.

Archives are untrusted: entries are listed first and the whole archive is refused if any
entry path is absolute or escapes the target dir. Nothing extracted is ever executed.
"""
import os
import shutil
import subprocess
from pathlib import PurePosixPath, PureWindowsPath

from .common import EXTRACTED, raw_files, sha256_file, write_json

SEVEN_ZIP = shutil.which("7z") or shutil.which("7zz") or r"C:\Program Files\7-Zip\7z.exe"


def archive_type(path):
    """Detect by magic bytes (6 '.rar' files are really ZIP)."""
    with open(path, "rb") as f:
        head = f.read(8)
    if head.startswith(b"Rar!\x1a\x07"):
        return "rar"
    if head.startswith(b"PK\x03\x04"):
        return "zip"
    return None


def is_safe_entry(name):
    """False for absolute paths, drive letters, or any '..' component."""
    if not name or "\x00" in name:
        return False
    w = PureWindowsPath(name)
    if w.drive or w.root or name.startswith(("/", "\\")):
        return False
    parts = PurePosixPath(name.replace("\\", "/")).parts
    return ".." not in parts


def list_entries(path):
    out = subprocess.run([SEVEN_ZIP, "l", "-slt", "-ba", "-sccUTF-8", str(path)],
                         capture_output=True, check=True).stdout.decode("utf-8", "replace")
    entries, cur = [], {}
    for line in out.splitlines() + [""]:
        if not line.strip():
            if "Path" in cur:
                entries.append(cur)
            cur = {}
        elif " = " in line:
            k, v = line.split(" = ", 1)
            cur[k] = v
    return entries



def fix_names(root):
    """Decode non-UTF-8 (Big5) archive entry names that Python sees with surrogate escapes."""
    for dirpath, dirnames, filenames in os.walk(root, topdown=False):
        for name in filenames + dirnames:
            if not any(0xDC80 <= ord(c) <= 0xDCFF for c in name):
                continue
            raw = os.fsencode(name)
            fixed = None
            for encoding in ("utf-8", "big5", "gbk"):
                try:
                    fixed = raw.decode(encoding)
                    break
                except UnicodeDecodeError:
                    continue
            if fixed is None:
                fixed = raw.decode("utf-8", "replace").replace("\ufffd", "_")
            src = os.path.join(dirpath, name)
            dst = os.path.join(dirpath, fixed)
            if not os.path.exists(dst):
                os.rename(src, dst)


def extract_one(sha12, info):
    dest = EXTRACTED / sha12
    if (dest / "index.json").exists():
        return "skip"
    kind = archive_type(info["path"])
    if kind is None:
        return "not-archive"
    entries = list_entries(info["path"])
    bad = [e["Path"] for e in entries if not is_safe_entry(e["Path"])]
    if bad:
        return f"refused: unsafe entries {bad[:3]}"
    if dest.exists():
        shutil.rmtree(dest)  # leftover from an interrupted run
    tmp = EXTRACTED / (sha12 + ".tmp")
    if tmp.exists():
        shutil.rmtree(tmp)
    tmp.mkdir(parents=True)
    try:
        subprocess.run([SEVEN_ZIP, "x", "-y", "-bd", "-snl-", f"-o{tmp}", str(info["path"])],
                       capture_output=True, check=True)
    except subprocess.CalledProcessError:
        # 7-Zip 23 cannot decode some RAR5 methods (Unsupported Method); unrar handles them.
        shutil.rmtree(tmp, ignore_errors=True)
        tmp.mkdir(parents=True)
        subprocess.run(["unrar", "x", "-y", "-o+", "-p-", str(info["path"]), str(tmp) + "/"],
                       capture_output=True, check=True)
    fix_names(tmp)
    files = []
    for p in sorted(tmp.rglob("*")):
        if p.is_symlink():
            p.unlink()  # never follow links out of the sandbox dir
            continue
        if p.is_file():
            files.append({"path": p.relative_to(tmp).as_posix(), "size": p.stat().st_size,
                          "sha256": sha256_file(p)})
    tmp.rename(dest)
    write_json(dest / "index.json", {
        "parent_file": info["path"].name, "parent_sha256": sha256_file(info["path"]),
        "archive_type": kind, "files": files})
    return f"ok {len(files)} files"


def run(only=None):
    stats = {}
    for sha12, info in raw_files().items():
        if only and sha12 not in only:
            continue
        if not info["name"].lower().endswith((".rar", ".zip")):
            continue
        r = extract_one(sha12, info)
        stats[r.split(" ")[0]] = stats.get(r.split(" ")[0], 0) + 1
        if not r.startswith(("ok", "skip")):
            print(f"extract {sha12} {info['name']}: {r}")
    print("extract:", stats)
    return stats
