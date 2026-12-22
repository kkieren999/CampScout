import {useEffect, useRef, useState, useMemo} from 'react'
import {Bookmark, CalendarDays, Check, Copy, Heart, Link2, Moon, Plus, Search, X, CalendarRange, Tent, ChartNoAxesColumn} from 'lucide-react'
import {initial, tagLabel, groups, select, type Criteria, type Camp} from './data'
import {Filters} from './filters'
import {Choice, Dialog, Picture, Save, formatMean} from './common'
import {assess, quieter, nights, addDays, today} from './planning'
import {defaultTrip, writeTrip, type Trip} from './trip'
import {TripConditions} from './TripConditions'
import './planner.css'

type Update=(patch:Partial<Trip>)=>void
type Props={
  onSave:()=>void,
  camps:Camp[], criteria:Criteria, change:(updates:Partial<Criteria>)=>void,
  saved:string[], toggle:(id:string)=>void, open:(id:string)=>void,
  trip:Trip, update:Update, span:string, failed:boolean, warn:boolean
}
const dateLabel=(ymd:string)=>new Date(ymd+'T00:00:00Z').toLocaleDateString('en-AU',{
  weekday:'short',day:'numeric',month:'short',timeZone:'UTC'
})
const shortName=(c:Camp)=>c.name.replace(/ camping area$/i,'')
const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']

function Dates({trip,update}:{trip:Trip,update:Update}) {
  const [start,setStart]=useState(trip.start)
  const [end,setEnd]=useState(trip.end)
  useEffect(()=>{setStart(trip.start);setEnd(trip.end)},[trip.start,trip.end])
  const duration=nights(start,end)
  const now=today()
  const invalid=!duration||duration>366||start<now
  function choose(arrival:string,departure:string){
    setStart(arrival)
    setEnd(departure)
    const n=nights(arrival,departure)
    if(n && n<=366 && arrival>=now)update({start:arrival,end:departure})
  }
  const weekend=defaultTrip(now)
  const monday=addDays(weekend.start,3)
  return <div className="date-box">
    <div className="date-inputs">
      <label>Check-in<input type="date" min={now} value={start} onChange={e=>{
        const date=e.target.value
        choose(date,date && date>=end ? addDays(date,nights(trip.start,trip.end)) : end)
      }}/></label>
      <label>Check-out<input type="date" min={addDays(start,1)||now} max={addDays(start,366)||undefined} value={end}
        onChange={e=>choose(start,e.target.value)}/></label>
      <div className="stay-length"><Moon size={19}/>{invalid?'Check dates':duration+(duration===1?' night':' nights')}</div>
    </div>
    <div className="presets">
      <button className="chip" aria-pressed={start===weekend.start&&end===weekend.end}
        onClick={()=>choose(weekend.start,weekend.end)}>Next weekend</button>
      <button className="chip" aria-pressed={start===monday&&end===addDays(monday,2)}
        onClick={()=>choose(monday,addDays(monday,2))}>Mon – Wed</button>
    </div>
    {invalid&&<p role="alert" className="notice">Choose dates from today for 1–366 nights. Results still use {dateLabel(trip.start)} to {dateLabel(trip.end)}.</p>}
  </div>
}

function ShareTrip({trip,close}:{trip:Trip,close:()=>void}){
  const [result,setResult]=useState('')
  const ref=useRef<HTMLInputElement>(null)
  const params=new URLSearchParams()
  writeTrip(params,trip)
  const url=location.href.split('#')[0]+'#/plan?'+params
  async function copy(){
    try{await navigator.clipboard.writeText(url);setResult('Copied')}
    catch{ref.current?.select();setResult('Copy the selected link using your browser.')}
  }
  return <Dialog title="Share trip" close={close}><div className="inset share-plan">
    <h2>Share trip</h2>
    <p>Anyone with this link can see these dates and the {trip.ids.length===1?'campground':'campgrounds'} you picked. Later changes won’t update their copy.</p>
    <input ref={ref} aria-label="Trip link" readOnly value={url} onFocus={e=>e.target.select()}/>
    <button className="primary" onClick={copy}>{result==='Copied'?<Check size={18}/>:<Copy size={18}/>}Copy link</button>
    <p role="status">{result}</p>
  </div></Dialog>
}

