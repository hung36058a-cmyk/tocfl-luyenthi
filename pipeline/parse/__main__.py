"""python -m pipeline.parse [--only sha12,...] [--steps extract,pages,ocr,questions,crops,audio]"""
import argparse
import sys

from . import audio, crops, extract, ocr, pages, questions

p = argparse.ArgumentParser(prog="python -m pipeline.parse")
p.add_argument("--only", help="comma-separated raw sha12 list to limit processing")
p.add_argument("--steps", default="extract,pages,ocr,questions,crops,audio")
a = p.parse_args()
only = set(a.only.split(",")) if a.only else None
steps = a.steps.split(",")
sys.stdout.reconfigure(encoding="utf-8")
if "extract" in steps:
    extract.run(only)
if "pages" in steps:
    pages.run(only)
if "ocr" in steps:
    ocr.run(only)
if "questions" in steps:
    questions.run(only)
if "crops" in steps:
    crops.run(only)
if "audio" in steps:
    audio.run(only)
