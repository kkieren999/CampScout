import {useEffect,useState} from 'react'
import {
  ArrowUpRight, Bell, ChevronDown, Cloud, CloudFog, CloudLightning, CloudRain, CloudSun,
  Droplets, RefreshCw, Snowflake, Sun, TriangleAlert, Wind
} from 'lucide-react'
import type {Camp} from './data'
import {addDays,nights,today} from './planning'
import {forecastUrl,forecastWindow,weatherName,type Day} from './forecast'
import {
  freshness,loadAlerts,loadWeather,matchingAlerts,parksUrl,restriction,warningsUrl,
  type AlertResult,type ParkAlert,type WeatherResult
} from './conditions'
import './conditions.css'

type Stay={camp:Camp,start:string,end:string}
type Query<T>={key:string,data?:T,error?:boolean}
const external={target:'_blank',rel:'noreferrer'}
const dateText=(date:string,weekday=false)=>new Date(date+'T00:00:00Z').toLocaleDateString('en-AU',{
  day:'numeric',month:'short',weekday:weekday?'short':undefined,timeZone:'UTC'
})
const timestamp=(date:number|string)=>new Date(date).toLocaleString('en-AU',{
  day:'numeric',month:'short',hour:'numeric',minute:'2-digit',timeZone:'Australia/Brisbane'
})+' AEST'
const countText=(n:number)=>n+(n===1?' park alert':' park alerts')

function useRequest<T>(key:string,load:(key:string,refresh:boolean)=>Promise<T>,revision:number){
  const [result,setResult]=useState<Query<T>>({key:''})
  useEffect(()=>{
    if(!key)return
    let active=true
    setResult({key})
    load(key,revision>0).then(data=>{if(active)setResult({key,data})})
      .catch(()=>{if(active)setResult({key,error:true})})
    return ()=>{active=false}
  },[key,load,revision])
  return key&&result.key===key?result:{key}
}

function Notice({item}:{item:ParkAlert}){
  return <a className="park-notice" href={parksUrl+'/'+item.id} {...external}>
    <span className={restriction(item)?'restricted':''}>{item.kind}</span>
    <strong>{item.title}<ArrowUpRight size={15}/></strong>
    <span>{item.applies}{(!item.start||!item.end)&&' · Check dates with the park'}</span>
  </a>
}

function ParkNotices({camp,query,alerts}:{camp:Camp,query:Query<AlertResult>,alerts:ParkAlert[]}){
  const update=query.data
  const age=update&&freshness(update.bulletin)
  return <div className="park-notices">
    <h3>{alerts.length?<TriangleAlert size={20}/>:<Bell size={19}/>}Park alerts{alerts.length>0&&<span>{alerts.length}</span>}</h3>
    <p className="condition-sub">{camp.park}</p>
    <div aria-live="polite">
      {query.error||age==='expired'?<p className="condition-warning">Current alerts unavailable. Check Queensland Parks directly.</p>
        :!update?<p>Checking for notices…</p>:<>
          {(update.backup||age==='stale')&&<p className="condition-warning">{age==='stale'?'Over 3 hours old.':'Using a saved update.'} Check for changes with the park.</p>}
          {alerts.length?<>
            {alerts.slice(0,2).map(a=><Notice item={a} key={a.id}/>)}
            {alerts.length>2&&<details><summary>Show {alerts.length-2} more</summary>
              {alerts.slice(2).map(a=><Notice item={a} key={a.id}/>)}
            </details>}
            <p className="condition-note">A closure may affect only part of the park. Check each notice for your campground and access route.</p>
          </>:<p className="condition-note">No matching notices in this update. Confirm access with the park before travelling.</p>}
        </>}
    </div>
    <div className="condition-source">
      <a href={parksUrl} {...external}>Queensland Parks alerts <ArrowUpRight size={14}/></a>
      {update&&<span>Collected {timestamp(update.bulletin.retrievedAt)}</span>}
    </div>
  </div>
}

function WeatherIcon({code}:{code:number|null}){
  const Icon=code===null?Cloud:code>=95?CloudLightning:code>=85||code>=71&&code<80?Snowflake:
    code>=51?CloudRain:code>=45?CloudFog:code===3?Cloud:code>0?CloudSun:Sun
  return <Icon className={code!==null&&code<3?'sun-icon':''} size={22} aria-hidden="true"/>
}
const measure=(value:number|null,unit:string)=>value===null?'—':Math.round(value)+unit
function WeatherDay({day:d}:{day:Day}){
  return <div className="weather-day">
    <div className="weather-date"><WeatherIcon code={d.code}/><div><strong>{dateText(d.date,true)}</strong>
      <span>{weatherName(d.code)}</span></div></div>
    <div className="temperatures"><strong><span className="sr-only">High </span>{measure(d.high,'°')}</strong>
      <span><span className="sr-only">Low </span>{measure(d.low,'°')}</span></div>
    <div className="weather-facts">
      <span><Droplets size={15}/><span className="sr-only">Peak chance of precipitation </span>{measure(d.rainChance,'%')}
        {d.rainMm!==null&&' · '+d.rainMm.toLocaleString('en-AU',{maximumFractionDigits:1})+' mm'}</span>
      <span><Wind size={15}/><span className="sr-only">Maximum wind </span>{measure(d.wind,' km/h')}</span>
    </div>
  </div>
}

