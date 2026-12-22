import {addDays, nights} from './planning.ts'
import type {Item} from './packing.ts'

export type Stop = {campId:string,start:string,end:string}
export type Leg = {campId:string,count:number}
export type Itinerary = {id:string,name:string,stops:Stop[],items:Item[],notes:string}
export const prefix='campscout:itinerary:v1:'

export function schedule(start:string,legs:Leg[]):Stop[] {
  const result:Stop[]=[]
  let arrival=start, total=0
  for(const {campId,count} of legs) {
    total+=count
    if(!/^\d+$/.test(campId)||!Number.isInteger(count)||count<1||total>366)return []
    const end=addDays(arrival,count)
    if(!end)return []
    result.push({campId,start:arrival,end})
    arrival=end
  }
  return result
}

// Preserve checkout when there is a spare night to allocate to the new stop.
export function appendStop(legs:Leg[],campId:string){
  let index=legs.length-1
  while(index>=0 && legs[index].count<=1)index--
  return [...legs.map((leg,i)=>i===index?{...leg,count:leg.count-1}:leg),{campId,count:1}]
}

function validItem(i:Item){
  return !!i && typeof i.id==='string' && typeof i.label==='string'
    && typeof i.group==='string' && typeof i.packed==='boolean'
}
export function decodeItinerary(raw:string|null):Itinerary|null {
  if(!raw)return null
  try{
    const v=JSON.parse(raw)
    if(!v||typeof v.id!=='string'||!/^[a-z0-9-]+$/.test(v.id)||typeof v.name!=='string'||!v.name.trim()
      ||typeof v.notes!=='string'||!Array.isArray(v.items)||!v.items.every(validItem)
      ||new Set(v.items.map((i:Item)=>i.id)).size!==v.items.length
      ||!Array.isArray(v.stops)||!v.stops.length||v.stops.length>366)return null
    let total=0
    for(const [i,s] of v.stops.entries()){
      const count=nights(s.start,s.end)
      if(!count || typeof s.campId!=='string'||!/^\d+$/.test(s.campId)
        ||typeof s.start!=='string'||typeof s.end!=='string'||(i&&s.start!==v.stops[i-1].end))return null
      total+=count
    }
    return total<=366?v:null
  }catch{return null}
}

export function getItineraries(storage:Storage){
  const records:Itinerary[]=[]
  for(let i=0;i<storage.length;i++){
    const key=storage.key(i)
    if(!key?.startsWith(prefix))continue
    const entry=decodeItinerary(storage.getItem(key))
    if(entry && key===prefix+entry.id)records.push(entry)
  }
  return records
}

export function orderTrips(trips:Itinerary[],now:string){
  const group=(t:Itinerary)=>t.stops.at(-1)!.end<=now?2:t.stops[0].start<=now?0:1
  return [...trips].sort((a,b)=>group(a)-group(b)||
    (group(a)===2?-1:1)*a.stops[0].start.localeCompare(b.stops[0].start)||a.name.localeCompare(b.name))
}
