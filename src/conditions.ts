import {addDays} from './planning.ts'
import {parseForecast, type Day} from './forecast.ts'

export const parksUrl='https://parks.qld.gov.au/park-alerts'
export const warningsUrl='https://www.bom.gov.au/weather-and-climate/warnings-and-alerts'
const feedUrl='https://raw.githubusercontent.com/kkieren999/CampScout/park-alerts/park-alerts.json'
const snapshotUrl='./conditions/park-alerts.json'

export type ParkAlert={
  id:string, title:string, kind:string, applies:string,
  start:string|null, end:string|null, parks:string[]
}
export type Bulletin={retrievedAt:string, alerts:ParkAlert[]}
export type AlertResult={bulletin:Bulletin, backup:boolean}
export type WeatherResult={days:Day[], checked:number}

function record(v:unknown):v is Record<string,unknown>{
  return typeof v==='object'&&v!==null&&!Array.isArray(v)
}
function label(v:unknown):v is string{return typeof v==='string'&&!!v.trim()}
function validDate(v:unknown){return v===null||label(v)&&!!addDays(v,0)}
function isNotice(v:unknown):v is ParkAlert{
  return record(v)&&label(v.id)&&/^\d+$/.test(v.id)&&label(v.title)&&label(v.kind)&&label(v.applies)
    &&validDate(v.start)&&validDate(v.end)&&!(v.start&&v.end&&v.start>v.end)
    &&Array.isArray(v.parks)&&v.parks.length>0&&v.parks.every(label)
}

export function parseBulletin(raw:unknown,now=Date.now()):Bulletin{
  if(!record(raw)||raw.source!==parksUrl||!label(raw.retrievedAt)
    ||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(raw.retrievedAt)
    ||!Number.isFinite(Date.parse(raw.retrievedAt))||Date.parse(raw.retrievedAt)>now+300000
    ||new Date(raw.retrievedAt).toISOString().replace('.000Z','Z')!==raw.retrievedAt
    ||!Array.isArray(raw.alerts)||!raw.alerts.length||!raw.alerts.every(isNotice)
    ||new Set(raw.alerts.map(a=>a.id)).size!==raw.alerts.length){
    throw new Error('Invalid park alerts')
  }
  return {retrievedAt:raw.retrievedAt,alerts:raw.alerts}
}

export function freshness(b:Bulletin,now=Date.now()){
  const hours=(now-Date.parse(b.retrievedAt))/3600000
  return hours>=24?'expired':hours>=3?'stale':'recent'
}

const normalise=(s:string)=>s.normalize('NFC').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim()
export const restriction=(a:ParkAlert)=>/closure|restriction/i.test(a.kind)

export function matchingAlerts(b:Bulletin,park:string,start:string,end:string):ParkAlert[]{
  const section=normalise(park)
  // A park-wide notice also applies to a named section such as
  // "Tully section, Tully Gorge National Park". Never infer a sibling match.
  return b.alerts.filter(a=>(!a.start||a.start<=end)&&(!a.end||a.end>=start)&&a.parks.some(name=>{
    const target=normalise(name)
    return section===target||section.endsWith(', '+target)
  })).sort((a,b)=>Number(restriction(b))-Number(restriction(a)))
}

async function json(url:string){
  const controller=new AbortController()
  const timeout=setTimeout(()=>controller.abort(),10000)
  try{
    const res=await fetch(url,{signal:controller.signal,referrerPolicy:'no-referrer',cache:'no-store'})
    if(!res.ok)throw new Error('Request failed')
    return await res.json()
  }finally{clearTimeout(timeout)}
}

// Share in-flight requests between comparison cards and profiles. A failed
// request must be retryable and must never turn into an empty set of alerts.
function cached<T>(load:(key:string)=>Promise<T>){
  const cache=new Map<string,{at:number,pending:Promise<T>}>()
  return (key:string,refresh=false)=>{
    const previous=cache.get(key)
    const now=Date.now()
    if(previous&&(!refresh&&now-previous.at<900000||now-previous.at<1000))return previous.pending
    const pending=load(key).catch(error=>{
      if(cache.get(key)?.pending===pending)cache.delete(key)
      throw error
    })
    cache.set(key,{at:now,pending})
    return pending
  }
}

let latest:Bulletin|undefined
export const loadAlerts=cached<AlertResult>(async()=>{
  try{
    const bulletin=parseBulletin(await json(feedUrl))
    if(!latest||latest.retrievedAt<=bulletin.retrievedAt)latest=bulletin
    if(freshness(latest)==='recent')return {bulletin:latest,backup:latest!==bulletin}
  }catch{/* If the public feed is offline, try the last verified copy. */}
  if(!latest||freshness(latest)!=='recent'){
    try{
      const local=parseBulletin(await json(snapshotUrl))
      if(!latest||local.retrievedAt>latest.retrievedAt)latest=local
    }catch{/* A previously verified update may still be available in memory. */}
  }
  if(!latest)throw new Error('Park alerts unavailable')
  return {bulletin:latest,backup:true}
})
export const loadWeather=cached<WeatherResult>(async url=>({
  days:parseForecast(await json(url)),checked:Date.now()
}))
