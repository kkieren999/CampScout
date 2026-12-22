"""Stream the two Queensland permit layouts into anonymous campground aggregates."""
import csv
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta
from functools import lru_cache

from .sources import CUTOVER

DAY = timedelta(days=1)


@lru_cache(maxsize=16384)
def parse_day(text):
    d, m, y = text.strip().split("/")
    return date(int(y), int(m), int(d))


@dataclass
class History:
    rows: int = 0
    arrivals: int = 0
    by_month: Counter = field(default_factory=Counter)
    by_day: Counter = field(default_factory=Counter)
    lead: Counter = field(default_factory=Counter)
    stays: Counter = field(default_factory=Counter)

    def night(self, night, people):
        self.by_month[(night.year, night.month)] += people
        self.by_day[night.weekday()] += people

    def arrival(self, start, booked, quality):
        self.arrivals += 1
        try:
            lead = (start - parse_day(booked)).days
            if lead < 0:
                raise ValueError
        except ValueError:
            quality["invalid_lead"] += 1
        else:
            self.lead[lead] += 1


def _encoding(path):
    try:
        path.read_bytes().decode("utf-8-sig")
        return "utf-8-sig"
    except UnicodeDecodeError:
        return "cp1252"


def _columns(header):
    aliases = {"Start Date": "Arrival Date", "Facility": "Camping Area", "Park": "Park Name"}
    header = [aliases.get(h.strip(), h.strip()) for h in header]
    nightly = "Stay Date" in header
    fields = ["Type", "Booking Date", "Arrival Date", "Stay Date" if nightly else "Departure Date",
              "Park Name", "Camping Area", "Adults", "Children", "Infants"]
    if nightly:
        fields.append("Camping Reservation Unique ID")
    if len(header) != len(set(header)) or not set(fields) <= set(header):
        raise ValueError(f"Unrecognised CSV layout: {header}")
    return nightly, [header.index(field) for field in fields]


class Importer:
    def __init__(self, matcher):
        self.matcher = matcher
        self.history = defaultdict(History)
        self.carry = {}
        self.last_stop = None

    def read(self, path, release):
        if self.last_stop and self.last_stop != release.start:
            raise ValueError("Import releases in contiguous calendar order")
        quality = Counter()
        encoding = _encoding(path)
        with path.open(newline="", encoding=encoding) as stream:
            reader = csv.reader(stream, strict=True)
            header = next(reader, [])
            nightly, columns = _columns(header)
            if nightly != (release.start < CUTOVER):
                raise ValueError(f"Unexpected date semantics in {release.title}")
            reservations = self.carry
            self.carry = {}
            for raw in reader:
                quality["input_rows"] += 1
                if len(raw) != len(header):
                    quality["bad_columns"] += 1
                    continue
                kind, booked, arrival, end, park, area, a, c, i, *identity = [raw[k] for k in columns]
                if kind.strip().lower() not in {"camping", "accommodation"}:
                    quality["other_type"] += 1
                    continue
                try:
                    sizes = int(a), int(c), int(i)
                    people = sum(sizes)
                    if min(sizes) < 0 or not people:
                        raise ValueError
                except ValueError:
                    quality["invalid_party"] += 1
                    continue
                try:
                    start, finish = parse_day(arrival), parse_day(end)
                    if finish < start or (not nightly and finish == start):
                        raise ValueError
                except ValueError:
                    quality["invalid_dates"] += 1
                    continue
                if not park.strip() or not area.strip():
                    quality["missing_name"] += 1
                    continue
                target = self.matcher.resolve(park, area)
                if nightly:
                    if not identity[0].strip() or not release.start <= finish < release.stop:
                        quality["invalid_nightly_key"] += 1
                        continue
                    # Store only a quarter of IDs plus boundary stays. A party may change size.
                    token = (identity[0].strip(), start)
                    nights = reservations.setdefault(token, {})
                    if finish in nights:
                        if nights[finish] != (target, people):
                            raise ValueError(f"Conflicting reservation night in {release.title}")
                        quality["duplicate_night"] += 1
                        continue
                    nights[finish] = (target, people)
                    hist = self.history[target]
                    hist.night(finish, people)
                    quality["person_nights"] += people
                    if finish == start:
                        hist.arrival(start, booked, quality)
                else:
                    # Every report can include adjacent stays. Each night belongs to one file.
                    first, stop = max(start, release.start), min(finish, release.stop)
                    if stop <= first:
                        quality["outside_window"] += 1
                        continue
                    hist = self.history[target]
                    if start >= release.start:
                        hist.arrival(start, booked, quality)
                        hist.stays[(finish - start).days] += 1
                    if first != start or stop != finish:
                        quality["clipped_rows"] += 1
                    quality["person_nights"] += (stop - first).days * people
                    while first < stop:
                        hist.night(first, people)
                        first += DAY
                hist.rows += 1
                quality["used_rows"] += 1
            if nightly:
                self._finish_nightly(reservations, release.stop, quality)
        if not quality["used_rows"] or quality["used_rows"] < 0.9 * quality["input_rows"]:
            raise ValueError(f"Too few usable rows in {release.title}: {quality}")
        self.last_stop = release.stop
        return {"layout": "nightly" if nightly else "interval", "encoding": encoding, **quality}

    def _finish_nightly(self, reservations, stop, quality):
        for token, nights in reservations.items():
            start = token[1]
            last = max(nights)
            if last == stop - DAY:
                if stop < CUTOVER:
                    self.carry[token] = nights
                else:
                    quality["migration_boundary_stays"] += 1
                continue
            # A duration needs a complete run starting on arrival at the same area.
            if (start in nights and (last - start).days + 1 == len(nights)
                    and all(entry[0] == nights[start][0] for entry in nights.values())):
                self.history[nights[start][0]].stays[len(nights)] += 1
            else:
                quality["incomplete_stays"] += 1
