import hashlib
import json
import tempfile
import unittest
from collections import Counter
from datetime import date
from pathlib import Path
from unittest.mock import patch

from campscout.export import assemble, calendar_window, median, summarise
from campscout.matching import Matcher
from campscout.permits import History
from campscout.sources import CUTOVER, Release, discover, fetch_permit, get_points, verify_csv


def resource(n, label):
    return {"name": f"QPWS Permits - Camping - {label}", "id": str(n).zfill(36), "format": "CSV",
            "url": "https://www.data.qld.gov.au/example.csv"}


class SourcesTest(unittest.TestCase):
    def test_migration_and_vehicle_exclusion(self):
        rows = [resource(i, name) for i, name in enumerate((
            "January 2023 to December 2024", "January 2025", "February 2025 to March 2025",
            "April 2025 to September 2026"))]
        rows.append({"name": "QPWS Permits - Vehicle - January 2025"})
        result = discover({"result": {"resources": list(reversed(rows))}})
        self.assertEqual(len(result), 4)
        self.assertEqual(result[1].stop, CUTOVER)
        self.assertEqual(result[2].start, CUTOVER)
        for subset in (rows[1:], rows + [rows[1]], rows[:1] + rows[2:], rows[:3]):
            with self.assertRaises(ValueError):
                discover({"result": {"resources": subset}})

    def test_archive_integrity_and_fallback(self):
        good = b"Booking Date,Arrival Date\n"
        r = Release(date(2025, 4, 1), date(2025, 7, 1), "test", "title", "primary", "mirror",
                    hashlib.sha1(good, usedforsecurity=False).hexdigest(), len(good))
        with tempfile.TemporaryDirectory() as folder, patch("campscout.sources.download") as fetch:
            fetch.side_effect = [b"<html>error</html>", good]
            cache = Path(folder)
            fetch_permit(cache, r, False)
            self.assertEqual(fetch.call_count, 2)
            self.assertEqual(r.path(cache).read_bytes(), good)
            fetch_permit(cache, r, True)
            with self.assertRaises(ValueError):
                verify_csv(good[:-1] + b"!", r)
            r.path(cache).write_bytes(b"bad")
            with self.assertRaises(ValueError):
                fetch_permit(cache, r, True)

    def test_spatial_paging(self):
        pages = [{"features": [1], "properties": {"exceededTransferLimit": True}}, {"features": [2]}]
        with patch("campscout.sources.download", side_effect=[json.dumps(p) for p in pages]) as fetch:
            self.assertEqual(get_points()["features"], [1, 2])
            self.assertIn("resultOffset=1", fetch.call_args.args[0])


class StatsTest(unittest.TestCase):
    def test_counted_median_and_weighting(self):
        self.assertEqual(median(Counter({2: 3, 4: 3})), 3)
        self.assertEqual(median(Counter({2: 4, 4: 3})), 2)
        self.assertIsNone(median(Counter()))
        hist = History(rows=1, arrivals=1)
        hist.night(date(2024, 2, 29), 29)
        months, weekdays = calendar_window(date(2024, 1, 1), date(2024, 3, 1))
        out = summarise(hist, months, weekdays)
        self.assertEqual(out["by_month"], [0, 29])
        self.assertEqual(out["month_mean"][1], 1)
        self.assertEqual(out["weekday_mean"][3], round(29 / 9, 3))
        self.assertIsNone(out["seasonal_index"])

    def test_group_is_disjoint_and_unmapped_is_preserved(self):
        d = {str(i): {"properties": {"name": name, "park": "A", "park_id": "4",
                                     "coordinate_check": "unmatched"}}
             for i, name in enumerate(("Beach tent", "Beach trailer", "Other"), 1)}
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)
            (path / "aliases.csv").write_text("park,area,matrixid\nA,M.V. Old,1\n")
            (path / "shared.csv").write_text("park,area,matrixids\nA,Beach,1|2\n")
            m = Matcher(d, path)
            self.assertEqual(m.resolve("A", "MV OLD"), "1")
            self.assertEqual(m.resolve("B", "MV OLD"), ("B", "MV OLD"))
            self.assertEqual(m.resolve("a", "beach Trailer"), "2")
            data = {}
            for area in ["MV Old", "Beach", "Missing"]:
                h = History(rows=1, arrivals=1)
                h.night(date(2026, 1, 1), 2)
                data[m.resolve("A", area)] = h
            out, summary = assemble(d, m, data, date(2026, 1, 1), date(2026, 2, 1))
            self.assertEqual(summary["mapped_person_nights"], 4)
            self.assertEqual(summary["unmatched_person_nights"], 2)
            self.assertEqual(summary["series"], 1)
            self.assertEqual(out["demand-stats.json"]["series"]["group-1-2"]["shared_person_nights"], 2)
            self.assertIsNone(d["3"]["properties"]["demand_id"])
            self.assertEqual(d["1"]["properties"]["demand_id"], d["2"]["properties"]["demand_id"])
            (path / "aliases.csv").write_text("park,area,matrixid\nA,M.V. Old,1\nA,MV Old,2\n")
            with self.assertRaises(ValueError):
                Matcher(d, path)


class SnapshotTest(unittest.TestCase):
    def test_published_data(self):
        root = Path(__file__).resolve().parents[1] / "public" / "data"
        meta = json.loads((root / "metadata.json").read_bytes())
        for name, digest in meta["files"].items():
            self.assertEqual(hashlib.sha256((root / name).read_bytes()).hexdigest(), digest)
        d = json.loads((root / "campgrounds.geojson").read_bytes())["features"]
        stats = json.loads((root / "demand-stats.json").read_bytes())
        unmapped = json.loads((root / "unmatched.json").read_bytes())
        s = meta["summary"]
        self.assertEqual(len(set(f["id"] for f in d)), s["campgrounds"])
        self.assertEqual(len(d), s["campgrounds"])
        self.assertEqual(len(stats["series"]), s["series"])
        self.assertEqual(sum(r["person_nights"] for r in meta["releases"]), s["all_person_nights"])
        self.assertEqual(sum(r["person_nights"] for r in unmapped), s["unmatched_person_nights"])
        self.assertEqual(s["unmatched_person_nights"] + s["mapped_person_nights"], s["all_person_nights"])
        self.assertEqual(sum(r["person_nights"] for r in stats["series"].values()), s["mapped_person_nights"])
        seen = {}
        for sid, row in stats["series"].items():
            self.assertEqual(len(row["by_month"]), len(stats["months"]))
            self.assertEqual(sum(row["by_month"]), row["person_nights"])
            self.assertEqual(len(row["weekday_mean"]), 7)
            self.assertEqual(len(row["month_mean"]), 12)
            if row["seasonal_index"] is not None:
                self.assertEqual(max(row["seasonal_index"]), 100)
            for uid in row["campground_ids"]:
                self.assertNotIn(uid, seen)
                seen[uid] = sid
        self.assertEqual({f["id"]: f["properties"]["demand_id"] for f in d
                          if f["properties"]["demand_id"]}, seen)
        self.assertEqual(len(seen), s["campgrounds_with_series"])
