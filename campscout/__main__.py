"""Build CampScout's public data, without publishing any private booking records."""
import argparse
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from .directory import build_directory
from .export import assemble
from .matching import Matcher
from .permits import Importer
from .sources import CATALOGUE, PARKS, SPATIAL, fetch


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run(cache, output, offline=False):
    releases = fetch(cache, offline)
    directory = build_directory(json.loads((cache / "camps.json").read_bytes()),
                                json.loads((cache / "pts.json").read_bytes()))
    seeds = Path(__file__).resolve().parents[1] / "seeds"
    matcher = Matcher(directory, seeds)
    importer = Importer(matcher)
    sources = []
    for r in releases:
        path = r.path(cache)
        audit = importer.read(path, r)
        print(r.title, audit["input_rows"], "rows", flush=True)
        sources.append({"id": r.resource_id, "title": r.title, "url": r.url,
                        "start": r.start.isoformat(), "end_exclusive": r.stop.isoformat(),
                        "sha256": digest(path), **audit})
    exports, summary = assemble(directory, matcher, importer.history, releases[0].start, releases[-1].stop)
    for field in ("input_rows", "used_rows", "invalid_party", "outside_window", "invalid_lead"):
        summary[field] = sum(r.get(field, 0) for r in sources)
    if summary["all_person_nights"] != sum(r["person_nights"] for r in sources):
        raise ValueError("Source totals do not reconcile")
    if summary["mapped_person_nights"] < 0.95 * summary["all_person_nights"]:
        raise ValueError("More than 5% of person-nights unmatched. Review names before publishing.")
    metadata = {
        "schema_version": 1,
        "attribution": "© State of Queensland. Adapted and aggregated by CampScout.",
        "licence": "https://creativecommons.org/licenses/by/4.0/",
        "catalogue": CATALOGUE, "directory": PARKS, "spatial_check": SPATIAL,
        "meaning": "Historical booked person-nights. No live vacancies, capacity or attendance data.",
        "summary": summary, "releases": sources,
    }
    output.mkdir(parents=True, exist_ok=True)
    # Stage complete documents, so a failed import cannot overwrite working data.
    with TemporaryDirectory(dir=output) as tmp:
        staging = Path(tmp)
        for filename, obj in exports.items():
            (staging / filename).write_text(json.dumps(obj, separators=(",", ":"), ensure_ascii=False,
                                                      sort_keys=True, allow_nan=False) + "\n", encoding="utf-8")
        metadata["files"] = {name: digest(staging / name) for name in exports}
        (staging / "metadata.json").write_text(json.dumps(metadata, indent=2, ensure_ascii=False,
                                                         sort_keys=True) + "\n", encoding="utf-8")
        for name in [*exports, "metadata.json"]:
            (staging / name).replace(output / name)
    print(json.dumps(summary, indent=2))
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=Path(".cache"))
    parser.add_argument("--output", type=Path, default=Path("public/data"))
    parser.add_argument("--offline", action="store_true", help="Only read previously downloaded sources")
    args = parser.parse_args()
    run(args.cache, args.output, args.offline)
