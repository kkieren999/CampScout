"""Discover contiguous Queensland camping releases and cache verified downloads."""
import calendar
import hashlib
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

CATALOGUE = "https://www.data.qld.gov.au/api/3/action/package_show?id=camping-and-vehicle-permits"
PARKS = ("https://parks.qld.gov.au/_design/design-helpers/find-a-park/"
         "find-a-park-data?query=pType%3Acampground")
SPATIAL = ("https://spatial-gis.information.qld.gov.au/arcgis/rest/services/"
           "Structure/PhysicalInfrastructure/MapServer/60")
FIRST = date(2023, 1, 1)
CUTOVER = date(2025, 2, 3)
MONTHS = {name.lower(): i for i, name in enumerate(calendar.month_name) if i}


@dataclass(frozen=True)
class Release:
    start: date
    stop: date  # exclusive
    resource_id: str
    title: str
    url: str
    mirror: str | None = None
    checksum: str | None = None
    size: int | None = None

    def path(self, cache):
        return cache / "raw" / (self.resource_id + ".csv")


def discover(package):
    """Interpret the period in the label, never the date a file was uploaded."""
    releases = []
    for item in package["result"]["resources"]:
        name = " ".join(item["name"].replace("–", "-").split())
        if "camping" not in name.lower() or item.get("state") == "deleted":
            continue
        if not any(int(y) >= FIRST.year for y in re.findall(r"\b20\d\d\b", name)):
            continue
        match = re.fullmatch(r"QPWS Permits\s*-\s*Camping\s*-\s*([a-z]+) (\d{4})"
                             r"(?: to ([a-z]+) (\d{4}))?", name, re.I)
        if not match or item["format"].lower() != "csv":
            raise ValueError(f"Unrecognised camping release: {name}")
        a, y, b, z = match.groups()
        start = date(int(y), MONTHS[a.lower()], 1)
        m = MONTHS[(b or a).lower()]
        stop = date(int(z or y) + (m == 12), m % 12 + 1, 1)
        # The January migration file includes 1-2 February as individual stay dates.
        if stop == date(2025, 2, 1):
            stop = CUTOVER
        if start == date(2025, 2, 1):
            start = CUTOVER
        archive = item.get("archiver") or {}
        uid = item["id"]
        if not re.fullmatch(r"[a-f0-9-]{36}", uid):
            raise ValueError(f"Invalid CKAN resource ID: {uid}")
        releases.append(Release(start, stop, uid, name, item["url"],
                                archive.get("cache_url"), archive.get("hash"), archive.get("size")))
    releases.sort(key=lambda r: r.start)
    last = FIRST
    ids = set()
    for r in releases:
        if r.start != last or r.stop <= r.start or r.resource_id in ids:
            raise ValueError(f"Gap, overlap or duplicate release at {r.title}, expected {last}")
        last = r.stop
        ids.add(r.resource_id)
    if last < date(2026, 10, 1):
        raise ValueError("Incomplete catalogue: expected coverage through September 2026")
    return releases


def download(url):
    parts = urlsplit(url)
    if parts.scheme != "https" or not (parts.hostname or "").endswith(".qld.gov.au"):
        raise ValueError(f"Unexpected government source: {url}")
    for attempt in range(3):
        try:
            with urlopen(Request(url, headers={"User-Agent": "CampScout/1.0"}), timeout=90) as stream:
                return stream.read()
        except OSError:
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def write_cache(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".part")
    tmp.write_bytes(data)
    tmp.replace(path)


def verify_csv(data, r):
    if not data or b"Booking Date" not in data[:512] or b"," not in data[:512]:
        raise ValueError(f"Missing CSV header for {r.title}")
    if r.size and len(data) != r.size:
        raise ValueError(f"Archive size mismatch for {r.title}")
    if r.checksum and re.fullmatch("[0-9a-f]{40}", r.checksum):
        if hashlib.sha1(data, usedforsecurity=False).hexdigest() != r.checksum:
            raise ValueError(f"Archive checksum mismatch for {r.title}")


def fetch_permit(cache, r, offline):
    path = r.path(cache)
    if path.exists():
        try:
            verify_csv(path.read_bytes(), r)
            return
        except ValueError:
            if offline:
                raise
    if offline:
        raise FileNotFoundError(path)
    for url in filter(None, (r.url, r.mirror)):
        try:
            data = download(url)
            verify_csv(data, r)
            write_cache(path, data)
            return
        except (OSError, ValueError) as exc:
            error = exc
    raise RuntimeError(f"Could not verify {r.title}") from error


def get_points():
    features = []
    while True:
        params = {"where": "feature_type='Camping Ground'",
                  "outFields": "objectid,name,alternate_name,attribute_source",
                  "outSR": 4326, "f": "geojson", "orderByFields": "objectid",
                  "resultOffset": len(features), "resultRecordCount": 1000}
        page = json.loads(download(SPATIAL + "/query?" + urlencode(params)))
        rows = page["features"]
        more = (page.get("exceededTransferLimit")
                or (page.get("properties") or {}).get("exceededTransferLimit"))
        if not rows and more:
            raise ValueError("Incomplete QSpatial page")
        features.extend(rows)
        if not more and len(rows) < 1000:
            return {"type": "FeatureCollection", "features": features}
        if len(features) > 50000:
            raise ValueError("Unexpected QSpatial result count")


def fetch(cache: Path, offline=False):
    if offline:
        releases = discover(json.loads((cache / "pkg.json").read_bytes()))
    else:
        package = download(CATALOGUE)
        releases = discover(json.loads(package))
        camps = download(PARKS)
        if not json.loads(camps).get("items"):
            raise ValueError("Missing Parks directory")
        points = get_points()
        write_cache(cache / "pkg.json", package)
        write_cache(cache / "camps.json", camps)
        write_cache(cache / "pts.json", json.dumps(points).encode())
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(lambda r: fetch_permit(cache, r, offline), releases))
    return releases
