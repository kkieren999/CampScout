import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { average, initial, join, matches, normalise, select } from '../src/data.ts'

function snapshot(file) {
  return JSON.parse(readFileSync(new URL('../public/data/' + file, import.meta.url), 'utf8'))
}

const { features } = snapshot('campgrounds.geojson')
const history = snapshot('demand-stats.json')
const camps = join(features, history, {})
const byId = new Map(camps.map(camp => [camp.id, camp]))

test('join preserves every site and links shared history by demand ID without park details', () => {
  assert.equal(byId.size, features.length)
  for (const { id, properties, geometry } of features) {
    const camp = byId.get(id)
    assert.deepEqual(camp.coords, geometry.coordinates)
    assert.equal(camp.description, '')
    assert.equal(camp.booking, null)
    assert.equal(camp.stats, properties.demand_id ? history.series[properties.demand_id] : null)
  }
  const shared = camps.find(c => c.stats?.campground_ids.length > 1)
  assert.ok(shared)
  for (const id of shared.stats.campground_ids) assert.equal(byId.get(id).stats, shared.stats)
})

test('normalise handles local spelling, accents, apostrophes and older place names', () => {
  assert.equal(normalise(' Fraser Island, QLD '), normalise('K’gari Queensland'))
  assert.equal(normalise("K'gari"), 'kgari')
  assert.equal(normalise('Baŋgurru – CAFÉ'), 'banggurru cafe')
})

test('matches combines all search words, region and every selected facility or access group', () => {
  const creek = byId.get('158517')
  const filters = {
    ...initial, q: 'Conondale Booloumba', region: 'sunshine-coast',
    tags: ['4WD access', 'Toilets', 'Tents'],
  }
  assert.ok(matches(creek, filters))
  assert.ok(!matches(creek, { ...filters, region: 'outback' }))
  assert.ok(!matches(creek, { ...filters, q: 'Booloumba Whitehaven' }))
  assert.ok(!matches(creek, { ...filters, tags: [...filters.tags, 'Boat'] }))
  assert.ok(matches(byId.get('155726'), { ...initial, q: 'Fraser Island McKenzie', tags: ['Walk-in', 'Toilets'] }))
})

test('average requires usable history and treats unobserved months as unknown', () => {
  const complete = camps.find(c => c.stats?.seasonal_index && c.stats.month_mean.every(n => n > 0))
  const means = complete.stats.month_mean
  assert.equal(average(complete, 0), means[0])
  assert.equal(average(complete, 11), means[11])
  assert.equal(average(complete, -1), means.reduce((a, b) => a + b, 0) / 12)
  const partial = { ...complete, stats: { ...complete.stats, month_mean: [0, ...means.slice(1)] } }
  assert.equal(average(partial, 0), null)
  assert.equal(average(partial, -1), null)
  assert.equal(average(partial, 1), means[1])
  assert.equal(average({ ...complete, stats: null }, 0), null)
  assert.equal(average({ ...complete, stats: { ...complete.stats, seasonal_index: null } }, 0), null)
})

test('featured ordering shows each matching park before a second site in any park', () => {
  const result = select(camps, initial)
  assert.equal(result.length, camps.length)
  const parkCount = new Set(camps.map(c => c.park_id)).size
  assert.equal(new Set(result.slice(0, parkCount).map(c => c.park_id)).size, parkCount)
})

test('selection filters first and sorts by name without changing the source order', () => {
  const original = [...camps]
  const result = select(camps, { ...initial, region: 'brisbane', sort: 'Name A–Z' })
  const expected = camps.filter(c => c.regions.includes('brisbane'))
  expected.sort((a, b) => a.name.localeCompare(b.name, 'en-AU'))
  assert.deepEqual(result, expected)
  assert.deepEqual(camps, original)
})

test('demand rankings leave unknowns last and use the selected month for lowest average', () => {
  const booked = select(camps, { ...initial, sort: 'Most booked' }).map(c => c.stats?.person_nights ?? -1)
  assert.deepEqual(booked, [...booked].sort((a, b) => b - a))
  for (const month of [-1, 0, 6]) {
    const results = select(camps, { ...initial, month, sort: 'Lowest average' })
    const scores = results.map(c => average(c, month) ?? Infinity)
    assert.deepEqual(scores, [...scores].sort((a, b) => a - b))
  }
})

test('official summaries are current and only Queensland Parks booking URLs are used', () => {
  const details = snapshot('park-details.json')
  assert.deepEqual(Object.keys(details).sort(), camps.map(c => c.id).sort())
  for (const c of join(features, history, details)) {
    assert.ok(c.description.trim())
    assert.equal(new URL(c.url).origin, 'https://parks.qld.gov.au')
    if (c.booking) assert.equal(new URL(c.booking).origin, 'https://book.parks.qld.gov.au')
  }
})
