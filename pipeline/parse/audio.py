"""Step 4: per-question audio -> data/audio/<exam_id>/<qno>.mp3 + segments.json.

Mapping is by filename only when the archive's per-question files cover exactly the
expected question numbers. A single long file is split with ffmpeg silencedetect only when
the segment count equals the question count. Anything else is recorded as "unmatched";
nothing is cut by guesswork.
"""
import os
import re
import shutil
import subprocess
from pathlib import PurePosixPath

from .common import AUDIO, EXTRACTED, PAGES, raw_files, read_json, write_json

PAPER_AUDIO = re.compile(r"mock(\d*)_Band([ABC])_mp3", re.I)
PAPER_FILE = re.compile(r"^(\d)-(\d{2})(?:-([01]))?$")  # part-qno[-0 context | -1 question]
SILENCE = re.compile(r"silence_(start|end): (-?[\d.]+)")


def link(src, dst):
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists():
        dst.unlink()
    try:
        os.link(src, dst)
    except OSError:
        shutil.copyfile(src, dst)


def duration(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                          "-of", "csv=p=0", str(path)], capture_output=True, text=True).stdout
    try:
        return round(float(out.strip()), 3)
    except ValueError:
        return None


def paper_map(names):
    """{stem: path} -> ({qno: question_file}, {qno: context_file}, problems)."""
    q, ctx, problems = {}, {}, []
    for stem, path in names.items():
        m = PAPER_FILE.match(stem)
        if not m or m.group(2) == "00":
            continue  # intros / part instructions like '0-1', '1-00000…'
        n = int(m.group(2))
        target = ctx if m.group(3) == "0" else q
        if n in target:
            problems.append(f"duplicate file for question {n}")
        target[n] = path
    return q, ctx, problems


def transcript_groups(tr, part_of):
    """Consecutive questions sharing one transcript context -> [[qno, ...], ...] (singles too).
    None when a group crosses a booklet part (grouping not trustworthy)."""
    groups = []
    for q in sorted(tr):
        s = tr[q].get("shared")
        if groups and s and tr[groups[-1][-1]].get("shared") == s:
            if part_of.get(q) != part_of.get(groups[-1][0]):
                return None
            groups[-1].append(q)
        else:
            groups.append([q])
    return groups


def sequence_map(files, groups, part_of, dur):
    """Files with no question numbers in their names, in name order. Sibling exams whose names do
    carry numbers show the layout: per part an intro file, then per group one context file + one
    file per question (a single question: one file); the whole set starts and ends with a short
    clip. Map only when the file count fits that layout exactly (per part for 'P-NN' names) and
    the intro clips sit where expected. -> ({qno: file}, {first qno: context file}) or (None, why)."""
    parts = sorted({part_of[g[0]] for g in groups})
    need = {p: sum(1 if len(g) == 1 else len(g) + 1 for g in groups if part_of[g[0]] == p) for p in parts}
    names = sorted(files)
    if all(re.fullmatch(r"\d-\d+", n) for n in names):  # '1-00000' part intro, '1-01'..: running number
        body = {p: [n for n in names if n.startswith(f"{p}-") and int(n[2:])] for p in parts}
        if any(len(body[p]) != need[p] for p in parts) or len(names) != sum(need.values()) + len(parts) + 2:
            return None, f"file count per part {[len(b) for b in body.values()]} != layout {list(need.values())}"
        seq = [n for p in parts for n in body[p]]
    elif all(n.isdigit() for n in names):
        if len(names) != sum(need.values()) + len(parts) + 2:
            return None, f"{len(names)} files != layout {sum(need.values())} + {len(parts)} part intros + 2"
        intros, i, seq = [0, len(names) - 1], 1, []
        for p in parts:
            intros.append(i)
            seq += names[i + 1:i + 1 + need[p]]
            i += 1 + need[p]
        short = [names[0], names[-1]]
        if any(dur(files[n][0]) > 10 for n in short) or any(dur(files[names[j]][0]) < 60 for j in intros[2:]):
            return None, "intro clips are not where the layout puts them"
    else:
        return None, "mixed filename styles"
    qmap, cmap, it = {}, {}, iter(seq)
    for g in groups:
        if len(g) > 1:
            cmap[g[0]] = files[next(it)]
        for q in g:
            qmap[q] = files[next(it)]
    return qmap, cmap


