"""Part quotas and item-bank aliases for the official paper mock layouts."""

BLUEPRINT = {
    "A": {
        "listening": (12, 15, 13, 10),
        "reading": (15, 15, 8, 7, 5),
    },
    "B": {"listening": (30, 20), "reading": (17, 33)},
    "C": {"listening": (25, 25), "reading": (17, 33)},
}

PART_KINDS = {
    "A": {
        "listening": {"picture description": 1, "dialogue": 3},
        "reading": {
            "sentence comprehension": 1,
            "picture description": 2,
            "gap filling": 3,
            "paragraph completion": 4,
            "reading comprehension": 5,
        },
    },
    **{
        band: {
            "listening": {"dialogue": 1, "monologue": 2},
            "reading": {"gap filling": 1, "reading comprehension": 2},
        }
        for band in ("B", "C")
    },
}
