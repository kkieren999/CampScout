import assert from 'node:assert/strict'
import test from 'node:test'
import {defaultTrip, parseTrip, readTrip, writeTrip} from '../src/trip.ts'

const now = '2026-12-23'
const weekend = {start:'2026-12-25',end:'2026-12-27',ids:[]}
const saved = {start:'2027-01-02',end:'2027-01-05',ids:['167787','158517']}

test('defaults to the next Friday through Sunday including an arrival today',()=>{
  assert.deepEqual(defaultTrip(now),weekend)
  assert.deepEqual(defaultTrip(weekend.start),weekend)
  assert.deepEqual(defaultTrip('2026-12-26'),{start:'2027-01-01',end:'2027-01-03',ids:[]})
})

test('planner links replace previous fields, keep filters and preserve comparison order',()=>{
  const params = new URLSearchParams('region=brisbane&camp=5&camp=6&start=old&end=old')
  writeTrip(params,saved)
  assert.deepEqual(params.getAll('camp'),saved.ids)
  assert.equal(params.get('region'),'brisbane')
  assert.deepEqual(parseTrip(params,weekend),saved)
  writeTrip(params,weekend)
  assert.equal(params.has('camp'),false)
  assert.deepEqual(parseTrip(params,saved),weekend)
  assert.deepEqual(parseTrip(new URLSearchParams('region=brisbane'),saved),saved)
})

test('share links and storage accept at most three distinct digit strings',()=>{
  const ids = ['10','abc','10','','12','-4','11','13']
  const clean = ['10','12','11']
  const params = new URLSearchParams(ids.map(id=>['camp',id]))
  assert.deepEqual(parseTrip(params,weekend),{...weekend,ids:clean})
  writeTrip(params,{...saved,ids})
  assert.deepEqual(params.getAll('camp'),clean)
  assert.deepEqual(readTrip(JSON.stringify({...saved,ids:[false,123,null,...ids]}),now).ids,clean)
})

test('invalid dates and stays exceeding 366 nights use fallback dates',()=>{
  for (const [start,end] of [
    ['2027-02-29','2027-03-03'],['2027-3-1','2027-03-03'],['2027-03-01','2027-03-01'],
    ['2027-04-01','2027-03-01'],['2028-01-01','2029-01-02'],['2027-04-01','']
  ]) {
    const params = new URLSearchParams({start,end,camp:'1'})
    assert.deepEqual(parseTrip(params,weekend),{...weekend,ids:['1']})
    assert.deepEqual(readTrip(JSON.stringify({start,end,ids:['1']}),now),{...weekend,ids:['1']})
  }
  const leapYear = {start:'2028-01-01',end:'2029-01-01',ids:['5']}
  const params = new URLSearchParams()
  writeTrip(params,leapYear)
  assert.deepEqual(parseTrip(params,weekend),leapYear)
})

test('stale local plans recover the weekend while preserving selected sites',()=>{
  const raw = JSON.stringify(saved)
  assert.deepEqual(readTrip(raw,now),saved)
  assert.deepEqual(readTrip(raw,saved.start),saved)
  assert.deepEqual(readTrip(raw,'2027-01-07'),{start:'2027-01-08',end:'2027-01-10',ids:saved.ids})
  for (const value of [null,'null','{','42','{"ids":"123"}']) {
    assert.deepEqual(readTrip(value,now),weekend)
  }
})