def segments_from_silences(events, total):
    """silencedetect events [('start', t), ('end', t), ...] -> non-silent (start, end) spans."""
    spans, cur = [], 0.0
    for kind, t in events:
        if kind == "start":
            if t - cur > 0.3:
                spans.append((round(cur, 3), round(t, 3)))
        else:
            cur = t
    if total and total - cur > 0.3:
        spans.append((round(cur, 3), round(total, 3)))
    return spans


def split_long_file(path, n_expected, out_dir):
    out = subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-i", str(path), "-af",
                          "silencedetect=noise=-35dB:d=1.5", "-f", "null", "-"],
                         capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
    spans = segments_from_silences([(k, float(v)) for k, v in SILENCE.findall(out)], duration(path))
    if len(spans) != n_expected:
        return None, len(spans)
    segs = []
    for i, (s, e) in enumerate(spans, 1):
        subprocess.run(["ffmpeg", "-y", "-nostdin", "-v", "error", "-i", str(path), "-ss", str(s),
                        "-to", str(e), "-c", "copy", str(out_dir / f"{i}.mp3")], check=True)
        segs.append({"qno": i, "start": s, "end": e, "method": "silencedetect"})
    return segs, len(spans)


def exam_layout(exam):
    """(transcript {qno: {...}}, {qno: part}) for a paper listening exam, from W2 outputs."""
    tr, part_of = {}, {}
    for p in PAGES.glob("*/transcripts.json"):
        tr.update({int(k): v for k, v in read_json(p).get(exam, {}).items()})
    for p in PAGES.glob("*/questions.json"):
        qs = read_json(p)
        if qs and qs[0].get("exam_id") == exam and not qs[0].get("duplicate_of"):
            part_of.update({q["qno"]: q["part"] for q in qs})
    # booklet part headers can sit on OCR-only pages; the script's are then used
    part_of = {q: part_of.get(q) or tr[q].get("part") for q in tr}
    return tr, part_of


def all_answers():
    ans, audio_ids = {}, {}
    for p in PAGES.glob("*/answers.json"):
        d = read_json(p)
        for exam, a in d["answers"].items():
            ans.setdefault(exam, {}).update({int(k): v for k, v in a.items()})
        audio_ids.update(d.get("audio_ids", {}))
    return ans, audio_ids


def mp3s(sha12):
    idx = EXTRACTED / sha12 / "index.json"
    if not idx.exists():
        return {}
    return {PurePosixPath(f["path"]).stem: (EXTRACTED / sha12 / f["path"], f)
            for f in read_json(idx)["files"] if f["path"].lower().endswith(".mp3")}


def write_exam(exam, segs, unmatched_reason=None):
    out = AUDIO / exam
    rec = {"exam_id": exam, "segments": segs}
    if unmatched_reason:
        rec["method"] = "unmatched"
        rec["reason"] = unmatched_reason
    write_json(out / "segments.json", rec)


def entry(qno, path, f, parent, method, ctx=None):
    seg = {"qno": qno, "start": 0.0, "end": duration(path), "method": method,
           "source_inner_path": f["path"], "source_sha256": f["sha256"], "parent_sha12": parent}
    if ctx:
        seg["context_file"] = f"{qno}-context.mp3"
        seg["context_inner_path"] = ctx[1]["path"]
    return seg


