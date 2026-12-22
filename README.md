# CampScout

[Open CampScout](https://campscout-queensland.racingelm2048.chatgpt.site) to find Queensland campgrounds and compare historical booking patterns. The React app reads the aggregated public files directly. No server, account, permit downloads or API keys are required to run the web app.

## Web app

From the repository root with Node.js 24 and npm, run the following commands.

```sh
npm ci
npm test
npm run dev
```

`npm run build` type-checks the TypeScript source and creates the production site in `dist/`. Use `npm run preview` to inspect the build locally. Serve the entire directory over HTTP, including the `.geojson` files. Vite uses relative asset paths and client-side hash routes, so static hosts can serve profile and map links without rewrite rules. The [web workflow](.github/workflows/web.yml) tests and builds on pushes to main and pull requests. Hosting is a separate release step. A GitHub push does not update the hosted copy.

- Search matches all words across the campground name, park and region. Selected tags are combined with AND. Missing access or facility tags stay unknown.
- Choosing a month changes historical figures on cards and preselects that month on profiles. “Lowest average” ranks by people booked per night, using the selected calendar month or an equally weighted mean of the 12 calendar months. Sparse histories and zero-coverage months sort last. “Most booked” uses total person-nights for the full period. Featured results show one campground from each matching park before repeats.
- Discovery and map filters travel in the URL. Saved IDs use browser-local storage. Private browsing or clearing site data may remove them. Map tiles load from OpenStreetMap and a [local overview](public/map/README.txt) provides geographic context when tiles fail.
- Direct reservations are handled by official services. Eight featured links are verified from Queensland Parks pages in this snapshot. All other entries use the corresponding official campground page. A permit area can cover multiple camps.
- [Photo credits](src/credits.json) include authors, source pages and licences. Images are resized, converted to WebP and cropped for display, with each version retained under the linked licence. Photo labels distinguish the campground from nearby features, park scenery and the wider region. Labelled artwork fills remaining gaps. The hero is an original AI-generated illustration. [Browser software and fonts](public/licences.txt) and [map credits](public/map/README.txt) have separate licences.

## Phase 6 · Campground photography

[Photo galleries](https://campscout-queensland.racingelm2048.chatgpt.site/#/discover?photos=gallery) shows listings with at least two matched pictures. Choose **Filters → Campground photos** for [on-site pictures first](https://campscout-queensland.racingelm2048.chatgpt.site/#/discover?photos=campground). This release has 116 credited photographs, 208 galleries and 11 photographs taken at nine camping areas. Several show wildlife or the view from camp, and some are historical. Check the caption and date before relying on a photo for planning. The Whitehaven picture gives the original upload year. Information on photographed signs may be out of date.

- Swipe, drag or use the arrows to browse. Select a photo for the fullscreen viewer. Use the thumbnails, left and right keys, Home or End to navigate. Escape returns to the selected image on the card. Select the campground name for its profile.
- Each image in the [catalogue](src/credits.json) has an author, caption, original file page and licence. The viewer links to the source and terms. All images are local WebP files, and the gallery loads neighbouring photos as you interact. The site records no photo browsing history.
- [Matching](src/photos.ts) uses reviewed directory IDs. `campIds` identifies the actual campground, `nearbyIds` locates nearby features, and `parkIds` provides park context. When none match, a labelled regional image or illustration can fill the card. Those fallbacks do not create galleries.

### Finding more campground photographs

The [review tool](scripts/photo_candidates.py) lists the 50 most booked listings without an on-site image, using permit-area person-nights. Shared areas may tie. It supplies links to Commons searches and can fetch metadata for a single location. It never imports results into the app.

```sh
python3 scripts/photo_candidates.py
python3 scripts/photo_candidates.py --camp 222578
python3 scripts/photo_candidates.py --camp 204299 --category 'Inskip, Queensland'
```

The first command works offline. Use `--term` to refine a search, or `--category` to retrieve files in a known Commons category without the text search service. A result is only a candidate. Check the original page, author, terms, date and actual depicted location before publishing. Preserve the linked licence, including ShareAlike where applicable. Queensland Parks' [general copyright notice](https://www.detsi.qld.gov.au/help/legal/copyright) excludes images. Obtain separate rights before reusing those photos.

Add reviewed WebP files to `public/images` and their credits under the matching key. Include a `dateLabel` for on-site images. Keep source downloads in the ignored cache. Run both test suites and the web build before release.

## Trip planner

[Plan a trip](https://campscout-queensland.racingelm2048.chatgpt.site/#/plan) or choose **Add to trip** on a campground profile. Start with the next Friday–Sunday weekend in Queensland, switch to the following Monday–Wednesday, or set your own dates. You can compare up to three campgrounds. Search all parks, use the same facility filters as discovery, or limit the selection to places you have saved. Tap a campground name for the full profile.

- The check-in date counts as the first night. Check-out is excluded. All calendar calculations use date-only values, with the current day determined in Australia/Brisbane. Stays are limited to 1–366 nights in the planner. The park sets its own permit limits.
- The comparison shows two separate historical averages for people booked per night. The seasonal value weights the monthly means by the number of nights in each month. The weekday value weights the weekday means by the nights of the week included in the trip. The chart highlights those weekdays. The relative seasonal figure compares each area to its own busiest month. We cannot infer a month-by-weekday average from these separate totals.
- Suggestions compare equal-length stays starting one to seven days later. All nights must lie in the original arrival month. The earliest alternative with the lowest weekday average wins only if it improves on the selected dates. Choosing it updates all columns. Holidays, events, closures and individual site capacity are not modelled. Never interpret this as a forecast or confirmation of vacancies.
- A listing with missing or limited history, or no recorded bookings in any relevant month or weekday, has no estimated averages or suggested dates. Shared permit groups are labelled. The planner never combines their totals.
- The most recent edited trip is saved locally. Shared links store only arrival, departure and campground IDs in the URL fragment. Visiting a shared link does not replace an existing draft until you edit it. After dates pass, a locally restored trip keeps the places and moves the dates to the next weekend. A shared link preserves its original dates.

The implementation lives in [Planner.tsx](src/Planner.tsx), [planning.ts](src/planning.ts) and [trip.ts](src/trip.ts). The date, comparison and link tests run with the other web tests.

## Saved itineraries and trip preparation

Go to [Saved trips](https://campscout-queensland.racingelm2048.chatgpt.site/#/trips) and select **New trip**. Alternatively, choose **Save itinerary** above the comparison in the trip planner.

1. Give the itinerary a name, choose the first campground and set the arrival date. The planner supplies the dates and first shortlisted campground when available. Use **Change** or **Add stop** to search all listings. Shortlisted places and favourites appear first.
2. Set nights per stop. The editor calculates consecutive dates in order, with one night minimum per stop and up to 366 nights total. Adding a stop moves one night from the last multi-night stay or extends checkout by a day. Reorder stops before saving. None of these actions reserves a site.
3. Check the individual park links and customise your packing list. Starter suggestions come from the access and activity tags at the selected stops. Add, rename, tick or remove items. Resetting checks keeps item names. Editing the itinerary preserves the checklist, including custom entries, and adds suggestions for newly introduced activities.
4. **Export calendar** creates a local iCalendar file with one all-day event per stop. The end date is checkout, so it is exclusive. Each entry includes the campground, park and official page. The file omits free-text notes and packing items. Import it into your calendar app. Re-export after changes because the file is a snapshot.

Named itineraries keep their original dates even after the trip. Each is stored under a separate browser-local key starting with `campscout:itinerary:v1:`. An itinerary URL contains a local identifier and only opens the saved details on that browser. The existing **Share trip** link in the planner still shares only proposed dates and campground IDs. Other people using the same browser profile can see your saved trips and notes. Clearing site data removes them.

## Phase 5 · Park alerts and weather

Open a saved trip and select a stop under **Park alerts & weather**. Each stop uses its own dates, including the day you travel home. The planner has an expandable conditions panel on each comparison card, and campground profiles show the next three days. Conditions are independent of historical demand. A quieter date can still coincide with a closure.

- Alerts match affected park names and date ranges, including a named section when a notice covers its parent park. A section-specific notice does not match sibling sections. Unrecognised periods remain visible for manual checking. Closures and access restrictions sort first. A park notice may concern only a facility, track or road. Check the linked notices and confirm access with the park, even when no alerts match.
- The browser loads the [latest statewide update](https://raw.githubusercontent.com/kkieren999/CampScout/park-alerts/park-alerts.json). If the feed fails, CampScout uses a verified copy from the session or release when available. The screen shows the collection time in Queensland time, warns at three hours and hides notices at 24 hours. The refresh button checks for a newer update without triggering a collection. This service cannot guarantee immediate warnings.
- [Open-Meteo](https://open-meteo.com/en/docs) supplies a 14-day forecast at each campground point in Australia/Brisbane. Daily high and low temperatures, peak hourly precipitation probability, total precipitation, weather code and maximum 10 m wind speed are model estimates. Some campground points represent a wider area. Check [Bureau warnings](https://www.bom.gov.au/weather-and-climate/warnings-and-alerts) before travelling. Future trips outside the window show a date to check back. Past weather and notices are not archived in the app.
- Forecast requests use public campground coordinates and a fixed window. They omit the itinerary, trip dates, browser location, packing list and notes. Requests go directly from the browser to GitHub and Open-Meteo, which can see the requester's IP address. Responses are reused in memory for up to 15 minutes. Forecasts and alerts can fail independently.
- Weather data by Open-Meteo, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), filtered to the displayed dates and rounded for presentation. This build assumes non-commercial use of the free API. Review [Open-Meteo's terms and quotas](https://open-meteo.com/en/terms) before monetisation or scaling.

### Queensland park alerts

CampScout adapts the [Queensland Parks alerts](https://parks.qld.gov.au/park-alerts) listing. © State of Queensland (Department of the Environment, Tourism, Science and Innovation), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [importer](scripts/park_alerts.py) keeps notice IDs, titles, categories, effective periods and affected parks. It converts recognised periods to inclusive calendar dates and preserves the original wording. Publication dates are separate from dates of effect.

Run `python3 scripts/park_alerts.py` to refresh the [bundled snapshot](public/conditions/park-alerts.json) before a release. The importer requests the statewide listing once. Unexpected structure, duplicate IDs, inconsistent counts or an empty listing stop publication and leave the previous file intact.

The [park alerts workflow](.github/workflows/park-alerts.yml) is scheduled hourly at 23 minutes past the hour in UTC. It also runs on importer or workflow changes on main and can be started manually from Actions. It publishes only the validated JSON on the [park-alerts branch](https://github.com/kkieren999/CampScout/tree/park-alerts), leaving the application and release snapshot on main unchanged. The repository must be public for unauthenticated feed access and the workflow needs permission to write that branch. Check the last successful run and the JSON collection time if updates stop. Hosting updates remain a separate step.

## Data foundations

The directory, historical statistics and Python importer can be used independently of the web app.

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

## Refresh the data

Use Python 3.11 or newer from the repository root. The pipeline uses the standard library only. The initial download is about 180 MiB. The tests run offline using synthetic reports and the committed snapshot.

```sh
python -m unittest discover -v
python -m campscout
python -m campscout --offline
```

The default build queries the CKAN catalogue and current directory and spatial feeds, verifies cached CSVs against Queensland's archive information, then fetches missing or revised reports. The offline build reuses the complete local cache. For an isolated run, use `python -m campscout --cache .cache/fresh --output .cache/preview`. Keep raw files in the ignored cache. The core pipeline produces four aggregate files. Regenerate the optional web summaries from the same directory cache before publishing updated data.

```sh
python scripts/park_details.py --fetch 158517 167787 162756 161937 154407 160566 155726 157549
```

The script uses the QPWS directory text and checks requested pages for a matching canonical URL and a unique official booking link. It caches responses in `.cache/park-pages/` and spaces new page requests at least 20 seconds apart. Without `--fetch` only cached pages are used. A missing or ambiguous link falls back to the listing’s official page. Review and commit only the five public data files. Run both test suites and rebuild the web app before redeploying.

The [data workflow](.github/workflows/data.yml) tests pushes to main and pull requests. Monthly and manual runs also rebuild and upload the five files as a reviewable artifact. The workflow has read-only repository access. Review the metadata and unmatched labels before replacing the published files. If an official ID disappears, check its replacement in the Parks directory and review the corresponding rows in [aliases.csv](seeds/aliases.csv) and [shared.csv](seeds/shared.csv).

## Use the data

| File | Purpose |
| --- | --- |
| [campgrounds.geojson](public/data/campgrounds.geojson) | WGS84 points in longitude, latitude order, identifiers, access, facilities, regions, official links and coordinate checks |
| [demand-stats.json](public/data/demand-stats.json) | Calendar months and historical series keyed by demand ID |
| [park-details.json](public/data/park-details.json) | QPWS summaries and verified direct booking links keyed by campground ID |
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

Descriptions © [State of Queensland (Department of the Environment, Tourism, Science and Innovation)](https://www.detsi.qld.gov.au/help/legal/copyright) 2017–2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Some descriptions shortened.

© State of Queensland. Adapted and aggregated by CampScout under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Retain attribution when reusing the data.

- [Camping and vehicle permits](https://www.data.qld.gov.au/dataset/camping-and-vehicle-permits), Queensland Parks and Wildlife Service. The metadata file records each CSV URL and SHA-256.
- [Find a camping area](https://parks.qld.gov.au/parks?type=campground), Queensland Parks and forests. CampScout uses the search page's data feed for names, coordinates, tags and links. This feed can change with the website. [Department copyright terms](https://www.detsi.qld.gov.au/help/legal/copyright). Images, logos and tracking parameters are excluded.
- [Tourist points, Queensland](https://spatial-gis.information.qld.gov.au/arcgis/rest/services/Structure/PhysicalInfrastructure/MapServer/60), Department of Natural Resources and Mines, Manufacturing and Regional and Rural Development. Used to compare uniquely named camping grounds.
