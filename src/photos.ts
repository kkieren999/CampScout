import library from './credits.json' with {type:'json'}
import type {Camp} from './data.ts'

type Location=Pick<Camp,'id'|'park_id'|'regions'>
type Credit={
  title:string,artist:string,source:string,license:string,licenseUrl:string,caption:string,
  dateLabel?:string,campIds?:string[],nearbyIds?:string[],parkIds?:string[]
}
export const credits:Record<string,Credit>=library
export type Photo={key:string,scope:string,caption:string}
export type PhotoFilter='gallery'|'campground'|''
export const photoFilters={gallery:'Photo galleries',campground:'Campground photos'}

// Index only reviewed matches. Never present a photograph of one camping
// area as a neighbouring site, even if both have the same park ID.
const camps=new Map<string,Photo[]>()
const nearby=new Map<string,Photo[]>()
const parks=new Map<string,Photo[]>()
function index(map:Map<string,Photo[]>,ids:string[]=[],photo:Photo){
  for(const id of ids)map.set(id,[...map.get(id)??[],photo])
}
for(const [key,{caption,campIds,nearbyIds,parkIds}] of Object.entries(credits)){
  index(camps,campIds,{key,caption,scope:'Campground'})
  index(nearby,nearbyIds,{key,caption,scope:'Nearby'})
  index(parks,parkIds,{key,caption,scope:'Park view'})
}

// A single, explicitly labelled regional image can illustrate an area where
// local photography is missing. It never counts towards a gallery.
const regional:Record<string,string[]> = {
  brisbane:['MBNP4','QBI5','MRNP20'], 'sunshine-coast':['CNP2','CNP3','QGHMNP14','CNP4'],
  capricorn:['CaNP21','CNP12'],'gold-coast':['LNP14','LNP39','LNP7','SNP36'],townsville:['HI31','WF3','HI41'],
  mackay:['CHNP11','CHNP39','ENP7','CHNP36'], 'tropical-north-qld':['QDT16','QRLNP3'],
  'southern-qld-country':['GNP5','BMNP3','BMNP6'],'fraser-coast':['QK6','LM1','LM49'],
  whitsundays:['WB26','WB33'],
}

// Lead with an identifiable vista when the site shot is archival or a
// close-up of wildlife. Keep the campsite shot next, with its own label.
const cover:Record<string,string>={
  '160566':'CNP12','167787':'WB26','157549':'se08','161937':'CHNP39',
  '165107':'no04','154407':'se18','159854':'se14','159719':'HI45',
  '155726':'LM49','159020':'se17','158906':'co06',
}
export function photos(c:Location,campgroundFirst=false):Photo[]{
  const local=[...camps.get(c.id)??[],...nearby.get(c.id)??[],...parks.get(c.park_id)??[]]
  if(local.length){
    const unique=local.filter((item,i)=>local.findIndex(p=>p.key===item.key)===i)
    if(campgroundFirst&&unique[0].scope==='Campground')return unique
    const first=cover[c.id]??(c.park_id==='149409'?'QIQ1':undefined)
    const leader=first?unique.findIndex(p=>p.key===first):
      unique[0].scope==='Park view'?Number(c.id)%unique.length:0
    if(leader>0)unique.unshift(...unique.splice(leader,1))
    return unique
  }
  const region=c.regions.find(r=>regional[r])
  if(!region)return []
  const options=regional[region]
  const key=options[Number(c.id)%options.length]
  return [{key,caption:credits[key].caption,scope:'Region view'}]
}
export function matchesPhotos(c:Location,filter?:PhotoFilter){
  if(!filter)return true
  return filter==='campground'?camps.has(c.id):photos(c).length>1
}
export function shiftPhoto(index:number,direction:number,count:number){
  return count?(index+direction+count)%count:0
}