def run(only=None):
    answers, audio_ids = all_answers()
    stats = {"exams_mapped": 0, "exams_unmatched": 0, "segments": 0, "questions_unmatched": 0}
    for sha12, info in raw_files().items():
        if only and sha12 not in only:
            continue
        files = mp3s(sha12)
        if not files:
            continue
        m = PAPER_AUDIO.search(info["name"])
        if m:
            exams = [(f"paper-{m.group(2)}-ls-mock{m.group(1) or 1}", None)]
        else:  # bank: one exam per answer-key file id belonging to this archive
            stems = set(files)
            exams = [(e, stems) for e in answers if e.startswith("bank-") and e[5:] in stems]
        for exam, stems in exams:
            if (AUDIO / exam / "segments.json").exists():
                continue
            # answer-key max qno (keys may skip a misprinted number); 50 when no key
            expected = list(range(1, max(answers.get(exam, {}), default=50) + 1))
            out = AUDIO / exam
            if stems is None:
                qmap, cmap, problems = paper_map(files)
                if len(files) == 1:
                    (path, f), = files.values()
                    out.mkdir(parents=True, exist_ok=True)
                    segs, n = split_long_file(path, len(expected), out)
                    if segs is None:
                        write_exam(exam, [], f"silencedetect found {n} segments, expected {len(expected)}")
                        stats["exams_unmatched"] += 1
                        stats["questions_unmatched"] += len(expected)
                    else:
                        write_exam(exam, segs)
                        stats["exams_mapped"] += 1
                        stats["segments"] += len(segs)
                    continue
                method = "filename"
                if problems or sorted(qmap) != expected:
                    names = sorted(files)
                    got = (f"filenames give question numbers {min(qmap)}..{max(qmap)}" if qmap
                           else "filenames are plain sequence numbers, not part-qno")
                    tr, part_of = exam_layout(exam)
                    groups = (transcript_groups(tr, part_of)
                              if sorted(tr) == expected and set(part_of) >= set(expected) else None)
                    qmap, cmap = sequence_map(files, groups, part_of, duration) if groups else (
                        None, "no transcript/booklet layout covering every question")
                    method = "sequence"
                    if qmap is None:
                        write_exam(exam, [], "; ".join(problems) or
                                   f"{got} ({len(files)} files: {names[0]}..{names[-1]}), "
                                   f"expected {len(expected)} questions; sequence layout: {cmap}")
                        stats["exams_unmatched"] += 1
                        stats["questions_unmatched"] += len(expected)
                        continue
            else:
                qmap, cmap, method = {}, {}, "filename"
                own = exam[5:]
                for q in expected:
                    aid = audio_ids.get(f"{exam}#{q}") or (own if len(expected) == 1 else None)
                    if aid in files:
                        qmap[q] = files[aid]
                if len(expected) > 1 and own in files and own not in {audio_ids.get(f"{exam}#{q}") for q in expected}:
                    cmap = {q: files[own] for q in expected[:1]}  # group intro/dialogue
            segs = []
            for q in expected:
                if q not in qmap:
                    stats["questions_unmatched"] += 1
                    continue
                path, f = qmap[q]
                link(path, out / f"{q}.mp3")
                if q in cmap:
                    link(cmap[q][0], out / f"{q}-context.mp3")
                segs.append(entry(q, path, f, sha12, method, cmap.get(q)))
            missing = [q for q in expected if q not in qmap]
            write_exam(exam, segs, f"no audio file for questions {missing}" if missing and not segs else None)
            if (missing and segs) or method == "sequence":
                read = read_json(out / "segments.json")
                if missing and segs:
                    read["missing_qnos"] = missing
                if method == "sequence":
                    read["method"] = "sequence"
                    read["method_note"] = ("filenames carry no question numbers; files taken in name order "
                                           "against the transcript groups (DECISIONS #31)")
                write_json(out / "segments.json", read)
            stats["exams_mapped" if segs else "exams_unmatched"] += 1
            stats["segments"] += len(segs)
    print("audio:", stats)
    return stats
