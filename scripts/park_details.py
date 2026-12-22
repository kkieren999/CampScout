"""Export Queensland Parks summaries and strictly matched booking links.

Run python scripts/park_details.py after python -m campscout. Offline by default.
Use --fetch 158517 167787 to cache selected campground pages, resuming across runs.
The site requests at least 20 seconds between requests. Delete .cache/park-pages/
to refresh. Null bookings mean the app should use the official campground page.
"""

import argparse
from html import unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
import time
from urllib.request import Request, urlopen
from urllib.robotparser import RobotFileParser


ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache"
DATA = ROOT / "public/data"
AGENT = "CampScout/0.2 (+https://github.com/kkieren999/CampScout)"


def summary(raw):
    text = " ".join(unescape(raw).split())
    # The feed sometimes cuts the last sentence off at its 250-character cap.
    sentences = re.split(r"(?<=[.!?]) ", text)
    if len(sentences) > 1 and not text.endswith((".", "!", "?")):
        return " ".join(sentences[:-1])
    return text


class ParkPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.canonical = None
        self.href = None
        self.label = ""
        self.links = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "link" and attrs.get("rel") == "canonical":
            self.canonical = attrs.get("href")
        if tag == "a":
            self.href, self.label = attrs.get("href"), ""

    def handle_data(self, text):
        if self.href:
            self.label += text

    def handle_endtag(self, tag):
        if tag == "a" and self.href:
            if (" ".join(self.label.lower().split()) == "book this camping area"
                    and re.fullmatch(r"https://book\.parks\.qld\.gov\.au/[\w-]+/?", self.href)):
                self.links.add(self.href)
            self.href = None


def download(url):
    with urlopen(Request(url, headers={"User-Agent": AGENT}), timeout=15) as response:
        return response.read().decode("utf-8")


def cache_pages(missing):
    rules = RobotFileParser()
    rules.parse(download("https://parks.qld.gov.au/robots.txt").splitlines())
    for url, path in missing:
        if (re.fullmatch(r"https://parks\.qld\.gov\.au/parks/[\w-]+/camping/[\w-]+", url)
                and rules.can_fetch(AGENT, url)):
            time.sleep(max(20, rules.crawl_delay(AGENT) or 0))
            path.parent.mkdir(exist_ok=True)
            path.write_text(download(url), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fetch", nargs="+", default=[], metavar="ID")
    args = parser.parse_args()
    items = json.loads((CACHE / "camps.json").read_bytes())["items"]
    descriptions = {str(row["matrixid"]): summary(row["description"]) for row in items}
    features = json.loads((DATA / "campgrounds.geojson").read_bytes())["features"]
    pages = {f["id"]: (f["properties"]["url"], CACHE / "park-pages" / (f["id"] + ".html"))
             for f in features}
    if descriptions.keys() != pages.keys() or not all(descriptions.values()):
        raise ValueError("Check the cached directory and rerun python -m campscout")
    if unknown := set(args.fetch) - pages.keys():
        parser.error(f"Unknown campground IDs: {sorted(unknown)}")
    missing = [pages[uid] for uid in dict.fromkeys(args.fetch) if not pages[uid][1].exists()]
    if missing:
        try:
            cache_pages(missing)
        except (OSError, UnicodeError) as error:
            print(f"Stopped fetching. Using cached pages only. {error}", file=sys.stderr)
    details = {}
    for uid, (url, path) in pages.items():
        booking = None
        if path.exists():
            page = ParkPage()
            page.feed(path.read_text(encoding="utf-8"))
            if page.canonical == url and len(page.links) == 1:
                booking = page.links.pop()
        details[uid] = {"description": descriptions[uid], "booking": booking}
    (DATA / "park-details.json").write_text(
        json.dumps(details, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(len(details), "summaries,", sum(bool(d["booking"]) for d in details.values()), "booking links")


if __name__ == "__main__":
    main()
