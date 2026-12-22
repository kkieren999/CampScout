"""Rank gaps in on-site photography or look up one campground on Commons.

Without arguments, print a review queue for the most booked sites that
lack a verified on-site picture. --camp does one read-only lookup.
No result automatically becomes a photograph in CampScout.
"""

import argparse
import html
import json
from pathlib import Path
import re
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'public/data'
AGENT = 'CampScout/0.6 (https://github.com/kkieren999/CampScout)'


def query_for(camp):
    name = re.sub(r'\s+(?:camping area.*|(?:great walk )?camp sites?|campground|(?:remote )?(?:bush )?camp)$', '', camp['name'], flags=re.I)
    return f'"{name}" camping Queensland filetype:bitmap'


def queue(camps, demand, credits):
    covered = {i for photo in credits.values() for i in photo.get('campIds', [])}
    gaps = [c for c in camps if c['id'] not in covered]
    gaps.sort(key=lambda c: -demand.get(c['demand_id'], {}).get('person_nights', -1))
    for camp in gaps:
        link = 'https://commons.wikimedia.org/wiki/Special:MediaSearch?' + urlencode({
            'type': 'image', 'search': query_for(camp),
        })
        yield dict(id=camp['id'], name=camp['name'], park=camp['park'], search=link)


def candidates(pages, credits):
    used = {c['title'].replace('_', ' ') for c in credits.values()}
    for page in sorted(pages, key=lambda p: p.get('index', 0)):
        title = page['title'].removeprefix('File:').replace('_', ' ')
        if title in used or not page.get('imageinfo'):
            continue
        info = page['imageinfo'][0]

        def field(name):
            raw = info.get('extmetadata', {}).get(name, {}).get('value', '')
            return ' '.join(html.unescape(re.sub(r'<[^>]+>', '', raw)).split())

        licence = field('LicenseShortName')
        if not re.fullmatch(r'CC BY(?:-SA)? [0-9.]+|CC0|Public domain', licence):
            continue
        if not field('Artist') or not info.get('descriptionurl'):
            continue
        used.add(title)
        yield dict(title=title, source=info['descriptionurl'], artist=field('Artist'),
                   license=licence, licenseUrl=field('LicenseUrl'), description=field('ImageDescription'),
                   width=info['width'], height=info['height'])


def lookup(term, category=False):
    params = dict(action='query', format='json', prop='imageinfo', iiprop='url|size|extmetadata',
                  iiextmetadatafilter='Artist|LicenseShortName|LicenseUrl|ImageDescription')
    if category:
        params.update(generator='categorymembers', gcmtitle='Category:' + term, gcmtype='file', gcmlimit=30)
    else:
        params.update(generator='search', gsrnamespace=6, gsrsearch=term, gsrlimit=20)
    request = Request('https://commons.wikimedia.org/w/api.php?' + urlencode(params),
                      headers={'User-Agent': AGENT})
    with urlopen(request, timeout=30) as response:
        result = json.load(response)
    if 'error' in result:
        raise ValueError(result['error'].get('info', 'Commons search failed'))
    return result.get('query', {}).get('pages', {}).values()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--limit', type=int, default=50)
    parser.add_argument('--camp', help='Campground ID for a single live Commons search')
    options = parser.add_mutually_exclusive_group()
    options.add_argument('--category', help='Use a Commons category instead of a text search')
    options.add_argument('--term', help='Override search with a local name or landmark')
    args = parser.parse_args()
    features = json.loads((DATA / 'campgrounds.geojson').read_bytes())['features']
    camps = [dict(id=f['id'], **f['properties']) for f in features]
    credits = json.loads((ROOT / 'src/credits.json').read_bytes())
    if args.camp:
        camp = next((c for c in camps if c['id'] == args.camp), None)
        if not camp:
            parser.error('Unknown campground ID')
        term = args.category or args.term or query_for(camp)
        try:
            output = dict(campId=camp['id'], query=term, review=list(candidates(lookup(term, bool(args.category)), credits)))
        except (OSError, ValueError) as error:
            parser.error(f'Commons search unavailable ({error}). Retry later.')
    else:
        if args.term or args.category or args.limit < 1:
            parser.error('Use --term or --category with --camp, or supply a positive queue size')
        demand = json.loads((DATA / 'demand-stats.json').read_bytes())['series']
        output = list(queue(camps, demand, credits))[:args.limit]
    print(json.dumps(output, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
