"""Assemble reproducible fixed forms from a QA manifest."""

import hashlib
import json
import logging
import re
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass
from itertools import combinations
from pathlib import Path
from statistics import mean

from .blueprint import BLUEPRINT, PART_KINDS

SEED = 20261209
FORM_COUNT = 80
SECTION_SIZE = 50
OVERLAP_LIMIT = 15
DIFFICULTY_TOLERANCE = 0.15
LOG = logging.getLogger(__name__)


@dataclass(frozen=True)
class Block:
    part: int
    ids: tuple
    keys: frozenset
    sum_b: float
    verified: int

    @property
    def size(self):
        return len(self.ids)


def content_key(item):
    def normalize(text):
        return "".join(unicodedata.normalize("NFKC", text or "").lower().split())

    if item.get("image_paths"):  # crop items share stem "" and bare labels; the crop is the content
        return tuple(item["image_paths"])
    return tuple(normalize(text) for text in (item.get("stem"), *item["options"]))


def question_order(item):
    match = re.search(r"-q(\d+)$", item["id"])
    return (int(match[1]) if match else float("inf"), item["id"])


def collect(items):
    groups = defaultdict(list)
    difficulties = defaultdict(dict)
    seen = set()
    for item in items:
        item_id = item["id"]
        if item_id in seen:
            raise ValueError(f"duplicate manifest id: {item_id}")
        seen.add(item_id)
        band, section = item["band"], item["section"]
        kind = str(item["part"]).strip().lower()
        parts = BLUEPRINT[band][section]
        part = int(kind) if kind in ("1", "2", "3", "4", "5") else PART_KINDS[band][section].get(kind, 0)
        if not 1 <= part <= len(parts):
            LOG.warning("Skipping %s with unknown part %r for %s %s", item_id, kind, band, section)
            part = 0
        else:
            difficulties[band, section][item_id] = item["irt"]["b"]
        note = re.search(r"(?:^|;)\s*group=([^;]+)", item.get("notes") or "")
        group = (item.get("exam_id"), note[1].strip()) if note else (None, item_id)
        groups[band, section, group].append((part, item))

    blocks = defaultdict(list)
    for (band, section, _), members in groups.items():
        parts = {part for part, _ in members}
        ordered = sorted((item for _, item in members), key=question_order)
        ids = tuple(item["id"] for item in ordered)
        keys = frozenset(map(content_key, ordered))
        if len(parts) != 1 or 0 in parts or len(keys) != len(ids):
            if len(ids) > 1:
                LOG.warning("Skipping unusable testlet starting at %s", ids[0])
            continue
        blocks[band, section].append(Block(
            parts.pop(), ids, keys, sum(item["irt"]["b"] for item in ordered),
            sum(item.get("verified") is True for item in ordered),
        ))
    return blocks, difficulties


def reachable_sizes(blocks):
    """Bit n means some subset of whole blocks has size n (ignoring mutual text collisions)."""
    sizes = 1
    for block in blocks:
        sizes |= sizes << block.size
    return sizes


def pick_section(blocks, quotas, exposure, salt, forbidden):
    def rank(block):
        return (
            sum(exposure[item_id] for item_id in block.ids) / block.size,
            -block.verified / block.size,
            hashlib.sha256(f"{salt}:{block.ids[0]}".encode()).digest(),
        )

    ranked = sorted((block for block in blocks if block.size <= quotas[block.part - 1] + 2), key=rank)
    picked = []
    used = set(forbidden)
    counts = Counter()
    total = 0

    def take(block):
        nonlocal total
        picked.append(block)
        used.update(block.keys)
        counts[block.part] += block.size
        total += block.size

    def available(part=None):
        return [block for block in ranked if (part is None or block.part == part) and used.isdisjoint(block.keys)]

    for part, quota in enumerate(quotas, 1):
        while counts[part] < quota and total < SECTION_SIZE:
            remaining = min(quota - counts[part], SECTION_SIZE - total)
            pool = available(part)
            fits = [block for block in pool if block.size <= remaining]
            if not fits:
                overflow = next((block for block in pool if block.size <= remaining + 2
                                 and total + block.size <= SECTION_SIZE), None)
                if overflow:
                    take(overflow)
                break
            target = (reachable_sizes(fits) & ((1 << (remaining + 1)) - 1)).bit_length() - 1
            for block in fits:
                rest = reachable_sizes(other for other in fits if other is not block and other.keys.isdisjoint(block.keys))
                if block.size <= target and (rest >> (target - block.size)) & 1:
                    take(block)
                    break
            else:
                take(fits[0])

    # A donor part inherits the unfilled slots. Within the donor, blocks always
    # remain whole, and a donor can inherit slots from multiple deficient parts.
    deficits = [[part, quota - counts[part]]
                for part, quota in enumerate(quotas, 1) if counts[part] < quota]
    while total < SECTION_SIZE:
        remaining = SECTION_SIZE - total
        missing_part = deficits[0][0]
        pool = available()
        # Stable sort keeps the original exposure rank within each donor part.
        for block in sorted(pool, key=lambda b: (b.part - missing_part) % len(quotas) or len(quotas)):
            if block.part == missing_part or block.size > remaining:
                continue
            rest = reachable_sizes(other for other in pool if other is not block and other.keys.isdisjoint(block.keys))
            if (rest >> (remaining - block.size)) & 1:
                take(block)
                credit = block.size
                while credit and deficits:
                    filled = min(credit, deficits[0][1])
                    credit -= filled
                    deficits[0][1] -= filled
                    if not deficits[0][1]:
                        deficits.pop(0)
                break
        else:
            return None
    return picked


