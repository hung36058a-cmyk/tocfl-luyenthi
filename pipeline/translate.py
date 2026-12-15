"""Offline Vietnamese translations for the item bank (stem, options, listening transcript).

Uses the open Argos Translate Opus models (zt->en and en->vi) through CTranslate2 directly for
speed. Every string is translated once and shared between items. Output: data/translations.json

Usage: python -m pipeline.translate [--manifest data/manifest.json]
Requires: pip install argostranslate && argos packages zt-en, en-vi installed.
"""
import argparse
import json
import os
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "data" / "manifest.json"
OUT = ROOT / "data" / "translations.json"

SPLIT_RE = re.compile(r"(?<=[。！？!?；;])")
MAX_CHUNK = 180


def argos_package(from_code: str, to_code: str):
    from argostranslate import package

    for pkg in package.get_installed_packages():
        if pkg.from_code == from_code and pkg.to_code == to_code:
            return pkg
    raise SystemExit(f"missing Argos package {from_code}->{to_code}")


class PivotTranslator:
    def __init__(self):
        import ctranslate2

        self.pairs = []
        for src, dst in (("zt", "en"), ("en", "vi")):
            pkg = argos_package(src, dst)
            translator = ctranslate2.Translator(
                str(pkg.package_path / "model"), device="cpu",
                intra_threads=min(4, os.cpu_count() or 4), compute_type="auto",
            )
            self.pairs.append((pkg.tokenizer, translator))

    def _translate(self, tokenizer, translator, texts: list[str], batch_size: int = 256) -> list[str]:
        # Sort by length so one long sentence does not pad a whole batch; map the results back.
        order = sorted(range(len(texts)), key=lambda i: len(texts[i]))
        results: list[str] = [""] * len(texts)
        for start in range(0, len(order), batch_size):
            indices = order[start:start + batch_size]
            batch = [tokenizer.encode(texts[i]) for i in indices]
            outputs = translator.translate_batch(
                batch, beam_size=1, max_batch_size=batch_size, batch_type="examples",
                replace_unknowns=True, length_penalty=0.2,
            )
            for index, out in zip(indices, outputs):
                results[index] = tokenizer.decode(out.hypotheses[0]).strip()
        return results

    def translate(self, texts: list[str]) -> list[str]:
        current = texts
        for tokenizer, translator in self.pairs:
            current = self._translate(tokenizer, translator, current)
        return current


def split_text(text: str) -> list[str]:
    """Split into translatable sentences; keep blank lines as empty strings."""
    pieces: list[str] = []
    for line in text.split("\n"):
        stripped = line.strip()
        if not stripped:
            pieces.append("")
            continue
        for sentence in SPLIT_RE.split(stripped):
            sentence = sentence.strip()
            if not sentence:
                continue
            while len(sentence) > MAX_CHUNK:
                cut = sentence.rfind("，", 0, MAX_CHUNK)
                if cut <= 0:
                    cut = MAX_CHUNK
                pieces.append(sentence[:cut + 1])
                sentence = sentence[cut + 1:].strip()
            if sentence:
                pieces.append(sentence)
    return pieces


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", default=str(MANIFEST))
    parser.add_argument("--out", default=str(OUT))
    args = parser.parse_args(argv)

    manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
    items = manifest["items"]

    # Collect unique Chinese strings from the fields the app actually shows.
    strings: dict[str, None] = {}

    def add(text):
        if text and text.strip() and re.search(r"[\u4e00-\u9fff]", text):
            strings.setdefault(text, None)

    for item in items:
        add(item.get("stem") or "")
        if not item.get("image_paths"):
            for option in item.get("options", []):
                if len(option.strip()) > 1:
                    add(option)
        add(item.get("transcript") or "")

    unique = list(strings)
    print(f"translate: {len(unique)} unique strings", flush=True)

    sentence_map: dict[str, None] = {}
    per_string: list[list[str]] = []
    for text in unique:
        pieces = split_text(text)
        per_string.append(pieces)
        for piece in pieces:
            if piece:
                sentence_map.setdefault(piece, None)

    sentences = list(sentence_map)
    print(f"translate: {len(sentences)} sentences ({sum(len(s) for s in sentences)} chars)", flush=True)

    translator = PivotTranslator()
    started = time.time()
    translated: list[str] = []
    batch = 1000
    for start in range(0, len(sentences), batch):
        translated.extend(translator.translate(sentences[start:start + batch]))
        done = min(start + batch, len(sentences))
        if done % batch == 0 or done == len(sentences):
            rate = done / max(0.01, time.time() - started)
            print(f"  {done}/{len(sentences)} sentences  ({rate:.1f}/s)", flush=True)

    lookup = dict(zip(sentences, translated))
    string_vi: dict[str, str] = {}
    for text, pieces in zip(unique, per_string):
        lines: list[str] = []
        buffer: list[str] = []
        for piece in pieces:
            if piece == "":
                if buffer:
                    lines.append(" ".join(buffer))
                    buffer = []
                lines.append("")
            else:
                buffer.append(lookup.get(piece, piece))
        if buffer:
            lines.append(" ".join(buffer))
        string_vi[text] = "\n".join(line for line in lines).strip()

    out: dict[str, dict] = {}
    for item in items:
        entry: dict[str, object] = {}
        stem = item.get("stem") or ""
        if stem in string_vi:
            entry["s"] = string_vi[stem]
        if not item.get("image_paths"):
            options = [string_vi.get(option, "") for option in item.get("options", [])]
            if any(options):
                entry["o"] = options
        transcript = item.get("transcript") or ""
        if transcript in string_vi:
            entry["t"] = string_vi[transcript]
        if entry:
            out[item["id"]] = entry

    Path(args.out).write_text(json.dumps({"items": out}, ensure_ascii=False), encoding="utf-8")
    print(f"translate: wrote {len(out)} items -> {args.out}")


if __name__ == "__main__":
    main()