function WeekChart({camp,trip}:{camp:Camp,trip:Trip}){
  const values=camp.stats!.weekday_mean
  const first=(new Date(trip.start+'T00:00:00Z').getUTCDay()+6)%7
  return <div className="week-chart" aria-label="Average bookings by weekday">
    {values.map((v,i)=>{
      const included=(i-first+7)%7<nights(trip.start,trip.end)
      return <div key={i} title={days[i]+' · '+formatMean(v)+' people per night'} className={included?'in-stay':''}>
        <span className="sr-only">{days[i]} {formatMean(v)} {included?'included in stay':''}</span>
        <span className="week-bar" aria-hidden="true" style={{height:Math.max(1,v/Math.max(...values)*48)}}/>
        <span aria-hidden="true">{days[i]}</span>
      </div>
    })}
  </div>
}

function Comparison({camp,trip,update,open,saved,toggle,criteria}:{camp:Camp}&Pick<Props,'criteria'|'trip'|'update'|'open'|'saved'|'toggle'>){
  const info=assess(camp,trip.start,trip.end)
  const alt=quieter(camp,trip.start,trip.end)
  const stats=camp.stats
  const lead=stats?.median_lead_days
  const shared=stats&&stats.campground_ids.length>1
  const facilities=Object.keys(groups).filter(t=>!groups[t][0].startsWith('access-')&&groups[t].some(k=>camp.facilities.includes(k)))
  const reduction=alt&&info.weekdayMean?Math.round(100*(1-alt.weekdayMean/info.weekdayMean)):0
  return <article className="compared">
    <div className="compare-image">
      <Picture camp={camp} campgroundFirst={criteria.photos==='campground'}/>
      <Save camp={camp} saved={saved.includes(camp.id)} toggle={toggle}/>
      <button className="circle remove" aria-label={'Remove '+camp.name+' from trip'} onClick={()=>update({ids:trip.ids.filter(id=>id!==camp.id)})}><X size={19}/></button>
    </div>
    <div className="compare-content">
      <div className="compare-name">
        <h3><button onClick={()=>open(camp.id)}>{shortName(camp)}</button></h3><p>{camp.park}</p>
      </div>
      <TripConditions compact stays={[{camp,start:trip.start,end:trip.end}]}/>
      <div className="trip-stats">
        {info.reason?<p className="muted">{info.reason} Demand is unknown for these dates.</p>:<>
          <div><span>Seasonal average</span><strong>{formatMean(info.monthMean!)}</strong></div>
          <div><span>Weekday average</span><strong>{formatMean(info.weekdayMean!)}</strong></div>
          <WeekChart camp={camp} trip={trip}/>
          <p>{info.relative===0?'Under 1':info.relative}% of this area’s peak monthly average</p>
        </>}
        {shared&&<p>Shared history for {stats.name} ({stats.campground_ids.length} listings).</p>}
      </div>
      <div className={'window'+(alt?' lower':'')}>
        <strong><CalendarRange size={18}/>{alt?'Quieter dates to try':'Flexible dates'}</strong>
        {alt?<><p>{dateLabel(alt.start)} – {dateLabel(alt.end)}</p>
          <p>{reduction?reduction+'%':'Under 1%'} lower weekday average ({formatMean(alt.weekdayMean)} per night).</p>
          <button className="under" onClick={()=>update({start:alt.start,end:alt.end})}>Use these dates for all</button></>
          :<p>{info.reason?'Too little history to suggest another stay.':addDays(trip.end,0).slice(0,7)!==trip.start.slice(0,7)?
            'Try a stay earlier in the month to compare other dates.':'No lower weekday average found over the next week within this month.'}</p>}
      </div>
      <dl>
        <dt>Access</dt><dd>{camp.access.map(tagLabel).join(' · ')||'Check with the park'}</dd>
        <dt>Facilities and activities</dt><dd>{facilities.join(' · ')||'Check with the park'}</dd>
        <dt>Median booking lead</dt><dd>{lead==null?'Unknown':lead===0?'Same day':lead+(lead===1?' day':' days')}</dd>
      </dl>
      <div className="compare-links">
        <button className="under" onClick={()=>open(camp.id)}>View details</button>
        <a href={camp.booking||camp.url} className="outline" target="_blank" rel="noreferrer">{camp.booking?'Check availability':'Booking info'}</a>
      </div>
    </div>
  </article>
}