function Weather({query,days,stay,now}:{query:Query<WeatherResult>,days:Day[],stay:Stay,now:string}){
  const {start,end,camp}=stay
  return <div className="local-weather">
    <h3><CloudSun size={22}/>Campground weather</h3>
    <p className="condition-sub">{camp.name.replace(/ camping area$/i,'')} · {dateText(start)} – {dateText(end)}</p>
    <div aria-live="polite">
      {start>addDays(now,13)?<p className="condition-note">Forecasts cover the next 14 days. Check back from {dateText(addDays(start,-13))} for your arrival day.</p>
        :query.error?<p className="condition-warning">Forecast unavailable. Refresh to try again or check the Bureau of Meteorology.</p>
        :!query.data?<p>Loading forecast…</p>
        :!days.length?<p className="condition-note">No forecast available for these dates yet.</p>
        :<>
          {days.length<nights(start,end)+1&&<p className="condition-note">Partial forecast. Only available days are shown.</p>}
          {days.slice(0,4).map(d=><WeatherDay day={d} key={d.date}/>)}
          {days.length>4&&<details><summary>Show {days.length-4} more {days.length===5?'day':'days'}</summary>
            {days.slice(4).map(d=><WeatherDay day={d} key={d.date}/>)}
          </details>}
          <p className="condition-note">High / low °C · Peak hourly rain chance · Daily rain · Maximum wind</p>
        </>}
    </div>
    <div className="condition-source">
      <a href={warningsUrl} {...external}>Bureau warnings <ArrowUpRight size={14}/></a>
      {query.data&&<span><a href="https://open-meteo.com/" {...external}>Open-Meteo</a> · {timestamp(query.data.checked)}</span>}
    </div>
  </div>
}

// Use one statewide bulletin for every leg. Only the selected campground's
// public coordinates are needed for a forecast, even on a long itinerary.
export function TripConditions({stays,compact=false,profile=false}:{stays:Stay[],compact?:boolean,profile?:boolean}){
  const [selected,setSelected]=useState<number>()
  const [expanded,setExpanded]=useState(!compact)
  const [revision,setRevision]=useState(0)
  const [now,setNow]=useState(today)
  function refresh(){
    setNow(today())
    setRevision(v=>v+1)
  }
  useEffect(()=>{
    let last=Date.now()
    const check=()=>{
      if(!document.hidden&&(Date.now()-last>=900000||today()!==now)){
        last=Date.now()
        refresh()
      }
    }
    const timer=setInterval(check,60000)
    document.addEventListener('visibilitychange',check)
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',check)}
  },[now])
  const next=stays.findIndex(s=>s.end>=now)
  const index=selected!==undefined&&stays[selected]?selected:Math.max(0,next)
  const stay=stays[index]
  const alerts=useRequest(next>=0?'parks':'',loadAlerts,revision)
  const inRange=stay&&stay.end>=now&&stay.start<=addDays(now,13)
  const weather=useRequest(inRange?forecastUrl(stay.camp.coords):'',loadWeather,revision)
  if(!stay)return null
  if(next<0)return <p className="past-conditions">This trip has ended. CampScout doesn’t archive alerts or forecasts.</p>

  const {camp,start,end}=stay
  const bulletin=alerts.data?.bulletin
  const usable=bulletin&&freshness(bulletin)!=='expired'
  const matches=stays.map(s=>usable&&s.end>=now?matchingAlerts(bulletin,s.camp.park,s.start<now?now:s.start,s.end):[])
  const notices=matches[index]
  const days=forecastWindow(weather.data?.days??[],start<now?now:start,end)
  const status=alerts.error||bulletin&&!usable?'Alerts unavailable':
    !bulletin?'Checking alerts…':notices.length?countText(notices.length):'No matching alerts'
  const first=days[0]
  const busy=!alerts.data&&!alerts.error||!!inRange&&!weather.data&&!weather.error
  const reload=<button className="conditions-refresh" onClick={refresh} disabled={busy}>
    <RefreshCw size={15}/>{busy?'Checking…':'Refresh'}</button>
  const label=(i:number)=>stays[i].camp.name.replace(/ camping area$/i,'')
  return <section className={'conditions'+(compact?' compact-conditions':'')} aria-label={'Conditions at '+camp.name}>
    {compact?<button className={'condition-toggle'+(notices.length?' flagged':'')} aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>
      {notices.length?<TriangleAlert size={21}/>:<CloudSun size={21}/>}
      <span><strong>{profile?'Next 3 days':'Park alerts & weather'}</strong>
        <span>{status}{alerts.data?.backup?' · Saved update':''}
          {first?' · '+dateText(first.date)+' '+measure(first.high,'°')+' / '+measure(first.low,'°'):!inRange?' · Beyond forecast range':weather.error?' · Forecast unavailable':''}</span>
      </span><ChevronDown size={19}/>
    </button>:<div className="condition-heading"><h2>Park alerts & weather</h2>{reload}</div>}
    {expanded&&<>
      {stays.length>1&&<div className="condition-stops" aria-label="Choose a stop" role="group">
        {stays.length<=4?stays.map((s,i)=><button key={i} aria-pressed={index===i} onClick={()=>setSelected(i)}>
          <span>{i+1}. {label(i)}</span>
          {matches[i].length>0&&<span className="stop-count" aria-label={countText(matches[i].length)}><TriangleAlert size={14}/>{matches[i].length}</span>}
        </button>):<select aria-label="Choose a stop" value={index} onChange={e=>setSelected(Number(e.target.value))}>
          {stays.map((s,i)=><option key={i} value={i}>{i+1}. {label(i)} · {dateText(s.start)}{matches[i].length?' · '+countText(matches[i].length):''}</option>)}
        </select>}
      </div>}
      {stay.end<now?<p className="condition-note">This stop has passed. Choose an upcoming stop to check conditions.</p>:
        <div key={camp.id+start+end} className="condition-body">
          <ParkNotices query={alerts} camp={camp} alerts={notices}/>
          <Weather query={weather} days={days} stay={stay} now={now}/>
        </div>}
      {compact&&<div className="condition-foot">{reload}</div>}
    </>}
  </section>
}
