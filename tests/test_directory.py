import unittest

from campscout.directory import build_directory


def camp(cid=42, title="Paddys Creek camping area"):
    return {
        "type": "campground", "matrixid": str(cid), "parentID": "101",
        "park": "Example National Park", "title": title,
        "regions_list": ["brisbane"], "access_list": [], "facilities_list": ["parking"],
        "latLong": ["-27.4", "152.7"], "closed": False,
        "clickTrackingUrl": (
            "https://example.org/redirect?auth=TEMP&url="
            f"https%3A%2F%2Fparks.qld.gov.au%2Fparks%2Fexample%2Fcamping%2F{cid}"
        ),
    }


def point(oid=7, lat=-27.4):
    return {
        "type": "Feature", "id": oid,
        "properties": {"objectid": oid, "name": "Paddy’s Creek Campground"},
        "geometry": {"type": "Point", "coordinates": [152.7, lat]},
    }


def build(camps, points):
    return build_directory(
        {"items": camps, "resultsCounts": len(camps)},
        {"type": "FeatureCollection", "features": points},
    )


class DirectoryTest(unittest.TestCase):
    def test_clean_geojson_and_official_link(self):
        result = build([camp()], [point()])
        row = result["42"]
        self.assertEqual(row["id"], "42")
        self.assertEqual(row["geometry"], {"type": "Point", "coordinates": [152.7, -27.4]})
        props = row["properties"]
        self.assertEqual(props["url"], "https://parks.qld.gov.au/parks/example/camping/42")
        self.assertEqual(props["coordinate_check"], "within_1km")
        self.assertEqual(props["qspatial_id"], "7")
        self.assertEqual(props["qspatial_distance_m"], 0)
        self.assertEqual(props["access"], [])
        self.assertNotIn("closed", props)
        self.assertNotIn("TEMP", str(row))

    def test_distant_match_retains_official_point(self):
        row = build([camp()], [point(lat=-27.41)])["42"]
        self.assertEqual(row["properties"]["coordinate_check"], "review")
        self.assertAlmostEqual(row["properties"]["qspatial_distance_m"], 1112, delta=1)
        self.assertEqual(row["geometry"]["coordinates"], [152.7, -27.4])

    def test_ambiguous_or_missing_candidates_are_not_guessed(self):
        cases = [
            ([camp(), camp(43, "Paddys Creek")], [point()], "ambiguous"),
            ([camp()], [point(), point(8, -27.42)], "ambiguous"),
            ([camp(title="Paddys Creek 2")], [point()], "unmatched"),
        ]
        for sites, points, status in cases:
            result = build(sites, points)
            self.assertEqual(len(result), len(sites))
            for row in result.values():
                props = row["properties"]
                self.assertEqual(props["coordinate_check"], status)
                self.assertIsNone(props["qspatial_id"])
                self.assertIsNone(props["qspatial_distance_m"])

    def test_bad_camp_is_rejected(self):
        for field, value in [
            ("latLong", ["152.7", "-27.4"]), ("latLong", [None, None]),
            ("latLong", ["NaN", "152.7"]), ("latLong", [1]),
            ("matrixid", ""), ("parentID", None), ("title", "  "), ("park", None),
            ("regions_list", "brisbane"), ("access_list", None), ("facilities_list", [""]),
            ("type", "park"), ("clickTrackingUrl", "https://example.org/"),
            ("clickTrackingUrl", "https://example.org/?url=https://parks.qld.gov.au.fake/parks/x"),
        ]:
            with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                build([camp() | {field: value}], [point()])

    def test_bad_spatial_inputs_or_duplicate_ids_are_rejected(self):
        for camps, points in [
            ([camp(), camp()], [point()]),
            ([camp(), camp(44) | {"park": "Other park"}], [point()]),
            ([camp()], [point(), point()]),
            ([camp()], [point() | {"geometry": None}]),
            ([camp()], [point() | {"id": 8}]),
            ([camp()], [point(lat=float("inf"))]),
            ([camp()], []), ([], [point()]),
        ]:
            with self.subTest(camps=camps, points=points), self.assertRaises(ValueError):
                build(camps, points)

    def test_incomplete_sources_are_rejected(self):
        sites = {"items": [camp()], "resultsCounts": 1}
        spatial = {"type": "FeatureCollection", "features": [point()]}
        with self.assertRaises(ValueError):
            build_directory(sites | {"resultsCounts": 2}, spatial)
        for extra in [{"exceededTransferLimit": True}, {"properties": {"exceededTransferLimit": True}}]:
            with self.assertRaises(ValueError):
                build_directory(sites, spatial | extra)
