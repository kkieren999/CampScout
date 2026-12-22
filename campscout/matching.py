"""Join historical labels to the current official directory without fuzzy guesses."""
import csv
import re
import unicodedata
from collections import defaultdict
from functools import lru_cache


def clean(text):
    # Older mixed-encoding releases contain UTF-8 apostrophes read as Windows text.
    if any(piece in text for piece in ("â€", "Â", "Ã")):
        try:
            text = text.encode("cp1252").decode("utf-8")
        except UnicodeError:
            pass
    return " ".join(unicodedata.normalize("NFKC", text).split())


def key(park, area):
    return tuple(re.sub(r"[\W_]+", "", clean(s).casefold()) for s in (park, area))


class Matcher:
    def __init__(self, directory, seeds):
        self.targets = {}
        self.groups = {}
        self.labels = {}
        candidates = defaultdict(set)
        for uid, feature in directory.items():
            props = feature["properties"]
            candidates[key(props["park"], props["name"])].add(uid)
        self.exact = {k: next(iter(ids)) for k, ids in candidates.items() if len(ids) == 1}
        for filename in ("aliases.csv", "shared.csv"):
            with (seeds / filename).open(encoding="utf-8", newline="") as stream:
                for row in csv.DictReader(stream):
                    pair = key(row["park"], row["area"])
                    if not all(pair):
                        raise ValueError(f"Missing name in {row}")
                    if filename == "aliases.csv":
                        target = row["matrixid"]
                        if target not in directory:
                            raise ValueError(f"Check retired or unknown directory ID {target}")
                    else:
                        members = sorted(row["matrixids"].split("|"))
                        if (len(set(members)) < 2 or len(set(members)) != len(members)
                                or not set(members) <= directory.keys()
                                or len({directory[m]["properties"]["park_id"] for m in members}) != 1):
                            raise ValueError(f"Invalid shared campground mapping: {row}")
                        target = "group-" + "-".join(members)
                        self.groups[target] = members
                        self.labels.setdefault(target, {"park": row["park"], "name": row["area"]})
                    if (self.targets.setdefault(pair, target) != target
                            or self.exact.get(pair, target) != target):
                        raise ValueError(f"Conflicting mappings for {row}")

    @lru_cache(maxsize=4096)
    def resolve(self, park, area):
        pair = key(park, area)
        if not all(pair):
            raise ValueError("Missing park or area")
        target = self.targets.get(pair) or self.exact.get(pair)
        if target:
            return target
        # Keep the source name for manual review. No inferred coordinates.
        return (clean(park), clean(area))
