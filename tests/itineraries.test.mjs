import {test} from 'node:test'
import assert from 'node:assert/strict'
import {schedule,appendStop,orderTrips,getItineraries,decodeItinerary,prefix} from '../src/itineraries.ts'

const campId='158517'
const draft=[{campId,count:2}]
const trip={id:'trip-1',name:'Creek weekend',notes:'Bring books',stops:schedule('2027-12-31',draft),items:[{id:'chair',label:'Camp chair',packed:true,group:'Comfort'}]}

test('a new stop splits a spare night across New Year without changing the source',()=>{
  const stops=schedule('2027-12-31',appendStop(draft,'168020'))
  assert.deepEqual(stops,[{campId,start:'2027-12-31',end:'2028-01-01'},{campId:'168020',start:'2028-01-01',end:'2028-01-02'}])
  assert.equal(draft[0].count,2)
  assert.equal(schedule('2028-02-28',appendStop([{campId,count:1}],'168020'))[1].end,'2028-03-01')
})
test('the itinerary cannot contain invalid dates, fractional nights or over 366 nights',()=>{
  for(const count of [0,-1,1.2,NaN,367])assert.deepEqual(schedule('2027-04-20',[{campId,count}]),[])
  assert.deepEqual(schedule('2027-02-29',draft),[])
  assert.equal(schedule('2028-01-01',[{campId,count:366}])[0].end,'2029-01-01')
})
test('recover named trips including past dates and ignore corrupt or unrelated browser storage',()=>{
  const storage=new Map([['campscout:trip:v1','bad'],[prefix+'bad','{}'],[prefix+trip.id,JSON.stringify(trip)]])
  const read=getItineraries({length:storage.size,key:i=>[...storage.keys()][i],getItem:k=>storage.get(k)})
  assert.deepEqual(read,[trip])
  for(const patch of [{stops:[]},{stops:[...trip.stops,...trip.stops]},{items:[...trip.items,...trip.items]},{notes:null}]){
    assert.equal(decodeItinerary(JSON.stringify({...trip,...patch})),null)
  }
})
test('current trips lead, upcoming trips are chronological, past trips are most recent first',()=>{
  const make=start=>({...trip,stops:schedule(start,draft)})
  const list=['2026-08-01','2028-08-01','2028-01-27','2027-03-01','2027-02-03'].map(make)
  assert.deepEqual(orderTrips(list,'2027-03-02').map(t=>t.stops[0].start),['2027-03-01','2028-01-27','2028-08-01','2027-02-03','2026-08-01'])
})
