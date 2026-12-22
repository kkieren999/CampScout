import {useState} from 'react'
import {CalendarRange, CalendarDays, MapPin, Info, Map as MapIcon} from 'lucide-react'
import {Dialog, Save, Picture, formatMean, type SaveProps} from './common'
import {formatMonth, months, regions, tagLabel, type HistoryStats} from './data'
import {credits} from './photos'
import {addDays,today} from './planning'
import {TripConditions} from './TripConditions'

function median(value:number|null,unit:string) {
  return value===null?'Unknown':value+' '+unit+(value===1?'':'s')
}
function Chart({data,month,span}:{data:HistoryStats,month:number,span:string}) {
  const [weekly,setWeekly]=useState(false)
  const values=weekly?data.weekday_mean:data.month_mean
  const names=weekly?['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']:months
  const [index,setIndex]=useState(month===-1?data.month_mean.indexOf(Math.max(...data.month_mean)):month)
  const peak=Math.max(...values)
  const [hover,setHover]=useState<number|null>(null)
  const active=hover??index

  return <section className="chart">
    <div className="chart-top">
      <h3>Booking history</h3>
      <div className="segments">{['Monthly','Weekday'].map((label,i)=>
        <button key={label} aria-pressed={weekly===!!i} onClick={()=>{
          if(weekly!==!!i){setWeekly(!!i);setIndex(!i && month!==-1?month:0);setHover(null)}
        }}>{label}</button>)}</div>
    </div>
    <p className="period">Average people booked per night · {span}</p>
    {data.campground_ids.length>1 && <p className="notice">Shared figures for {data.name} across {data.campground_ids.length} listings.</p>}
    {!data.seasonal_index && <p className="notice">Limited booking history. Seasonal comparisons may be unreliable.</p>}
    <p className="reading" aria-live="polite">{names[active]} <strong>{values[active]?formatMean(values[active])+' per night':'No bookings recorded'}</strong></p>
    <div className="bars" onMouseLeave={()=>setHover(null)}>
      {values.map((v,i)=><button key={i} aria-label={names[i]+', '+formatMean(v)+' people booked per night'}
        aria-pressed={index===i} className={active===i?'lit':''} onMouseEnter={()=>setHover(i)}
        onClick={()=>{setIndex(i);setHover(null)}} onFocus={()=>setIndex(i)}>
        <span className="bar-track"><span style={{height:(peak?100*v/peak:0)+'%'}}/></span>
        <span className="tick">{names[i].slice(0,3)}</span>
      </button>)}
    </div>
    <div className="figures">
      <div><span>Median booking lead</span><strong>{median(data.median_lead_days,'day')}</strong></div>
      <div><span>Median stay</span><strong>{median(data.median_stay_nights,'night')}</strong></div>
    </div>
    <p className="muted">Bookings recorded in {data.active_months} months from {formatMonth(data.first_month)} to {formatMonth(data.last_month)}. Averages include days without bookings. Closures and changes in reporting can reduce these figures.</p>
  </section>
}
export function Profile({camp,month,span,close,onMap,onPlan,planLabel,campgroundFirst,...save}:SaveProps & {campgroundFirst:boolean,month:number,span:string,close:()=>void,onMap:()=>void,onPlan:()=>void,planLabel:string}) {
  const [all,setAll]=useState(false)
  return <Dialog title={camp.name} wide close={close}>
    <Picture camp={camp} full campgroundFirst={campgroundFirst}/>
    <Save camp={camp} {...save}/>
    <div className="profile">
      <p className="location"><MapPin size={17}/>{camp.regions.map(r=>regions[r]).join(' · ') || 'Queensland'}</p>
      <h2>{camp.name}</h2><p className="parkname">{camp.park}</p>
      {camp.description && <p>{camp.description}</p>}
      <div className="actions">
        <a className="primary" href={camp.booking||camp.url} target="_blank" rel="noreferrer">
          <CalendarDays size={18}/>{camp.booking?'Check availability':'Booking information'}</a>
        <button className="outline" onClick={onPlan}><CalendarRange size={18}/>{planLabel}</button>
        <button className="outline" onClick={onMap}><MapIcon size={18}/> View on map</button>
      </div>
      <p className="muted">Check <a href={camp.url} target="_blank" rel="noreferrer">official park details</a> for current restrictions, permits and closures.</p>
      <TripConditions compact profile stays={[{camp,start:today(),end:addDays(today(),2)}]}/>
      {camp.coordinate_check!=='within_1km' && <p className="notice"><Info size={18}/>{camp.coordinate_check==='review'?'Location sources differ by over 1 km. Check the park map before travelling.':'This park location has no independent map match. Verify the site with the park.'}</p>}
      <div className="detail-block">
        <h3>Access and facilities</h3>
        <p>{camp.access.length?camp.access.map(tagLabel).join(' · '):'Check access with the park.'}</p>
        <div className="tags">
          {!camp.facilities.length && 'Facilities are unlisted.'}
          {camp.facilities.slice(0,all?undefined:7).map(f=><span key={f}>{tagLabel(f)}</span>)}
          {camp.facilities.length>7 && <button onClick={()=>setAll(v=>!v)} aria-expanded={all}>{all?'Show fewer':'+'+(camp.facilities.length-7)+' more'}</button>}
        </div>
      </div>
      {camp.stats ? <Chart data={camp.stats} month={month} span={span}/> :
        <section className="chart"><h3>Booking history</h3><p>No booking history could be matched to this listing. Demand is unknown.</p></section>}
    </div>
  </Dialog>
}

