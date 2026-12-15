"""Build the offline Chinese-Vietnamese glossary used by the app.

Input:  data/manifest.json (bank built from the official sources), data/CVDICT.u8
        (CVDICT, CC BY-SA 4.0 — https://github.com/ph0ngp/CVDICT, derived from CC-CEDICT).
Output: data/vocab.raw.json  [[word, meaning], ...]  (pinyin is added by app/scripts/build-vocab.mjs)

The glossary only keeps words that actually appear in the item bank (stem, options, transcript),
segmented with longest-match against the dictionary. No definitions are invented.
"""
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "data" / "manifest.json"
CVDICT = ROOT / "data" / "CVDICT.u8"
OUT = ROOT / "data" / "vocab.raw.json"

MAX_WORD = 19
ENTRY = re.compile(r"^(\S+) (\S+) \[([^\]]*)\] /(.*)/\s*$")


def load_dictionary(path: Path) -> dict[str, str]:
    entries: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        match = ENTRY.match(line)
        if not match:
            continue
        traditional, _simplified, _pinyin, definitions = match.groups()
        glosses = [part.strip() for part in definitions.split("/") if part.strip()]
        if not glosses:
            continue
        meaning = "; ".join(glosses[:3])
        if len(meaning) > 180:
            meaning = meaning[:177].rstrip() + "…"
        entries.setdefault(traditional, meaning)
    return entries


def bank_texts(items: list[dict]) -> list[str]:
    texts: list[str] = []
    for item in items:
        if item.get("stem"):
            texts.append(item["stem"])
        if not item.get("image_paths"):
            texts.extend(option for option in item.get("options", []) if isinstance(option, str))
        if item.get("transcript"):
            texts.append(item["transcript"])
    return texts


def count_words(texts: list[str], entries: dict[str, str]) -> Counter:
    counts: Counter = Counter()
    for text in texts:
        index = 0
        length = len(text)
        while index < length:
            matched = None
            for size in range(min(MAX_WORD, length - index), 1, -1):
                candidate = text[index:index + size]
                if candidate in entries:
                    matched = candidate
                    break
            if matched:
                counts[matched] += 1
                index += len(matched)
            else:
                char = text[index]
                if char in entries:
                    counts[char] += 1
                index += 1
    return counts


def main() -> None:
    items = json.loads(MANIFEST.read_text(encoding="utf-8"))["items"]
    entries = load_dictionary(CVDICT)
    counts = count_words(bank_texts(items), entries)
    words = [
        [word, entries[word]]
        for word, count in counts.most_common()
        if (len(word) >= 2 or count >= 3)
    ]
    OUT.write_text(json.dumps({"words": words}, ensure_ascii=False), encoding="utf-8")
    print(f"vocab: {len(words)} words from {len(items)} items -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
