import unittest

from scripts.photo_candidates import candidates, query_for, queue


def page(name, licence="CC BY 4.0"):
    return {"title": "File:" + name, "imageinfo": [{
        "descriptionurl": "https://commons.wikimedia.org/wiki/File:" + name,
        "width": 1200, "height": 900,
        "extmetadata": {
            "LicenseShortName": {"value": licence},
            "Artist": {"value": "<a>Park &amp; Forest</a>"},
            "ImageDescription": {"value": "<p>Tent on grass</p>"},
        },
    }]}


class PhotoCandidatesTest(unittest.TestCase):
    def test_queue_prioritises_demand_and_keeps_sites_with_only_nearby_photos(self):
        camps = [dict(id=i, demand_id=i, name='Teewah Beach camping area zone '+i, park='Cooloola')
                 for i in ['1', '2', '3']]
        stats = {'2': {'person_nights': 10}, '3': {'person_nights': 20}}
        rows = list(queue(camps, stats, {'a': {'campIds': ['3'], 'nearbyIds': ['2']}}))
        self.assertEqual([r['id'] for r in rows], ['2', '1'])
        self.assertIn('"Teewah Beach"', query_for(camps[1]))

    def test_review_excludes_unknown_licences_and_duplicate_images(self):
        pages = [page('Used_image.jpg'), page('One.jpg'), page('One.jpg'),
                 page('NC.jpg', 'CC BY-NC 4.0'), page('No.jpg', ''), {'title': 'Unavailable'}]
        item, = candidates(pages, {'a': {'title': 'Used image.jpg'}})
        self.assertEqual(item['artist'], 'Park & Forest')
        self.assertEqual(item['title'], 'One.jpg')
        self.assertEqual(item['description'], 'Tent on grass')
        self.assertNotIn('campIds', item)
