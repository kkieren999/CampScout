"""Prepare disjoint, map-ready historical series and reconciliation metadata."""
from collections import Counter
from datetime import timedelta

from .permits import DAY, History


def median(counts):
    n = counts.total()
    if not n:
        return None
    seen, middle = 0, []
    for value, count in sorted(counts.items()):
        for rank in ((n - 1) // 2, n // 2):
            if seen <= rank < seen + count:
                middle.append(value)
        seen += count
        if len(middle) == 2:
            return sum(middle) / 2


def combine(histories):
    total = History()
    for h in histories:
        total.rows += h.rows
        total.arrivals += h.arrivals
        for name in ("by_month", "by_day", "lead", "stays"):
            getattr(total, name).update(getattr(h, name))
    return total


def calendar_window(start, stop):
    months, weekdays = Counter(), Counter()
    while start < stop:
        months[start.year, start.month] += 1
        weekdays[start.weekday()] += 1
        start += DAY
    return months, weekdays


def summarise(history, months, weekdays):
    volumes = [history.by_month[k] for k in months]
    active = [ym for ym in months if history.by_month[ym]]
    if (not active or sum(volumes) != history.by_day.total()
            or sum(volumes) != history.by_month.total()):
        raise ValueError("Inconsistent month and weekday totals")
    monthly, days = Counter(), Counter()
    for ym, length in months.items():
        monthly[ym[1]] += history.by_month[ym]
        days[ym[1]] += length
    means = [monthly[m] / days[m] if days[m] else None for m in range(1, 13)]
    peak = max(x for x in means if x is not None)
    return {
        "person_nights": sum(volumes),
        "arrivals": history.arrivals,
        "first_month": "%04d-%02d" % active[0],
        "last_month": "%04d-%02d" % active[-1],
        "active_months": len(active),
        "by_month": volumes,
        "weekday_mean": [round(history.by_day[i] / weekdays[i], 3) if weekdays[i] else None
                         for i in range(7)],
        "month_mean": [round(x, 3) if x is not None else None for x in means],
        "seasonal_index": [round(100 * x / peak) if x is not None else None for x in means]
                          if history.arrivals >= 30 and len(active) >= 12 else None,
        "median_lead_days": median(history.lead),
        "lead_samples": history.lead.total(),
        "median_stay_nights": median(history.stays),
        "stay_samples": history.stays.total(),
    }


def assemble(directory, matcher, histories, start, stop):
    months, weekdays = calendar_window(start, stop)
    series, unresolved = {}, []
    grouped = {}
    for group, members in sorted(matcher.groups.items()):
        for uid in members:
            if uid in grouped:
                raise ValueError(f"Multiple aggregate parents for {uid}")
            grouped[uid] = group
        # Each source night appears in only one series. Never split a generic
        # permit proportionally or duplicate it for tent and trailer listings.
        shared = histories.get(group, History())
        total = combine([shared] + [histories[uid] for uid in members if uid in histories])
        if total.rows:
            series[group] = {
                **matcher.labels[group], "campground_ids": members,
                "shared_person_nights": shared.by_day.total(),
                **summarise(total, months, weekdays),
            }
    for uid, feature in directory.items():
        props = feature["properties"]
        if uid not in grouped and uid in histories:
            series[uid] = {
                "campground_ids": [uid], "name": props["name"], "park": props["park"],
                **summarise(histories[uid], months, weekdays),
            }
        sid = grouped.get(uid, uid)
        props["demand_id"] = sid if sid in series else None
        props["direct_person_nights"] = histories[uid].by_day.total() if uid in histories else None
    for k, h in histories.items():
        if isinstance(k, tuple):
            unresolved.append({"park": k[0], "area": k[1], "person_nights": h.by_day.total(),
                               "source_rows": h.rows})
    unresolved.sort(key=lambda r: (-r["person_nights"], r["park"], r["area"]))
    summary = {
        "from": start.isoformat(), "through": (stop - timedelta(days=1)).isoformat(),
        "campgrounds": len(directory),
        "parks": len({f["properties"]["park_id"] for f in directory.values()}),
        "coordinate_checks": dict(Counter(f["properties"]["coordinate_check"] for f in directory.values())),
        "direct_campgrounds": len(directory.keys() & histories.keys()),
        "campgrounds_with_series": sum(f["properties"]["demand_id"] is not None for f in directory.values()),
        "series": len(series),
        "group_series": sum(len(v["campground_ids"]) > 1 for v in series.values()),
        "unmatched_labels": len(unresolved),
        "unmatched_person_nights": sum(v["person_nights"] for v in unresolved),
        "shared_person_nights": sum(v.get("shared_person_nights", 0) for v in series.values()),
        "mapped_person_nights": sum(v["person_nights"] for v in series.values()),
        "all_person_nights": sum(h.by_day.total() for h in histories.values()),
    }
    if summary["all_person_nights"] != summary["mapped_person_nights"] + summary["unmatched_person_nights"]:
        raise ValueError("Unbalanced demand totals")
    return {
        "campgrounds.geojson": {"type": "FeatureCollection", "features": list(directory.values())},
        "demand-stats.json": {"months": ["%04d-%02d" % k for k in months], "series": series},
        "unmatched.json": unresolved,
    }, summary