export default function Planner(props:Props){
  const {camps,criteria,change,trip,update,open,saved,toggle,span,failed,warn}=props
  const [favourites,setFavourites]=useState(false)
  const [limit,setLimit]=useState(9)
  const [sharing,setSharing]=useState(false)
  const [rank,setRank]=useState('featured')
  const [undo,setUndo]=useState<Trip>()
  const selection=trip.ids.map(id=>camps.find(c=>c.id===id)).filter((c):c is Camp=>!!c)
  const available=useMemo(()=>camps.filter(c=>!trip.ids.includes(c.id)&&(!favourites||saved.includes(c.id))),[camps,trip.ids,favourites,saved])
  const matchesList=useMemo(()=>{
    const entries=select(available,{...criteria,sort:rank==='name'?'Name A–Z':'Featured'})
      .map(c=>({camp:c,info:assess(c,trip.start,trip.end)}))
    if(rank==='quiet')entries.sort((a,b)=>(a.info.weekdayMean??Infinity)-(b.info.weekdayMean??Infinity))
    return entries
  },[available,criteria,rank,trip.start,trip.end])
  const find=useRef<HTMLElement>(null)
  const comparison=useRef<HTMLElement>(null)
  const full=selection.length===3
  function edit(patch:Partial<Trip>){setUndo(trip);update(patch)}
  function add(c:Camp) {
    edit({ids:[...selection.map(v=>v.id),c.id]})
    requestAnimationFrame(()=>comparison.current?.scrollIntoView({block:'start'}))
  }
  const active=criteria.photos||criteria.tags.length>0||criteria.region||criteria.q||favourites
  function filter(c:Partial<Criteria>){setLimit(9); change(c)}
  return <div className="planner">
    <div className="plan-hero">
      <div className="wrap">
        <h1>Plan your trip<span>.</span></h1>
        <p>Compare stays, check park alerts and find quieter nights.</p>
      </div>
    </div>
    <div className="wrap">
      <Dates trip={trip} update={edit}/>
      {warn&&<p role="alert" className="notice">Browser storage is unavailable. Copy your trip link to keep these dates and places.</p>}
      {failed?<div className="empty" role="alert">Campgrounds couldn’t load.<button className="primary" onClick={()=>location.reload()}>Try again</button></div>:
        !camps.length?<div className="empty">Loading campgrounds…</div>:
        <section className="comparison" ref={comparison}>
          {selection.length<trip.ids.length&&<p className="notice">A campground is no longer listed. <button className="under" onClick={()=>edit({ids:selection.map(v=>v.id)})}>Remove missing entries</button></p>}
          {!!selection.length&&<>
            <div className="plan-heading">
              <h2>Compare stays <span className="count">{selection.length} / 3</span></h2>
              <div className="plan-tools">
                {undo&&<button className="under" onClick={()=>{update(undo);setUndo(undefined)}}>Undo</button>}
                {!full&&<button className="outline" onClick={()=>find.current?.scrollIntoView()}><Plus size={17}/>Add campground</button>}
                <button className="outline" onClick={()=>setSharing(true)}><Link2 size={18}/>Share trip</button>
                <button className="primary" onClick={props.onSave}><Bookmark size={18}/>Save itinerary</button>
              </div>
            </div>
            <p className="plan-dates" aria-live="polite"><CalendarDays size={18}/>{dateLabel(trip.start)} – {dateLabel(trip.end)} · {nights(trip.start,trip.end)} {nights(trip.start,trip.end)===1?'night':'nights'}</p>
            <p className="plan-note">Historical averages show people booked per night for your months and days of the week separately. Dark bars mark your nights. Check current availability with the park.</p>
            <div className={'comparison-grid size-'+selection.length}>
              {selection.map(c=><Comparison {...props} update={edit} camp={c} key={c.id}/>)}
              {selection.length===1&&<button className="add-place" onClick={()=>find.current?.scrollIntoView()}><Plus/>Add another campground</button>}
            </div>
            <details className="explain"><summary>How the comparisons work</summary>
              <p>We use Queensland permit records from {span}. Each night counts once. Checkout day is excluded. The seasonal average uses the month of each night. The weekday average uses its day of the week across all months. The percentage compares seasonal demand with the busiest month at the same area. Each chart uses that area’s own scale.</p>
              <p>We compare stays of the same length starting up to seven days later, keeping every night within the original arrival month. Suggestions use the lowest available weekday average. Different campground sizes, holidays and closures can affect these figures. The data cannot predict occupancy or confirm a vacancy.</p>
            </details>
          </>}
        </section>}
    </div>
    {!full&&!!camps.length&&<section className="finder" ref={find}>
      <div className="wrap">
        <div className="plan-heading">
          <h2>{selection.length?'Add a campground':'Choose up to three campgrounds'}</h2>
          <div className="plan-tools">
            {!selection.length&&undo&&<button className="under" onClick={()=>{update(undo);setUndo(undefined)}}>Undo</button>}
            <button className="chip" aria-pressed={favourites} onClick={()=>{setFavourites(!favourites);setLimit(9)}}><Heart size={17}/>Saved only</button>
          </div>
        </div>
        <div className="finder-tools">
          <label className="plan-search"><Search size={19}/><input type="search" value={criteria.q} placeholder="Park, campground or region" aria-label="Find a campground" onChange={e=>filter({q:e.target.value})}/></label>
          <div className="sort"><span>Sort by</span>
            <Choice label="Sort campgrounds" value={rank} items={{featured:'Featured',quiet:'Lowest weekday average',name:'Name A–Z'}} onChange={s=>{setRank(s);setLimit(9)}}/>
          </div>
        </div>
      </div>
      <Filters criteria={criteria} change={filter} camps={available}/>
      <div className="wrap">
        <div className="planner-count"><span aria-live="polite">{matchesList.length} {matchesList.length===1?'match':'matches'} · {dateLabel(trip.start)} – {dateLabel(trip.end)}</span>
          {active&&<button className="under" onClick={()=>{filter(initial);setFavourites(false)}}>Clear filters</button>}</div>
        {!matchesList.length&&<div className="empty"><Tent size={32}/><h3>{favourites?'No more saved places match':'No matching campgrounds'}</h3><button className="outline" onClick={()=>{filter(initial);setFavourites(false)}}>Browse all campgrounds</button></div>}
        <div className="cards">
          {matchesList.slice(0,limit).map(({camp,info})=><article key={camp.id} className="option-card">
            <Picture camp={camp} campgroundFirst={criteria.photos==='campground'}/><Save camp={camp} saved={saved.includes(camp.id)} toggle={toggle}/>
            <h3><button onClick={()=>open(camp.id)}>{shortName(camp)}</button></h3>
            <p>{camp.park}</p>
            <div className="option-actions"><span><ChartNoAxesColumn size={18}/>{info.weekdayMean===null?'Limited history':formatMean(info.weekdayMean)+' per night'}</span>
              <button className="outline" onClick={()=>add(camp)} aria-label={'Add '+camp.name+' to trip'}><Plus size={16}/>Compare</button>
            </div>
          </article>)}
        </div>
        {matchesList.length>limit&&<div className="more"><button className="outline" onClick={()=>setLimit(limit+9)}>Show more</button></div>}
        <p className="plan-note">Figures are people booked per night for your selected weekdays, averaged over {span}. Where data is limited, check with the park.</p>
      </div>
    </section>}
    {sharing&&<ShareTrip trip={trip} close={()=>setSharing(false)}/>}
  </div>
}
