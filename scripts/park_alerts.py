"""Refresh public/conditions/park-alerts.json with one Queensland Parks request."""

from datetime import datetime, timezone
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.request import Request, urlopen
from xml.etree.ElementTree import TreeBuilder


SOURCE = "https://parks.qld.gov.au/park-alerts"
OUTPUT = Path(__file__).resolve().parents[1] / "public/conditions/park-alerts.json"
AGENT = "CampScout/0.5 (+https://github.com/kkieren999/CampScout)"


def date_range(applies):
    """Return inclusive Queensland dates. Keep unfamiliar periods visible as undated."""
    parts = re.split(r"\s+to\s+|\s*[–—-]\s*", applies)
    if len(parts) > 2:
        return None, None
    # In "22–24 Dec 2026" and "15 Feb to 31 Dec 2026" the final
    # date supplies the month and/or year omitted from the first date.
    first, last = parts[0].split(), parts[-1].split()
    if not first or len(last) != 3:
        return None, None
    try:
        start = datetime.strptime(" ".join(first + last[len(first):]), "%d %b %Y").date()
        end = datetime.strptime(parts[-1], "%d %b %Y").date()
    except ValueError:
        return None, None
    if start > end:
        return None, None
    return start.isoformat(), end.isoformat()


class CategoryView(HTMLParser):
    """Build just the category tab. Other tabs repeat notices by region and park."""

    def __init__(self):
        super().__init__()
        self.tree = TreeBuilder()
        self.depth = 0
        self.root = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "div" and attrs.get("id") == "category":
            if self.depth or self.root is not None:
                raise ValueError("Duplicate category view")
        elif not self.depth:
            return
        self.tree.start(tag, attrs)
        self.depth += 1

    def handle_data(self, data):
        if self.depth:
            self.tree.data(data)

    def handle_endtag(self, tag):
        if not self.depth:
            return
        if self.tree.end(tag).tag != tag:
            raise ValueError("Malformed category view")
        self.depth -= 1
        if not self.depth:
            self.root = self.tree.close()


def text(element):
    return " ".join("".join(element.itertext()).split())


def notice(row, kind):
    link, = row.findall("h4/a")
    match = re.fullmatch(r"(?:https://parks\.qld\.gov\.au)?/park-alerts/([0-9]+)", link.get("href", ""))
    if not match or not text(link):
        raise ValueError("Invalid Queensland Parks notice link or title")
    labels = [text(label) for label in row.findall("dl/dt")]
    period, affected = row.findall("dl/dd")
    applies = text(period)
    parks = [text(item) for item in affected.findall("ul[@class='parks']/li")]
    if labels != ["Applies:", "Affected parks:"] or not applies or not parks or not all(parks):
        raise ValueError(f"Invalid notice details for {match[1]}")
    start, end = date_range(applies)
    return {
        "id": match[1], "title": text(link), "kind": kind, "applies": applies,
        "start": start, "end": end, "parks": parks,
    }


def parse_alerts(html):
    view = CategoryView()
    view.feed(html)
    view.close()
    if view.root is None:
        raise ValueError("Missing or incomplete category view")
    # Check both the index and the per-category totals to catch partial responses.
    index = view.root.findall("ul[@class='toc']/li/a")
    headings = view.root.findall("h2")
    calendars = view.root.findall("dl[@class='calendar']")
    alerts = []
    seen = set()
    for entry, heading, calendar in zip(index, headings, calendars, strict=True):
        match = re.fullmatch(r"(.+?)\s*\(([0-9]+) alerts?\)", text(heading))
        rows = calendar.findall("dd")
        if (not match or int(match[2]) != len(rows)
                or entry.get("href") != "#" + heading.get("id", "")
                or text(entry) != f"{match[1]} ({len(rows)})"):
            raise ValueError(f"Inconsistent alert category: {text(heading)}")
        for row in rows:
            alert = notice(row, match[1])
            if alert["id"] in seen:
                raise ValueError(f"Duplicate notice {alert['id']}")
            seen.add(alert["id"])
            alerts.append(alert)
    if not alerts:
        raise ValueError("No park alerts found")
    return alerts


def save_snapshot(html, retrieved_at, output=OUTPUT):
    alerts = parse_alerts(html)
    snapshot = {"retrievedAt": retrieved_at, "source": SOURCE, "alerts": alerts}
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = output.with_suffix(".tmp")
    temporary.write_text(json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")) + "\n",
                         encoding="utf-8")
    temporary.replace(output)
    print(f"Saved {len(alerts)} Queensland park alerts as of {retrieved_at}")


def main():
    with urlopen(Request(SOURCE, headers={"User-Agent": AGENT}), timeout=30) as response:
        html = response.read().decode("utf-8")
    save_snapshot(html, datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))


if __name__ == "__main__":
    main()