def balance(picked, blocks, target_b, exposure, prior, forbidden):
    """Improve each section with equal-size, same-part whole-block swaps."""
    candidates = defaultdict(list)
    for block in blocks:
        candidates[block.part, block.size].append(block)
    used = set(forbidden).union(*(block.keys for block in picked))
    total_b = sum(block.sum_b for block in picked)
    overlap = Counter(index for block in picked for item_id in block.ids for index in prior[item_id])
    block_history = {block.ids: Counter(index for item_id in block.ids for index in prior[item_id]) for block in blocks}

    def difficulty_penalty(sum_b):
        return round(max(0, abs(sum_b / SECTION_SIZE - target_b) - DIFFICULTY_TOLERANCE), 9)

    def excess(n):
        return max(0, n - OVERLAP_LIMIT) ** 2

    for _ in range(12):
        current_difficulty = difficulty_penalty(total_b)
        worst = max(overlap.values(), default=0)
        best = (current_difficulty, 0, 0, 0)
        swap = None
        if current_difficulty == 0 and worst <= OVERLAP_LIMIT:
            break
        for pos, old in enumerate(picked):
            keep = used - old.keys
            old_history = block_history[old.ids]
            old_exposure = sum(exposure[item_id] for item_id in old.ids)
            for new in candidates[old.part, old.size]:
                if new is old or not keep.isdisjoint(new.keys):
                    continue
                new_total = total_b - old.sum_b + new.sum_b
                difficulty = difficulty_penalty(new_total)
                if difficulty > best[0]:
                    continue
                new_history = block_history[new.ids]
                change = sum(
                    excess(overlap[i] - old_history[i] + new_history[i]) - excess(overlap[i])
                    for i in old_history.keys() | new_history.keys()
                )
                if difficulty == current_difficulty and change >= 0:
                    continue
                score = (difficulty, change, sum(exposure[item_id] for item_id in new.ids) - old_exposure,
                         old.verified - new.verified)
                if score < best:
                    best, swap = score, (pos, old, new, new_total, keep)
        if swap is None:
            break
        pos, old, new, total_b, keep = swap
        picked[pos] = new
        used = keep | new.keys
        overlap.subtract(block_history[old.ids])
        overlap.update(block_history[new.ids])
    return picked


def overlap_stats(sections):
    """Pairwise overlap as a fraction of the fixed section length."""
    sets = list(map(set, sections))
    overlap = [len(a & b) / SECTION_SIZE for a, b in combinations(sets, 2)]
    return {"max": max(overlap, default=0), "mean": mean(overlap) if overlap else 0}


def assemble(items, *, count=FORM_COUNT, seed=SEED):
    pools, difficulties = collect(items)
    forms, stats = [], {}
    for band, sections in BLUEPRINT.items():
        exposure = {section: Counter() for section in sections}
        history = {section: defaultdict(list) for section in sections}
        pool_means = {
            section: mean(difficulties[band, section].values())
            for section in sections if difficulties[band, section]
        }
        signatures = set()
        band_forms = []
        for index in range(count):
            for attempt in range(32):
                form = {"id": f"{band}-{index + 1:02}", "band": band, "sections": {},
                        "shortfall": {}, "mean_b": {}}
                forbidden = set()
                for section, quotas in sections.items():
                    blocks = pools[band, section]
                    chosen = pick_section(blocks, quotas, exposure[section],
                                          f"{seed}:{band}:{section}:{index}:{attempt}", forbidden)
                    if chosen is None:
                        break
                    balance(chosen, blocks, pool_means[section], exposure[section], history[section], forbidden)
                    forbidden.update(key for block in chosen for key in block.keys)
                    ids = [item_id for block in sorted(chosen, key=lambda block: block.part) for item_id in block.ids]
                    actual = Counter()
                    for block in chosen:
                        actual[block.part] += block.size
                    form["sections"][section] = ids
                    form["shortfall"][section] = {
                        str(part): quota - actual[part]
                        for part, quota in enumerate(quotas, 1) if actual[part] < quota
                    }
                    form["mean_b"][section] = mean(difficulties[band, section][item_id] for item_id in ids)
                else:
                    signature = tuple(frozenset(ids) for ids in form["sections"].values())
                    if signature not in signatures:
                        signatures.add(signature)
                        break
            else:
                raise ValueError(f"Could not assemble distinct full form {band}-{index + 1:02} after 32 attempts")
            for section, ids in form["sections"].items():
                exposure[section].update(ids)
                for item_id in ids:
                    history[section][item_id].append(index)
            band_forms.append(form)

        forms.extend(band_forms)
        stats[band] = {}
        for section in sections:
            exposures = [exposure[section][item_id] for item_id in difficulties[band, section]]
            deviations = [abs(form["mean_b"][section] - pool_means[section]) for form in band_forms]
            shortfalls = Counter()
            for form in band_forms:
                shortfalls.update(form["shortfall"][section])
            stats[band][section] = {
                "overlap": overlap_stats(form["sections"][section] for form in band_forms),
                "exposure": {"max": max(exposures, default=0), "mean": mean(exposures)},
                "shortfalls": dict(shortfalls),
                "bank_mean_b": pool_means[section],
                "max_b_deviation": max(deviations),
                "outside_b_tolerance": sum(value > DIFFICULTY_TOLERANCE + 1e-9 for value in deviations),
            }
    return forms, stats


def generate(manifest: Path, *, count=FORM_COUNT, seed=SEED):
    source = manifest.read_bytes()
    forms, stats = assemble(json.loads(source)["items"], count=count, seed=seed)
    return {"generated_from": hashlib.sha256(source).hexdigest(), "seed": seed, "forms": forms, "stats": stats}
