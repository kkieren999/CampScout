import {useState} from 'react'
import {CalendarDays, Check, ChevronDown, ChevronUp, Minus, Plus, Search, X} from 'lucide-react'
import {Dialog} from './common'
import {initial,select,type Camp} from './data'
import {appendStop,schedule,type Itinerary,type Leg} from './itineraries'
import {addDays,nights,today} from './planning'
import {starterItems} from './packing.ts'
import {defaultTrip,type Trip} from './trip'

export const dayText=(value:string)=>new Date(value+'T00:00:00Z').toLocaleDateString('en-AU',{
  day:'numeric',month:'short',year:'numeric',timeZone:'UTC'
})
export const stayText=(count:number)=>count+(count===1?' night':' nights')
export const campName=(c:Camp)=>c.name.replace(/ camping area$/i,'')

export type Draft={existing?:Itinerary,trip?:Trip}
type Props={draft:Draft,camps:Camp[],saved:string[],commit:(t:Itinerary)=>void,close:()=>void}
export function ItineraryEditor({draft,camps,saved,commit,close}:Props){
  const {existing}=draft
  const trip=draft.trip??defaultTrip(today())
  const previous=existing?.stops.map(s=>({campId:s.campId,count:nights(s.start,s.end)}))
  const ids=trip.ids.filter(id=>camps.some(c=>c.id===id))
  const [legs,setLegs]=useState<Leg[]>(previous??(ids.length?[{campId:ids[0],count:nights(trip.start,trip.end)}]:[]))
  const [start,setStart]=useState(existing?.stops[0].start??trip.start)
  const [name,setName]=useState(existing?.name??'')
  const [picker,setPicker]=useState<number|null>(legs.length?null:0)
  const [query,setQuery]=useState('')
  const [limit,setLimit]=useState(8)
  const options=select(camps,{...initial,q:query})
  function rank(id:string){
    const i=ids.indexOf(id)
    return i!==-1?i:saved.includes(id)?4:5
  }
  options.sort((a,b)=>rank(a.id)-rank(b.id))
  const stops=schedule(start,legs)
  const total=legs.reduce((sum,leg)=>sum+leg.count,0)
  const selected=legs.flatMap(l=>camps.filter(c=>c.id===l.campId))
  const title=existing?'Edit itinerary':'Save itinerary'
  const defaultName=selected.length?campName(selected[0])+' trip':'Camping trip'
  function choose(index:number|null) {
    setPicker(index)
    setLimit(8)
    setQuery('')
  }
  function pick(id:string){
    if(picker===null)return
    if(!legs.length)setLegs([{campId:id,count:nights(trip.start,trip.end)||1}])
    else if(picker===legs.length)setLegs(appendStop(legs,id))
    else setLegs(legs.map((l,i)=>i===picker?{...l,campId:id}:l))
    choose(null)
  }
  function move(i:number,j:number){
    const order=[...legs]
    order[i]=legs[j]
    order[j]=legs[i]
    setLegs(order)
  }
  function save(){
    if(!stops.length||picker!==null)return
    const previousCamps=existing?.stops.flatMap(s=>camps.filter(c=>c.id===s.campId))??[]
    const known=new Set([...starterItems(previousCamps),...existing?.items??[]].map(i=>i.id))
    const suggested=starterItems(selected)
    const items=existing?[...existing.items,...suggested.filter(i=>!known.has(i.id))]:suggested
    commit({id:existing?.id??crypto.randomUUID(),name:name.trim()||defaultName.slice(0,80),
      stops,items,notes:existing?.notes??''})
  }

  return <Dialog title={title} close={close}>
    <div className="inset itinerary-editor">
      <h2>{title}</h2>
      <label className="editor-label">Trip name
        <input value={name} onChange={e=>setName(e.target.value)} maxLength={80} placeholder={defaultName}/>
      </label>
      <div className="itinerary-dates">
        <label className="editor-label">Check-in
          <input type="date" value={start} onChange={e=>setStart(e.target.value)}/>
        </label>
        <div className="editor-label">Check-out
          <strong>{stops.length?dayText(stops.at(-1)!.end):'Choose a stay'}</strong>
        </div>
      </div>
      <h3>Overnight stops</h3>
      <p className="muted">Set the nights at each stop to adjust checkout. The first campground is selected from your shortlist when available.</p>
      {picker===null?<>
        {legs.map((l,i)=>{
          const stop=stops[i]
          const c=camps.find(c=>c.id===l.campId)
          function countBy(delta:number){
            setLegs(legs.map((v,j)=>j===i?{...v,count:v.count+delta}:v))
          }
          return <div className="edit-leg" key={i}>
            <div className="leg-upper">
              <span className="step-number">{i+1}</span>
              <div><strong>{c?campName(c):'Unavailable campground'}</strong>
                {stop&&<small>{dayText(stop.start)} – {dayText(stop.end)}</small>}
              </div>
              {legs.length>1&&<button aria-label={'Remove stop '+(i+1)} onClick={()=>setLegs(legs.filter((_,j)=>i!==j))}><X size={18}/></button>}
            </div>
            <div className="leg-controls">
              <button className="under" aria-label={'Change stop '+(i+1)} onClick={()=>choose(i)}>Change</button>
              {i>0&&<button aria-label={'Move stop '+(i+1)+' earlier'} onClick={()=>move(i,i-1)}><ChevronUp size={20}/></button>}
              {i<legs.length-1&&<button aria-label={'Move stop '+(i+1)+' later'} onClick={()=>move(i,i+1)}><ChevronDown size={20}/></button>}
              <div className="night-count">
                <button disabled={l.count===1} aria-label={'One less night at stop '+(i+1)} onClick={()=>countBy(-1)}><Minus size={16}/></button>
                {stayText(l.count)}
                <button disabled={total>=366||!addDays(start,total+1)} aria-label={'One more night at stop '+(i+1)} onClick={()=>countBy(1)}><Plus size={16}/></button>
              </div>
            </div>
          </div>
        })}
        <button className="outline" disabled={legs.length>=366} onClick={()=>choose(legs.length)}><Plus size={17}/>Add stop</button>
        {!!legs.length&&!stops.length&&<p className="notice" role="alert">Choose a valid start date for up to 366 nights.</p>}
      </>:<div className="stop-picker">
        {legs.length>0&&<div className="picker-title"><strong>{picker===legs.length?'Add a stop':'Choose a replacement'}</strong>
          <button className="under" onClick={()=>choose(null)}>Cancel</button></div>}
        {picker===legs.length&&!!legs.length&&<p className="muted">{legs.some(l=>l.count>1)?'This will move one night from the last multi-night stop.':'This will extend your trip by one night.'}</p>}
        <label className="plan-search"><Search size={17}/><input autoFocus type="search" placeholder="Find a campground or park" aria-label="Find a stop" value={query} onChange={e=>{setQuery(e.target.value);setLimit(8)}}/></label>
        {!options.length&&<p>No matching places. Try a different name.</p>}
        {options.slice(0,limit).map(c=><button className="picker-row" key={c.id} onClick={()=>pick(c.id)}>
          <span>{campName(c)}<small>{c.park}</small></span>
          {ids.includes(c.id)?<small>Shortlist</small>:saved.includes(c.id)?<small>Saved</small>:<Plus size={16}/>}
        </button>)}
        {options.length>limit&&<button className="under" onClick={()=>setLimit(limit+12)}>Show more</button>}
      </div>}
      <p className="muted">Stored in this browser. Confirm reservations separately with the park.</p>
    </div>
    {picker===null&&<div className="panel-foot">
      <span><CalendarDays size={17}/> {stayText(total)}</span>
      <button className="primary" disabled={!stops.length} onClick={save}><Check size={18}/>{existing?'Save changes':'Save itinerary'}</button>
    </div>}
  </Dialog>
}
