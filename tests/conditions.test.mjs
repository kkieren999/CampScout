import assert from 'node:assert/strict'
import test from 'node:test'
import {
  freshness, loadAlerts, loadWeather, matchingAlerts, parksUrl, parseBulletin, restriction,
} from '../src/conditions.ts'

const park = 'Tully Gorge National Park'
const section = 'Tully section, '+park
const notice = {
  id:'17',title:'Access road works',kind:'Announcement',parks:[park],
  applies:'10–12 Jan 2027',start:'2027-01-10',end:'2027-01-12',
}
const bulletin = {source:parksUrl,retrievedAt:'2027-01-10T00:00:00Z',alerts:[notice]}
const now = Date.parse(bulletin.retrievedAt)
const hour = 3600000

test('bulletins require a valid source, retrieval time and unique, complete alerts', () => {
  assert.deepEqual(parseBulletin(bulletin,now),{retrievedAt:bulletin.retrievedAt,alerts:[notice]})
  for (const invalid of [
    {source:'https://example.org'}, {retrievedAt:'2027-01-10'},
    {retrievedAt:'2026-02-30T00:00:00Z'}, {retrievedAt:'2027-01-10T00:05:01Z'},
    {alerts:[]}, {alerts:[notice,notice]}, {alerts:[notice,null]}, {alerts:{}},
  ]) assert.throws(() => parseBulletin({...bulletin,...invalid},now))
  for (const invalid of [
    {id:'17/18'}, {title:' '}, {kind:null}, {applies:undefined}, {parks:[]}, {parks:[park,'']},
    {start:'2027-01-13'}, {start:'2026-02-29'}, {end:'12 Jan 2027'},
  ]) assert.throws(() => parseBulletin({...bulletin,alerts:[{...notice,...invalid}]},now))
})

test('the park and its named section match, without matching siblings or similar names', () => {
  const alerts = [
    notice,
    {...notice,id:'18',parks:['Other park','  TULLY section,   Tully Gorge national park ']},
    {...notice,id:'19',parks:['Cochable Creek section, '+park]},
    {...notice,id:'20',parks:['Upper '+park]},
    {...notice,id:'21',parks:['D’Aguilar National Park']},
  ]
  const matches = name => matchingAlerts({alerts},name,notice.start,notice.end).map(a=>a.id)
  assert.deepEqual(matches(section),['17','18'])
  assert.deepEqual(matches(park),['17'])
  assert.deepEqual(matches('Tully Gorge'),[])
  assert.deepEqual(matches("D'Aguilar National Park"),['21'])
})

test('include arrival and checkout, preserve unknown periods and prioritise restrictions', () => {
  const alerts = [
    notice,
    {...notice,id:'18',start:null,end:null,applies:'Until further notice'},
    {...notice,id:'19',kind:'Park or facility closure',start:'2027-01-12'},
    {...notice,id:'20',kind:'Fire closure or access restriction',end:'2027-01-10'},
    {...notice,id:'21',start:null,end:'2027-01-09'},
    {...notice,id:'22',start:'2027-01-13',end:null},
  ]
  const b = parseBulletin({...bulletin,alerts},now)
  const original = [...b.alerts]
  const matches = matchingAlerts(b,park,'2027-01-10','2027-01-12')
  assert.deepEqual(matches.map(a=>a.id),['19','20','17','18'])
  assert.deepEqual(matches.map(restriction),[true,true,false,false])
  assert.equal(matches.at(-1).applies,'Until further notice')
  assert.deepEqual(b.alerts,original)
})

test('alert age is based on retrieval time, including the exact stale and expiry thresholds', () => {
  assert.equal(freshness(bulletin,now+3*hour-1),'recent')
  assert.equal(freshness(bulletin,now+3*hour),'stale')
  assert.equal(freshness(bulletin,now+24*hour-1),'stale')
  assert.equal(freshness(bulletin,now+24*hour),'expired')
})

const forecast = {daily:{
  time:['2027-01-10'],weather_code:[3],temperature_2m_max:[21],temperature_2m_min:[12],
  precipitation_probability_max:[40],precipitation_sum:[1.8],wind_speed_10m_max:[12],
}}

test('weather requests share work per location until refresh or expiry and allow failed requests to retry', async t => {
  t.mock.timers.enable({apis:['Date'],now})
  const fetch = t.mock.method(globalThis,'fetch',async () => Response.json(forecast))
  const first = loadWeather('site-a')
  assert.equal(loadWeather('site-a'),first)
  assert.equal(loadWeather('site-a',true),first)
  assert.equal((await first).checked,now)
  assert.equal((await first).days[0].high,21)
  await loadWeather('site-b')
  assert.equal(fetch.mock.callCount(),2)
  t.mock.timers.tick(1000)
  assert.equal(loadWeather('site-a'),first)
  const refreshed = await loadWeather('site-a',true)
  assert.equal(refreshed.checked,now+1000)
  t.mock.timers.tick(15*60000)
  await loadWeather('site-a')
  assert.equal(fetch.mock.callCount(),4)

  fetch.mock.mockImplementationOnce(async () => new Response(null,{status:503}))
  await assert.rejects(loadWeather('site-c'))
  assert.equal((await loadWeather('site-c')).days[0].high,21)
  assert.equal(fetch.mock.callCount(),6)
})

test('alerts share requests, retry failures and keep the newest verified copy through outages', async t => {
  t.mock.timers.enable({apis:['Date'],now})
  const fetch = t.mock.method(globalThis,'fetch',async () => { throw new Error('Offline') })
  await assert.rejects(loadAlerts('parks'),/unavailable/i)
  assert.equal(fetch.mock.callCount(),2)

  const older = {...bulletin,retrievedAt:'2027-01-09T20:00:00Z'}
  fetch.mock.mockImplementation(async url =>
    Response.json(url==='./conditions/park-alerts.json' ? older : {alerts:[]}))
  const pending = loadAlerts('parks')
  assert.equal(loadAlerts('parks'),pending)
  const backup = await pending
  assert.equal(backup.backup,true)
  assert.equal(backup.bulletin.retrievedAt,older.retrievedAt)
  assert.match(fetch.mock.calls[2].arguments[0],/^https:/)
  assert.equal(fetch.mock.calls[3].arguments[0],'./conditions/park-alerts.json')

  t.mock.timers.tick(1000)
  fetch.mock.mockImplementation(async () => Response.json(bulletin))
  const online = await loadAlerts('parks',true)
  assert.equal(online.backup,false)
  assert.equal(online.bulletin.retrievedAt,bulletin.retrievedAt)
  assert.equal(fetch.mock.callCount(),5)

  t.mock.timers.tick(1000)
  fetch.mock.mockImplementation(async () => Response.json(older))
  const retained = await loadAlerts('parks',true)
  assert.equal(retained.backup,true)
  assert.deepEqual(retained.bulletin,online.bulletin)

  t.mock.timers.tick(3*hour)
  fetch.mock.mockImplementation(async url => {
    if (url==='./conditions/park-alerts.json') throw new Error('Offline')
    return Response.json(older)
  })
  const offline = await loadAlerts('parks')
  assert.equal(offline.backup,true)
  assert.deepEqual(offline.bulletin,online.bulletin)
  assert.equal(freshness(offline.bulletin),'stale')
  assert.equal(fetch.mock.callCount(),8)
})
