import {useState} from 'react'
import {Backpack, CalendarDays, CalendarPlus, Check, ChevronRight, MapPin, NotebookPen, Pencil, Plus, Tent, Trash2} from 'lucide-react'
import {Dialog, Picture} from './common'
import {calendarFilename,makeCalendar} from './calendar'
import {campName,dayText,stayText} from './ItineraryEditor'
import {orderTrips,type Itinerary} from './itineraries'
import {nights,today} from './planning'
import {TripConditions} from './TripConditions'
import Packing from './Packing.tsx'
import type {Camp} from './data'
import './trips.css'

type TripsProps={
  id:string, camps:Camp[], entries:Itinerary[], temporary:boolean,
  save:(t:Itinerary)=>void, remove:(id:string)=>boolean,
  visit:(id:string,replace?:boolean)=>void, edit:(t?:Itinerary)=>void,
  open:(campId:string)=>void
}
function summary(t:Itinerary){
  const start=t.stops[0].start,end=t.stops.at(-1)!.end
  return {
    dates:dayText(start)+' – '+dayText(end),
    duration:stayText(nights(start,end)),
    count:t.stops.length+(t.stops.length===1?' stop':' stops')
  }
}
function download(t:Itinerary,camps:Camp[]){
  const calendar=new Blob([makeCalendar(t,camps)],{type:'text/calendar;charset=utf-8'})
  const url=URL.createObjectURL(calendar)
  const a=document.createElement('a')
  a.download=calendarFilename(t.name)
  a.href=url
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function TripList({entries,camps,visit,edit}:TripsProps){
  const now=today()
  return <>
    <div className="book-heading">
      <div><h1>Saved trips</h1><p>Itineraries and packing lists are saved in this browser.</p></div>
      <button className="primary" onClick={()=>edit()}><Plus size={19}/>New trip</button>
    </div>
    {!entries.length?<div className="no-trips">
      <Tent size={40}/><h2>Plan your first stay</h2>
      <p>Start a new trip here or compare places in the planner and choose Save itinerary.</p>
      <a className="outline" href="#/plan">Open trip planner</a>
    </div>:<div className="cards trip-list">
      {orderTrips(entries,now).map(t=>{
        const {dates,count,duration}=summary(t)
        const first=camps.find(c=>c.id===t.stops[0].campId)
        const done=t.items.filter(i=>i.packed).length
        return <article className="trip-tile" key={t.id}>
          {first?<Picture camp={first}/>:<div className="picture missing-picture"><Tent size={40}/></div>}
          <h2><button onClick={()=>visit(t.id)}>{t.name}</button></h2>
          <p><CalendarDays size={16}/>{dates}</p>
          <p><MapPin size={16}/>{duration} · {count}{t.stops.at(-1)!.end<=now?' · Past trip':''}</p>
          <div className="tile-status"><Backpack size={17}/>{done} of {t.items.length} packed<ChevronRight size={19}/></div>
        </article>
      })}
    </div>}
  </>
}
function TripPage({t,camps,save,visit,edit,remove,temporary,open}:TripsProps&{t:Itinerary}){
  const [confirm,setConfirm]=useState(false)
  const [error,setError]=useState('')
  // Only fields that appear in the calendar can make an export stale.
  const [exported,setExported]=useState<string>()
  const calendarVersion=JSON.stringify([t.name,t.stops])
  const {dates,count,duration}=summary(t)
  const route=t.stops.flatMap(s=>camps.filter(c=>c.id===s.campId))
  return <>
    <div className="book-heading">
      <div><h1>{t.name}</h1>
        <p>{dates} · {duration} · {count}</p>
      </div>
      <div className="book-actions">
        <button className="outline" onClick={()=>edit(t)}><Pencil size={17}/>Edit trip</button>
        <button className="primary" onClick={()=>{
          try{download(t,camps);setExported(calendarVersion);setError('')}
          catch{setError('Calendar export failed. Check your trip dates and try again.')}
        }}><CalendarPlus size={19}/>Export calendar</button>
      </div>
    </div>
    {exported&&<p className="export-tip" role="status">{exported===calendarVersion
      ?'Open the .ics file in your calendar to import one all-day event per stop. Notes and packing items stay in this browser.'
      :'Your itinerary changed. Export a new calendar file to include your edits.'}</p>}
    {error&&<p className="notice" role="alert">{error}</p>}
    <TripConditions key={calendarVersion} stays={t.stops.flatMap(s=>{
      const camp=camps.find(c=>c.id===s.campId)
      return camp?[{camp,start:s.start,end:s.end}]:[]
    })}/>
    <div className="book-body">
      <div className="route-panel">
        <h2><MapPin size={22}/>Itinerary</h2>
        {t.stops.map((s,i)=>{
          const c=camps.find(c=>c.id===s.campId)
          return <article className="book-stop" key={i}>
            {c?<Picture camp={c} small/>:<div className="picture missing-picture"><Tent/></div>}
            <div className="stop-copy">
              <p>{dayText(s.start)} · {stayText(nights(s.start,s.end))}</p>
              {c?<><h3><button onClick={()=>open(c.id)}>{campName(c)}</button></h3>
                <p>{c.park}</p>
                <a href={c.booking||c.url} target="_blank" rel="noreferrer">{c.booking?'Check availability':'Booking information'}</a></>:
                <p>Campground {s.campId} is no longer in the directory. Edit this stop to replace it.</p>}
            </div>
          </article>
        })}
        <p className="last-day"><CalendarDays size={16}/>Check out {dayText(t.stops.at(-1)!.end)}</p>
        <p className="muted">Confirm reservations and current conditions with each park before travelling.</p>
        <label className="notes-heading" htmlFor="trip-notes"><NotebookPen size={21}/>Trip notes</label>
        <textarea id="trip-notes" maxLength={4000} placeholder="Meeting point, arrival plans, things to remember…" rows={4} value={t.notes}
          onChange={e=>save({...t,notes:e.target.value})}/>
        <p className="storage-note">{temporary?'Changes may only last for this session.':<><Check size={16}/>Changes saved in this browser</>}</p>
        <button className="delete-trip" onClick={()=>setConfirm(true)}><Trash2 size={16}/>Delete trip</button>
      </div>
      <Packing key={t.id} items={t.items} camps={route} onChange={items=>save({...t,items})}/>
    </div>
    {confirm&&<Dialog title="Delete trip?" close={()=>setConfirm(false)}>
      <div className="inset delete-prompt"><h2>Delete trip?</h2>
        <p>This will delete “{t.name}”, its notes and its packing list from this browser. Your saved campgrounds will stay.</p>
        <div className="book-actions">
          <button className="outline" onClick={()=>setConfirm(false)}>Cancel</button>
          <button className="primary" onClick={()=>{
            if(remove(t.id))visit('all',true)
            else{setError('Could not remove this trip from browser storage.');setConfirm(false)}
          }}>Delete trip</button>
        </div>
      </div>
    </Dialog>}
  </>
}

export function Trips(props:TripsProps){
  const t=props.entries.find(e=>e.id===props.id)
  return <section className="wrap trip-book">
    {props.temporary&&<p className="notice" role="alert">Browser storage is unavailable or full. Changes may be lost when this tab closes.</p>}
    {props.id==='all'?<TripList {...props}/>:t?<TripPage {...props} key={t.id} t={t}/>:
      <div className="empty"><h2>Trip unavailable</h2><p>This trip isn’t saved in this browser.</p>
        <button className="outline" onClick={()=>props.visit('all',true)}>View saved trips</button></div>}
  </section>
}
