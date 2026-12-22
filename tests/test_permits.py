"""Synthetic QPWS reports exercise the importer without downloads or personal data."""
import unittest
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock

from campscout.permits import Importer
from campscout.sources import Release


NIGHTLY = ("Camping Reservation Unique ID,Type,Booking Date,Start Date,Stay Date,"
           "Park,Facility,Adults,Children,Infants")
MODERN = ("Type,Booking Date,Arrival Date,Departure Date,Park Name,Camping Area,"
          "Adults,Children,Infants")
MIGRATION = ("Itinerary ID,Type,Booking Date,Start Date,Departure Date,Park,Facility,"
             "Adults,Children,Infants")


class PermitTests(unittest.TestCase):
    def setUp(self):
        self.importer = Importer(Mock(resolve=lambda park, area: (park, area)))

    def read(self, start, stop, header, rows):
        release = Release(date.fromisoformat(start), date.fromisoformat(stop), "id", "test", "")
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "permits.csv"
            path.write_text("\n".join([header, *rows]) + "\n", encoding="utf-8-sig")
            return self.importer.read(path, release)

    def test_nightly_party_changes_and_cross_quarter_carry(self):
        self.read("2024-07-01", "2024-10-01", NIGHTLY, [
            "1,Camping,27/9/2024,30/9/2024,30/9/2024,Park,Bay,2,1,0",
        ])
        h = self.importer.history["Park", "Bay"]
        self.assertFalse(h.stays)
        self.read("2024-10-01", "2025-01-01", NIGHTLY, [
            "1,Camping,27/9/2024,30/9/2024,1/10/2024,Park,Bay,1,0,0",
        ])
        self.assertEqual(h.by_month, {(2024, 9): 3, (2024, 10): 1})
        self.assertEqual(h.by_day, {0: 3, 1: 1})
        self.assertEqual(h.arrivals, 1)
        self.assertEqual(h.lead, {3: 1})
        self.assertEqual(h.stays, {2: 1})

    def test_january_migration_includes_first_two_february_nights(self):
        audit = self.read("2025-01-01", "2025-02-03", NIGHTLY, [
            "1,Camping,30/1/2025,1/2/2025,1/2/2025,Park,Bay,2,0,0",
            "1,Camping,30/1/2025,1/2/2025,2/2/2025,Park,Bay,2,0,0",
        ])
        self.assertEqual(audit["migration_boundary_stays"], 1)
        self.read("2025-02-03", "2025-04-01", MIGRATION, [
            "2,Accommodation,1/2/2025,3/2/2025,5/2/2025,Park,Bay,1,0,0",
            "2,Accommodation,1/2/2025,5/2/2025,6/2/2025,Park,Hill,1,0,0",
        ])
        h = self.importer.history["Park", "Bay"]
        self.assertEqual(h.by_month, {(2025, 2): 6})
        self.assertEqual(h.stays, {2: 1})  # The truncated legacy stay has no known duration.
        self.assertEqual(self.importer.history["Park", "Hill"].arrivals, 1)

    def test_repeated_interval_clips_at_quarter_and_counts_arrival_once(self):
        row = "Camping,20/6/2025,30/6/2025,2/7/2025,Park,Bay,1,1,1"
        first = self.read("2025-04-01", "2025-07-01", "BookingID," + MODERN, ["8," + row])
        second = self.read("2025-07-01", "2025-10-01", MODERN, [row])
        for audit in (first, second):
            self.assertEqual(audit["clipped_rows"], 1)
            self.assertEqual(audit["person_nights"], 3)
        h = self.importer.history["Park", "Bay"]
        self.assertEqual(h.by_month, {(2025, 6): 3, (2025, 7): 3})
        self.assertEqual(h.arrivals, 1)
        self.assertEqual(h.lead, {10: 1})
        self.assertEqual(h.stays, {2: 1})

    def test_identical_anonymous_rows_can_represent_two_parties(self):
        row = "Camping,1/7/2025,5/7/2025,6/7/2025,Park,Bay,2,0,0"
        audit = self.read("2025-07-01", "2025-10-01", MODERN, [row, row])
        self.assertEqual(audit["person_nights"], 4)
        self.assertEqual(self.importer.history["Park", "Bay"].arrivals, 2)

    def test_bad_lead_keeps_nights_but_bad_party_drops_row(self):
        rows = ["Camping,6/7/2025,5/7/2025,6/7/2025,Park,Bay,1,0,0"] * 9
        rows.append("Camping,1/7/2025,5/7/2025,6/7/2025,Park,Bay,2,-1,0")
        audit = self.read("2025-07-01", "2025-10-01", MODERN, rows)
        self.assertEqual(audit["person_nights"], 9)
        self.assertEqual(audit["invalid_lead"], 9)
        self.assertEqual(audit["invalid_party"], 1)
        self.assertFalse(self.importer.history["Park", "Bay"].lead)

    def test_conflicting_nightly_party_aborts(self):
        with self.assertRaisesRegex(ValueError, "Conflicting reservation night"):
            self.read("2024-07-01", "2024-10-01", NIGHTLY, [
                "1,Camping,1/9/2024,2/9/2024,2/9/2024,Park,Bay,2,0,0",
                "1,Camping,1/9/2024,2/9/2024,2/9/2024,Park,Bay,3,0,0",
            ])


if __name__ == "__main__":
    unittest.main()
