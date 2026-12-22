import assert from 'node:assert/strict'
import test from 'node:test'
import {calendarFilename,makeCalendar} from '../src/calendar.ts'

const camps = [
  {id:'1',name:'Baŋgurru',park:'Wallaman Falls, Girringun National Park',url:'https://parks.qld.gov.au/parks/wallaman-falls'},
  {id:'2',name:'Whitehaven Beach',park:'Whitsunday Islands',url:'https://parks.qld.gov.au/parks/whitsunday-islands'}
]
const trip = {
  id:'abc-123',name:'Summer holiday',notes:'Private trip notes',packing:['Spare shoes'],
  stops:[
    {campId:'2',start:'2028-01-01',end:'2028-01-03'},
    {campId:'1',start:'2027-12-31',end:'2028-01-01'}
  ]
}
const now = new Date('2027-12-24T08:30:10+10:00')
const unfold = data=>data.replaceAll('\r\n ','')
const uids = data=>unfold(data).match(/^UID:.*$/gm)

test('one chronological all-day event per stop uses exclusive checkout dates',()=>{
  const data = unfold(makeCalendar(trip,camps,now))
  assert.ok(data.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'))
  assert.ok(data.endsWith('END:VEVENT\r\nEND:VCALENDAR\r\n'))
  assert.equal(data.split('BEGIN:VEVENT').length-1,2)
  assert.ok(data.includes('DTSTAMP:20271223T223010Z'))
  assert.ok(data.includes('DTSTART;VALUE=DATE:20271231\r\nDTEND;VALUE=DATE:20280101'))
  assert.ok(data.includes('DTSTART;VALUE=DATE:20280101\r\nDTEND;VALUE=DATE:20280103'))
  assert.ok(data.indexOf('Baŋgurru')<data.indexOf('Whitehaven Beach'))
  assert.equal(trip.stops[0].campId,'2')
  assert.ok(data.includes('Check out on Sat\\, 1 Jan 2028.'))
  assert.ok(data.includes('Planning only. Confirm your reservation with the park.'))
  assert.ok(data.includes('URL:'+camps[0].url))
  assert.ok(data.includes('Wallaman Falls\\, Girringun National Park'))
  assert.doesNotMatch(data,/Private trip notes|Spare shoes/)
})

test('event identifiers survive trip edits, repeat visits and export on a different day',()=>{
  const data = makeCalendar(trip,camps,now)
  const edited = {...trip,name:'Another name',stops:trip.stops.map(s=>({...s,campId:'1'}))}
  const ids = uids(data)
  assert.equal(new Set(ids).size,2)
  assert.deepEqual(ids,uids(makeCalendar(edited,camps,new Date('2027-12-28'))))
  assert.notDeepEqual(ids,uids(makeCalendar({...trip,id:'def'},camps,now)))
})

test('folding preserves Unicode and untrusted names cannot insert calendar fields',()=>{
  const title = '⛺️🌴春'.repeat(35)+' ;,\\\r\nBEGIN:VALARM\rTRIGGER:-PT1H'
  const data = makeCalendar({...trip,name:title,id:'a\nB:1'},camps,now)
  assert.doesNotMatch(data.replaceAll('\r\n',''),/[\r\n]/)
  for (const line of data.split('\r\n')) assert.ok(Buffer.byteLength(line)<=75)
  const decoded = unfold(new TextDecoder('utf-8',{fatal:true}).decode(new TextEncoder().encode(data)))
  assert.ok(decoded.includes('⛺️🌴春'.repeat(35)))
  assert.ok(decoded.includes('\\;\\,\\\\\\nBEGIN:VALARM\\nTRIGGER:-PT1H'))
  assert.doesNotMatch(decoded,/^(BEGIN:VALARM|TRIGGER:|B:1)/m)
})

test('missing listings still export, invalid dates and empty itineraries fail before download',()=>{
  const data=unfold(makeCalendar(trip,[],now))
  assert.ok(data.includes('Campground 1'))
  assert.ok(data.includes('URL:https://parks.qld.gov.au/camping'))
  assert.throws(()=>makeCalendar({...trip,stops:[]},camps))
  assert.throws(()=>makeCalendar({...trip,stops:[{campId:'1',start:'2027-02-29',end:'2027-03-04'}]},camps))
})

test('filenames have a safe basename and a single calendar extension',()=>{
  assert.equal(calendarFilename('..///'),'campscout-trip.ics')
  assert.equal(calendarFilename('K’gari — Baŋgurru'),'campscout-k-gari-baŋgurru.ics')
  assert.match(calendarFilename('.....\0/\\?改'.repeat(300)),/^campscout-[改-]{1,48}\.ics$/)
})
