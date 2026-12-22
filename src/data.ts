import {matchesPhotos, type PhotoFilter} from './photos.ts'
export const months = ['January','February','March','April','May','June','July','August','September','October','November','December']
export const regions: Record<string,string> = {
  brisbane:'Brisbane', bundaberg:'Bundaberg', capricorn:'Capricorn', 'fraser-coast':'Fraser Coast',
  gladstone:'Gladstone', 'gold-coast':'Gold Coast', mackay:'Mackay', outback:'Outback',
  'southern-qld-country':'Southern Queensland Country', 'sunshine-coast':'Sunshine Coast',
  townsville:'Townsville', 'tropical-north-qld':'Tropical North Queensland', whitsundays:'Whitsundays'
}
export type HistoryStats = {
  name: string
  campground_ids: string[]
  month_mean: number[]
  weekday_mean: number[]
  seasonal_index: number[] | null
  median_stay_nights: number | null
  median_lead_days: number | null
  person_nights: number
  first_month: string
  last_month: string
  active_months: number
}
type Properties = {
  name:string
  park:string
  park_id:string
  regions:string[]
  access:string[]
  facilities:string[]
  demand_id:string|null
  coordinate_check:string
  url:string
}
type Feature = {id:string, properties:Properties, geometry:{coordinates:[number,number]}}
type Stats = {months:string[], series:Record<string,HistoryStats>}
type Details = Record<string,{description:string,booking:string|null}>
export type Camp = Properties & {
  id:string
  coords:[number,number]
  stats:HistoryStats|null
  description:string
  booking:string|null
  text:string
}
export type Sort = 'Featured' | 'Name A–Z' | 'Most booked' | 'Lowest average'
export type Criteria = {q:string,region:string,month:number,tags:string[],sort:Sort,photos?:PhotoFilter}
export const initial:Criteria = {q:'',region:'',month:-1,tags:[],sort:'Featured',photos:''}
export const groups:Record<string,string[]> = {
  '2WD access':['access-2wd'], '4WD access':['access-4wd','access-4wd-high-clearance'],
  'Walk-in':['access-walk-in'], Boat:['access-boat'], 'Wheelchair access':['wheelchair-access'],
  'Tents':['camping-tent','tent-beside-car','tent-walk-short','tent-walk-long'],
  'Caravans':['camping-caravan'], Campervans:['camping-campervan'], 'Camper trailers':['camping-camper-trailer'],
  Toilets:['toilets-flush','toilets-non-flush'], Showers:['showers-cold','showers-hot-paid','showers-hot-free'],
  'Tap water':['tap-water'], 'Picnic tables':['picnic-tables','picnic-tables-sheltered'],
  Campfires:['campfires-permitted'], 'Dog friendly':['dogs'], Swimming:['swimming'],
  Fishing:['fishing'], Hiking:['walking'], 'Mountain biking':['mountain-biking'],
}
const tagNames:Record<string,string> = {
  '2wd':'2WD', '4wd':'4WD', '4wd-high-clearance':'High-clearance 4WD',
  'toilets-non-flush':'Non-flush toilets', 'toilets-flush':'Flush toilets',
  'showers-cold':'Cold showers', 'showers-cubicle':'Shower cubicle',
  'showers-hot-paid':'Paid hot showers', 'showers-hot-free':'Free hot showers',
  'barbecue-fuel-free':'Free fuel barbecue', 'barbecue-wood-byo':'Barbecue (bring wood)',
  'canoe-kayak':'Canoe or kayak', 'canoeing-kayaking':'Canoeing and kayaking',
  'picnic-tables-sheltered':'Sheltered picnic tables','tent-walk-short':'Short walk to tent sites',
  'tent-walk-long':'Long walk to tent sites', 'dogs':'Dogs allowed', 'wifi':'Wi-Fi',
}
export function tagLabel(tag:string) {
  const key = tag.replace(/^(access|camping)-/,'')
  return tagNames[key] ?? key[0].toUpperCase()+key.slice(1).replaceAll('-',' ')
}
export function normalise(value:string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('ŋ','ng')
    .replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim()
    .replace(/\bfraser island\b/g,'kgari').replace(/\bqld\b/g,'queensland')
}
export function join(features:Feature[], stats:Stats, details:Details):Camp[] {
  return features.map(({id,geometry,properties:p})=>({
    id,...p, coords:geometry.coordinates,
    description:details[id]?.description ?? '',booking:details[id]?.booking ?? null,
    stats:p.demand_id ? stats.series[p.demand_id] ?? null : null,
    text:normalise([p.name,p.park,...p.regions.map(r=>regions[r] ?? r),'Queensland'].join(' ')),
  }))
}
export async function loadData() {
  async function get(file:string) {
    const r = await fetch('./data/'+file)
    if (!r.ok) throw new Error(file)
    return r.json()
  }
  const [directory, stats, details] = await Promise.all([get('campgrounds.geojson'),get('demand-stats.json'),get('park-details.json').catch(()=>({}))])
  const dates = stats.months as string[]
  return {camps:join(directory.features,stats,details),span:formatMonth(dates[0])+' – '+formatMonth(dates.at(-1)!)}
}
export function formatMonth(ym:string) {
  return months[Number(ym.slice(5))-1].slice(0,3)+' '+ym.slice(0,4)
}
export function matches(camp:Camp, criteria:Criteria) {
  const {q,region,tags}=criteria
  return matchesPhotos(camp,criteria.photos) && (!region || camp.regions.includes(region)) && normalise(q).split(' ').every(t=>camp.text.includes(t))
    && tags.every(t=>groups[t].some(k=>camp.access.includes(k)||camp.facilities.includes(k)))
}
// Keep null and zero-coverage months out of low-demand rankings.
export function average(camp:Camp,month:number) {
  const stats=camp.stats
  if (!stats?.seasonal_index) return null
  const values=stats.month_mean
  if (month>=0) return values[month] || null
  return values.every(n=>n>0) ? values.reduce((a,b)=>a+b,0)/12 : null
}
const featured = ['160566','167787','162756','161937','154407','158517','155726','157549','158060','159020','159854','159719']
export function select(camps:Camp[], criteria:Criteria) {
  const rank = (c:Camp) => {
    if(criteria.sort==='Lowest average') return average(c,criteria.month) ?? Infinity
    if(criteria.sort==='Most booked') return -(c.stats?.person_nights ?? -1)
    if(criteria.sort==='Featured') {
      const i = featured.indexOf(c.id)
      if(i>=0) return i-100
      // Interleave parks for variety before showing more areas in the same park.
      return 0
    }
    return 0
  }
  const result = camps.filter(c=>matches(c,criteria))
  result.sort((a,b)=> rank(a)-rank(b) || a.name.localeCompare(b.name,'en-AU'))
  if(criteria.sort!=='Featured') return result
  const counts=new Map<string,number>()
  return result.map(c=>{
    const n=counts.get(c.park_id) ?? 0
    counts.set(c.park_id,n+1)
    return {c,n}
  }).sort((a,b)=>a.n-b.n).map(row=>row.c)
}
