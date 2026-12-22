"""Build the QPWS campground directory and check points against QSpatial."""

from collections import Counter, defaultdict
from math import asin, cos, radians, sin, sqrt
import re
import unicodedata
from urllib.parse import parse_qs, urlsplit


def _text(value, field):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"Missing or invalid {field}")
    return value.strip()


def _id(value, field):
    value = str(value)
    if not re.fullmatch(r"[1-9][0-9]*", value):
        raise ValueError(f"Invalid {field}: {value!r}")
    return value


def _tags(camp, field):
    tags = camp.get(field)
    if not isinstance(tags, list):
        raise ValueError(f"Missing or invalid {field}")
    # An empty list means no information is published for this field.
    return sorted({_text(tag, field) for tag in tags})


def _coordinates(pair, *, lat_first=False):
    if not isinstance(pair, list) or len(pair) != 2 or any(isinstance(v, bool) for v in pair):
        raise ValueError("Expected a pair of coordinates")
    try:
        lon, lat = map(float, reversed(pair) if lat_first else pair)
    except (TypeError, ValueError, OverflowError) as exc:
        raise ValueError("Invalid coordinates") from exc
    # Loose statewide bounds catch swapped axes, projected units and nonfinite data.
    if not (137.8 <= lon <= 154.5 and -30 <= lat <= -9):
        raise ValueError(f"Coordinates outside Queensland bounds: {pair!r}")
    return [lon, lat]


def _url(camp):
    tracking = _text(camp.get("clickTrackingUrl"), "clickTrackingUrl")
    urls = parse_qs(urlsplit(tracking).query).get("url", [])
    if len(urls) != 1:
        raise ValueError("Expected one QPWS campground URL")
    url = urlsplit(urls[0])
    if (url.scheme != "https" or url.netloc != "parks.qld.gov.au"
            or not url.path.startswith("/parks/")):
        raise ValueError("Invalid QPWS campground URL")
    # Never publish the redirect's query, authentication or tracking parameters.
    return url._replace(query="", fragment="").geturl()


def _key(title):
    folded = unicodedata.normalize("NFKD", title.casefold())
    plain = re.sub("[^a-z0-9]", "", folded)
    return re.sub(r"(?:campground|campinggrounds?|campingareas?|camping|camparea|camp|campsites?)$", "", plain)


def _metres(first, second):
    lon1, lat1 = map(radians, first)
    lon2, lat2 = map(radians, second)
    h = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin((lon2 - lon1) / 2) ** 2
    return 12_742_000 * asin(sqrt(h))


def _index_points(points):
    if (not isinstance(points, dict) or points.get("type") != "FeatureCollection"
            or not isinstance(points.get("features"), list) or not points["features"]
            or points.get("exceededTransferLimit")
            or not isinstance(points.get("properties", {}), dict)
            or points.get("properties", {}).get("exceededTransferLimit")):
        raise ValueError("Missing or incomplete QSpatial FeatureCollection")
    index = defaultdict(list)
    seen = set()
    for point in points["features"]:
        if not isinstance(point, dict) or point.get("type") != "Feature":
            raise ValueError("Expected QSpatial GeoJSON feature")
        props, geo = point.get("properties"), point.get("geometry")
        if not isinstance(props, dict) or not isinstance(geo, dict) or geo.get("type") != "Point":
            raise ValueError("Expected QSpatial point with properties")
        oid = _id(props.get("objectid", point.get("id")), "QSpatial objectid")
        if "id" in point and str(point["id"]) != oid:
            raise ValueError("Conflicting QSpatial object identifiers")
        if oid in seen:
            raise ValueError(f"Duplicate QSpatial objectid {oid}")
        seen.add(oid)
        name = _text(props.get("name"), "QSpatial name")
        index[_key(name)].append((oid, _coordinates(geo.get("coordinates"))))
    return index


def build_directory(camps: dict, points: dict) -> dict[str, dict]:
    """Return GeoJSON features keyed by QPWS matrix ID. Keep QPWS coordinates.

    QSpatial supplies no park identifier. Compare only when the normalised
    campground name is unique on both sides. Distances above 1 km need review.
    """
    if (not isinstance(camps, dict) or not isinstance(camps.get("items"), list)
            or not camps["items"] or type(camps.get("resultsCounts")) is not int
            or camps["resultsCounts"] != len(camps["items"])):
        raise ValueError("Missing or incomplete QPWS campground results")
    index = _index_points(points)
    result, parks = {}, {}
    counts = Counter()
    for camp in camps["items"]:
        if not isinstance(camp, dict) or camp.get("type") != "campground":
            raise ValueError("Expected QPWS campground")
        cid = _id(camp.get("matrixid"), "matrixid")
        if cid in result:
            raise ValueError(f"Duplicate QPWS matrixid {cid}")
        park_id = _id(camp.get("parentID"), "parentID")
        park = _text(camp.get("park"), "park")
        if parks.setdefault(park_id, park) != park:
            raise ValueError(f"Conflicting park names for parentID {park_id}")
        name = _text(camp.get("title"), "title")
        counts[_key(name)] += 1
        props = {
            "name": name, "park": park, "park_id": park_id,
            "regions": _tags(camp, "regions_list"),
            "access": _tags(camp, "access_list"),
            "facilities": _tags(camp, "facilities_list"),
            "url": _url(camp),
            "coordinate_check": "unmatched", "qspatial_id": None, "qspatial_distance_m": None,
        }
        result[cid] = {
            "type": "Feature", "id": cid, "properties": props,
            "geometry": {"type": "Point", "coordinates": _coordinates(camp.get("latLong"), lat_first=True)},
        }
    for row in result.values():
        props = row["properties"]
        key = _key(props["name"])
        candidates = index.get(key)
        if not key or not candidates:
            continue
        if len(candidates) != 1 or counts[key] != 1:
            props["coordinate_check"] = "ambiguous"
            continue
        oid, coords = candidates[0]
        distance = _metres(row["geometry"]["coordinates"], coords)
        props.update(
            coordinate_check="review" if distance > 1000 else "within_1km",
            qspatial_id=oid, qspatial_distance_m=round(distance),
        )
    return dict(sorted(result.items()))
