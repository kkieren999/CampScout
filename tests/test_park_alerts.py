from datetime import date, datetime
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from scripts.park_alerts import OUTPUT, SOURCE, date_range, parse_alerts, save_snapshot


ROW = """
<dt data-id="999">5 Jan 2027</dt>
<dd>
  <h4><a href="https://parks.qld.gov.au/park-alerts/17">Track &amp; bridge works</a></h4>
  <dl>
    <dt>Applies:</dt><dd>10&ndash;12 Jan 2027</dd>
    <dt>Affected parks:</dt>
    <dd><ul class="parks"><li>A National Park</li><li>B State Forest</li></ul></dd>
  </dl>
</dd>
"""


def page(rows=ROW, total=1):
    return f"""
    <div id="region">{ROW}</div>
    <div class="view" id="category">
      <ul class="toc"><li><a href="#section-other">Other ({total})</a></li></ul>
      <h2 id="section-other">Other <small>({total} alert{'s' if total != 1 else ''})</small></h2>
      <dl class="calendar">{rows}</dl>
    </div>
    """


class ParkAlertsTest(unittest.TestCase):
    def test_category_only_with_published_date_distinct_from_effective_dates(self):
        self.assertEqual(parse_alerts(page()), [{
            "id": "17", "kind": "Other", "title": "Track & bridge works",
            "applies": "10–12 Jan 2027", "start": "2027-01-10", "end": "2027-01-12",
            "parks": ["A National Park", "B State Forest"],
        }])

    def test_inclusive_dates(self):
        for raw, start, end in [
            ("1 Mar 2026", "2026-03-01", "2026-03-01"),
            ("22–24 Dec 2026", "2026-12-22", "2026-12-24"),
            ("15 Feb to 31 Dec 2026", "2026-02-15", "2026-12-31"),
            ("20 Dec 2026 to 26 Jan 2027", "2026-12-20", "2027-01-26"),
            ("26–20 Dec 2026", None, None),
            ("29 Feb 2027", None, None),
        ]:
            with self.subTest(raw=raw):
                self.assertEqual(date_range(raw), (start, end))

    def test_unrecognised_date_text_survives_for_manual_review(self):
        alert, = parse_alerts(page(ROW.replace("10&ndash;12 Jan 2027", "Until further notice")))
        self.assertEqual(alert["applies"], "Until further notice")
        self.assertEqual((alert["start"], alert["end"]), (None, None))

    def test_reject_duplicates_incomplete_pages_and_unexpected_fields(self):
        for html in [
            "", page("", 0), page(ROW + ROW, 2), page(ROW, 2),
            page().rsplit("</div>", 1)[0], page() + page(),
            page(ROW.replace("parks.qld.gov.au", "example.org")),
            page(ROW.replace("Track &amp; bridge works", "")),
            page(ROW.replace("A National Park", " ")),
            page(ROW.replace("Affected parks:", "Other:")),
            page(ROW.replace('class="parks"', 'class="places"')),
            page().replace("Other (1)", "Other (5)"),
        ]:
            with self.subTest(html=html), self.assertRaises(ValueError):
                parse_alerts(html)

    def test_invalid_refresh_preserves_last_snapshot(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "park-alerts.json"
            path.write_text("previous", encoding="utf-8")
            with self.assertRaises(ValueError):
                save_snapshot(page(ROW, 2), "2026-12-23T00:00:00Z", path)
            self.assertEqual(path.read_text(encoding="utf-8"), "previous")

    def test_committed_snapshot(self):
        data = json.loads(OUTPUT.read_bytes())
        self.assertEqual(data["source"], SOURCE)
        self.assertIsNotNone(datetime.fromisoformat(data["retrievedAt"]).tzinfo)
        alerts = data["alerts"]
        self.assertTrue(alerts)
        self.assertEqual(len(alerts), len({a["id"] for a in alerts}))
        for alert in alerts:
            self.assertRegex(alert["id"], "^[0-9]+$")
            self.assertTrue(alert["parks"] and all(alert["parks"]))
            self.assertTrue(alert["title"] and alert["kind"] and alert["applies"])
            if alert["start"] is not None or alert["end"] is not None:
                self.assertLessEqual(date.fromisoformat(alert["start"]), date.fromisoformat(alert["end"]))
