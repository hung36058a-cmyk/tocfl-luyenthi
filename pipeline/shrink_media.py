"""Shrink the bundled media so the app fits on a phone and in an APK/repo.

- Question-page crops: PNG -> WebP (quality 80), paths in data/manifest.json updated to .webp.
- Listening audio: re-encode referenced MP3s to 32 kbps mono 22.05 kHz (speech).

Idempotent: already-shrunk files are skipped. Writes data/manifest.json in place.
"""
import json
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "data" / "manifest.json"
CONTEXT_RE = re.compile(r"context_audio=([^;]+)")


def shrink_image(rel: str) -> str | None:
    if not rel.endswith(".png"):
        return None if Path(ROOT / rel).exists() else rel
    src = ROOT / rel
    dst = src.with_suffix(".webp")
    if not dst.exists():
        with Image.open(src) as image:
            image.convert("RGB").save(dst, "WEBP", quality=80, method=6)
    return dst.relative_to(ROOT).as_posix()


def shrink_audio(rel: str) -> int:
    path = ROOT / rel
    if not path.exists():
        return 0
    before = path.stat().st_size
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=bit_rate", "-of", "default=nw=1:nk=1", str(path)],
        capture_output=True, text=True,
    ).stdout.strip()
    if probe.isdigit() and int(probe) <= 40000:
        return 0  # already shrunk
    tmp = path.with_suffix(".tmp.mp3")
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(path), "-ac", "1", "-ar", "22050",
         "-c:a", "libmp3lame", "-b:a", "32k", str(tmp)],
        check=True,
    )
    tmp.replace(path)
    return before - path.stat().st_size


def main() -> None:
    doc = json.loads(MANIFEST.read_text(encoding="utf-8"))
    items = doc["items"]

    image_paths = sorted({p for item in items for p in item.get("image_paths", [])})
    with ThreadPoolExecutor(max_workers=4) as pool:
        converted = list(pool.map(shrink_image, image_paths))
    changed = 0
    for item in items:
        if not item.get("image_paths"):
            continue
        new_paths = []
        for path in item["image_paths"]:
            target = path[:-4] + ".webp" if path.endswith(".png") else path
            new_paths.append(target)
            changed += target != path
        item["image_paths"] = new_paths
    print(f"images: {len(image_paths)} crops, {changed} paths updated to webp")

    audio = set()
    for item in items:
        if item.get("audio_path"):
            audio.add(item["audio_path"])
        match = CONTEXT_RE.search(item.get("notes") or "")
        if match:
            audio.add(match.group(1))
    saved = 0
    with ThreadPoolExecutor(max_workers=3) as pool:
        for delta in pool.map(shrink_audio, sorted(audio)):
            saved += delta
    print(f"audio: {len(audio)} files, saved {saved / 1e6:.1f} MB")

    MANIFEST.write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf-8")
    # Keep the text-free metadata in sync with the new image paths.
    meta_path = ROOT / "data" / "manifest.meta.json"
    if meta_path.exists():
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        for entry in meta.get("items", []):
            if entry.get("image_paths"):
                entry["image_paths"] = [p[:-4] + ".webp" if p.endswith(".png") else p for p in entry["image_paths"]]
        meta_path.write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
