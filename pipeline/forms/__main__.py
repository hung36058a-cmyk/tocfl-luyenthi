"""Build data/forms.json from the local item bank."""

import argparse
import json
import logging
from pathlib import Path

from . import generate


def main():
    root = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, default=root / "data" / "manifest.json")
    parser.add_argument("--output", type=Path, default=root / "data" / "forms.json")
    args = parser.parse_args()
    logging.basicConfig(level=logging.WARNING, format="%(levelname)s: %(message)s")
    try:
        result = generate(args.manifest)
    except (OSError, ValueError, KeyError) as exc:
        parser.exit(1, f"{exc}\n")
    staging = args.output.with_suffix(args.output.suffix + ".tmp")
    staging.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8", newline="\n")
    staging.replace(args.output)
    print(json.dumps(result["stats"], indent=2))


if __name__ == "__main__":
    main()