export function Sources({span,close}:{span:string,close:()=>void}) {
  return <Dialog title="Data and credits" close={close}><div className="inset sources">
    <h2>Data and credits</h2>
    <h3>How to read demand</h3>
    <p>Queensland Parks permit reports cover {span}. A person booking two nights contributes two person-nights. We divide each month’s or weekday’s total by the number of matching calendar days across the reporting period.</p>
    <p>Monthly lows are shown only when every month has bookings, with at least 30 arrival records and 12 active reporting months. “Lowest average” sorts by average people booked per night for your chosen month. With “Any month” selected, it gives each calendar month equal weight. Listings with limited or missing figures appear last.</p>
    <p>“Most booked” uses total person-nights for the whole period. Some listings share a permit area. Figures reflect bookings, including infants, and cannot establish attendance, capacity or current availability.</p>
    <p>Tags come from the parks directory. A missing tag means a facility or activity may be unlisted. Map points may represent a whole zone or a walking route.</p>
    <h3>Park alerts and weather</h3>
    <p>CampScout matches <a href="https://parks.qld.gov.au/park-alerts">Queensland Parks notices</a> by park name and effective dates, including checkout. A notice may cover only one facility. Missing or delayed notices are possible. Confirm access and check <a href="https://www.bom.gov.au/weather-and-climate/warnings-and-alerts">Bureau warnings</a> before setting out.</p>
    <p>The statewide list is collected hourly when available. Titles, categories and periods are adapted from © State of Queensland, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Weather data by <a href="https://open-meteo.com/">Open-Meteo</a>, CC BY 4.0, summarised for each day in Queensland time. Forecast requests use public campground coordinates. Trip dates, notes and packing lists stay out of these requests.</p>
    <h3>Sources</h3>
    <p>© State of Queensland. CampScout adapts <a href="https://www.data.qld.gov.au/dataset/camping-and-vehicle-permits">camping permits</a> and the <a href="https://parks.qld.gov.au/parks?type=campground">park directory</a> under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Coordinates are checked against QSpatial tourist points.</p>
    <p>Descriptions © <a href="https://www.detsi.qld.gov.au/help/legal/copyright">State of Queensland (Department of the Environment, Tourism, Science and Innovation)</a> 2017–2026, CC BY 4.0. Some descriptions shortened.</p>
    <p>Maps use <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> and <a href="./map/README.txt">Natural Earth and Leaflet</a>. <a href="./licences.txt">Font and software licences</a>. Your shortlist, saved itineraries, packing lists and notes stay in this browser. Clearing site data removes them. A shared trip link contains dates and campground IDs only.</p>
    <h3>Photography</h3>
    <p>The cover is an AI-generated Queensland camping illustration. Campground photos were taken at the camping area. Nearby, park and regional views show the surrounding landscape. Older photos may show conditions that have changed. Open a photo for its caption and credit. Photos are resized, converted to WebP and cropped on cards. Each remains under its linked licence.</p>
    {Object.entries(credits).map(([key,info])=><div key={key} className="credit">
      <img loading="lazy" alt="" src={'./images/'+key+'.webp'}/>
      <div><a href={info.source} target="_blank" rel="noreferrer">{info.title}</a> · {info.artist} · <a href={info.licenseUrl} target="_blank" rel="noreferrer">{info.license}</a></div>
    </div>)}
  </div></Dialog>
}
