# CampScout

Queensland camping data for a map and trip planner. Phase 1 includes the campground directory, historical demand statistics and a reproducible Python importer. The checked-in [public data](public/data/) is ready to use without downloading the raw reports.

## Snapshot

The 22 December 2026 build covers **1 January 2023 to 30 September 2026**. It reads 16 Queensland Parks and Wildlife Service (QPWS) camping releases, containing 1,493,032 rows in two different formats.

| Measure | Result |
| --- | ---: |
| Official directory entries across 154 park listings | 518 |
| Entries with individual or shared history | 504 |
| Unique demand series, including 14 shared groups | 489 |
| Booked person-nights across all releases | 4,709,187 |
| Person-nights linked to the directory | 4,689,246 (99.58%) |
| Person-nights held back for review | 19,941 |
| Unresolved historical park and area labels | 55 |

A person-night means one person on a permit for one night, including infants. The figures describe bookings. They cannot establish attendance, capacity, vacancies, current closures or safety. Some points represent whole zones or walking routes. Use the linked official pages for current travel information.

## Run

Use Python 3.11 or newer from the repository root. The pipeline uses the standard library only. The initial download is about 180 MiB. The tests run offline using synthetic reports and the committed snapshot.

```sh
python -m unittest discover -v
python -m campscout
python -m campscout --offline
```

The default build queries the CKAN catalogue and current directory and spatial feeds, verifies cached CSVs against Queensland's archive information, then fetches missing or revised reports. The offline build reuses the complete local cache. For an isolated run, use `python -m campscout --cache .cache/fresh --output .cache/preview`. Keep raw files in the ignored cache. Commit only the four aggregate files when updating the snapshot.

The [data workflow](.github/workflows/data.yml) tests pushes to main and pull requests. Monthly and manual runs also rebuild and upload the four files as a reviewable artifact. The workflow has read-only repository access. Review the metadata and unmatched labels before replacing the published files. If an official ID disappears, check its replacement in the Parks directory and review the corresponding rows in [aliases.csv](seeds/aliases.csv) and [shared.csv](seeds/shared.csv).

## Use the data

| File | Purpose |
| --- | --- |
| [campgrounds.geojson](public/data/campgrounds.geojson) | WGS84 points in longitude, latitude order, identifiers, access, facilities, regions, official links and coordinate checks |
| [demand-stats.json](public/data/demand-stats.json) | Calendar months and historical series keyed by demand ID |
| [metadata.json](public/data/metadata.json) | Reporting windows, input sources and checksums, output digests, import diagnostics and counts |
| [unmatched.json](public/data/unmatched.json) | Historical names and aggregate counts requiring review, without guessed coordinates |

```js
const [map, demand] = await Promise.all(
  ["campgrounds.geojson", "demand-stats.json"].map(async file => {
    const response = await fetch(`./data/${file}`);
    if (!response.ok) throw new Error(`Could not load ${file}`);
    return response.json();
  })
);
const camp = map.features.find(f => f.id === "157834");
const history = demand.series[camp.properties.demand_id] ?? null;
console.log(camp.properties.name, history?.median_stay_nights);
```

For example, Charlie Moreland camping area has 105,167 booked person-nights in this snapshot. Its median stay is two nights. Its average booked count per Saturday night is 168.856, compared with 41.107 per Monday night. These are historical averages over the full reporting window.

### Join and interpret the series

- Treat directory IDs as strings. Join through `feature.properties.demand_id`. A null ID means no matched history and must never appear as a quiet campsite.
- Some permits cover a whole campground while the directory separates tent, trailer, group or access options. These entries share one series. Display its area name and count the series **once** in totals. Its `campground_ids` list identifies the members. The `shared_person_nights` field counts generic records already included in the total. The point-level `direct_person_nights` counts only records specifically attributable to that listing.
- `by_month` aligns with the top-level `months` list. `month_mean` runs January to December. `weekday_mean` runs Monday to Sunday. Means divide person-nights by the number of corresponding calendar days across all reports, including dates with no records. A zero can reflect closures, renaming or changing coverage. Check `first_month`, `last_month` and `active_months` when comparing sites.
- `seasonal_index` scales each area's monthly daily means to its own peak of 100. It is withheld below 30 arrival records or 12 active reporting months. These are screening thresholds, not statistical confidence levels. The index cannot compare absolute crowds across sites.
- `arrivals` counts party arrival records, which may include several stops on one itinerary. `median_lead_days` and `median_stay_nights` use unweighted arrival records with valid observations. Their sample sizes are `lead_samples` and `stay_samples`. Missing medians are null.
- Check `coordinate_check` before presenting map pins. QPWS supplies the displayed point. A separate QSpatial comparison found 379 unique name matches within 1 km and six farther away, flagged `review`. Another 133 had no unique comparison. Empty facility or access lists mean no tags were supplied. Respect current restrictions even if a historic facility tag permits an activity.

## How the importer works

1. Discover camping-only CSVs from 2023 onward, ignoring vehicle permits. Stop on incomplete coverage, overlapping releases, failed archive checks or unfamiliar layouts.
2. Read Australian dates and UTF-8 or Windows-1252 text. Legacy files contain one row per reservation night. Count the party on each night and carry unfinished reservations over quarter boundaries. Count durations only for consecutive observed nights from the same arrival and area. The January 2025 file extends to 2 February. Exclude unresolved durations at the reporting-system change.
3. From 3 February 2025, read arrival-inclusive, departure-exclusive intervals. Clip nights to the owning reporting window. Count the arrival, full booked stay length and lead time in the arrival window only. Anonymous identical rows can be different parties, and itinerary IDs can span multiple stops. Both are retained. Exclude invalid party counts and omit invalid leads from lead summaries only.
4. Normalise case, punctuation, spacing and encoding. Match park and area together using the official directory or a reviewed mapping. Keep unresolved names in the audit file. Combine historical sub-sites only at the level represented in the official directory.
5. Check all sums before exporting. A release with under 90% usable rows or a build with under 95% of person-nights mapped stops for review. No customer postcodes, reservation identifiers or individual dates are exported.

## Sources and attribution

© State of Queensland. Adapted and aggregated by CampScout under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Retain attribution when reusing the data.

- [Camping and vehicle permits](https://www.data.qld.gov.au/dataset/camping-and-vehicle-permits), Queensland Parks and Wildlife Service. The metadata file records each CSV URL and SHA-256.
- [Find a camping area](https://parks.qld.gov.au/parks?type=campground), Queensland Parks and forests. CampScout uses the search page's data feed for names, coordinates, tags and links. This feed can change with the website. [Department copyright terms](https://www.detsi.qld.gov.au/help/legal/copyright). Images, logos and tracking parameters are excluded.
- [Tourist points, Queensland](https://spatial-gis.information.qld.gov.au/arcgis/rest/services/Structure/PhysicalInfrastructure/MapServer/60), Department of Natural Resources and Mines, Manufacturing and Regional and Rural Development. Used to compare uniquely named camping grounds.
