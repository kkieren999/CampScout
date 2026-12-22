import {useEffect, useState, useMemo, useRef, lazy, Suspense} from 'react'
import {createRoot} from 'react-dom/client'
import {CalendarRange, Compass, Heart, Map as MapIcon, MapPin, SearchX, X, ChevronDown} from 'lucide-react'
import {Card,Choice} from './common'
import {photoFilters} from './photos'
import {Filters,Region,SearchBar} from './filters'
import {initial,loadData,select,regions,groups,months,type Criteria,type Sort} from './data'
import {Profile,Sources} from './detail'
import './style.css'
import Planner from './Planner'
import {Trips} from './Trips'
import {ItineraryEditor,type Draft} from './ItineraryEditor'
import {useItineraries} from './useItineraries'
import {defaultTrip,readTrip,parseTrip,writeTrip,type Trip} from './trip'
import {today} from './planning'

const MapView=lazy(()=>import('./MapView'))
const sorts:Sort[]=['Featured','Name A–Z','Most booked','Lowest average']
const nav=[['discover','Discover',Compass],['map','Explore map',MapIcon],['plan','Trip planner',CalendarRange],['saved','Saved',Heart]] as const
type Page=typeof nav[number][0]
const storeKey='campscout:saved:v1'

function readSaved():string[] {
  try {
    const raw=JSON.parse(localStorage.getItem(storeKey)||'[]')
    return Array.isArray(raw)?raw.filter(v=>typeof v==='string'):[]
  }catch{return []}
}

const tripKey='campscout:trip:v1'
function storedTrip(){
  try{return readTrip(localStorage.getItem(tripKey),today())}
  catch{return defaultTrip(today())}
}

function route(){
  const [path,params]=location.hash.slice(1).split('?')
  const query=new URLSearchParams(params)
  const camp=path.match(/^\/camp\/(\d+)$/)?.[1]??''
  const itinerary=path==='/trips'?'all':path.match(/^\/trips\/([a-z0-9-]+)$/)?.[1]??(camp?query.get('book')??'':'')
  const page=itinerary?'saved':(camp?query.get('from'):path.slice(1))
  const region=query.get('region')??''
  const photos=query.get('photos')
  const month=Number(query.get('month'))-1
  const sort=query.get('sort') as Sort
  const criteria:Criteria={
    photos:photos==='gallery'||photos==='campground'?photos:'',
    region:Object.hasOwn(regions,region)?region:'',
    tags:query.getAll('tag').filter(t=>Object.hasOwn(groups,t)),
    month:Number.isInteger(month)&&month>=0&&month<12?month:-1,q:query.get('q')??'',
    sort:sorts.includes(sort)?sort:'Featured'
  }
  const validPage:Page=page==='map'||page==='saved'||page==='plan'?page:'discover'
  const trip=validPage==='plan'?parseTrip(query,storedTrip()):storedTrip()
  return {page:validPage,book:itinerary,camp,criteria,trip,focus:query.get('pin')??''}
}
function href({page,book,camp,criteria:c,trip,focus}:ReturnType<typeof route>) {
  const p=new URLSearchParams()
  if(camp && page!=='discover')p.set('from',page)
  if(c.photos)p.set('photos',c.photos)
  if(c.region)p.set('region',c.region)
  if(c.q)p.set('q',c.q)
  if(c.month>=0)p.set('month',String(c.month+1))
  c.tags.forEach(t=>p.append('tag',t))
  if(c.sort!=='Featured')p.set('sort',c.sort)
  if(focus)p.set('pin',focus)
  if(page==='plan')writeTrip(p,trip)
  if(camp&&book)p.set('book',book)
  const destination=book?(book==='all'?'trips':'trips/'+book):page
  return '#/'+(camp?'camp/'+camp:destination)+(p.size?'?'+p:'')
}
function Brand(){
  return <a className="brand" href="#/discover" onClick={()=>window.scrollTo(0,0)}><img alt="" src="./mark.svg"/>CampScout</a>
}
function App(){
  const [view,setView]=useState(route)
  const {criteria,page,camp,focus,trip}=view
  const planning=page==='plan'
  const library=useItineraries()
  const [draft,setDraft]=useState<Draft|null>(null)
  const book=view.book
  const [data,setData]=useState<Awaited<ReturnType<typeof loadData>>>()
  const [failed,setFailed]=useState(false)
  const [saved,setSaved]=useState(readSaved)
  const [warn,setWarn]=useState(false)
  const [limit,setLimit]=useState(12)
  const [info,setInfo]=useState(false)
  const savedOnly=page==='saved'
  const map=page==='map'
  const home=page==='discover'
  const favourites=useMemo(()=>data?.camps.filter(c=>saved.includes(c.id))??[],[data,saved])
  const pool=savedOnly?favourites:data?.camps??[]
  const results=useMemo(()=>select(pool,criteria),[pool,criteria])
  const current=data?.camps.find(c=>c.id===camp)
  const top=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    loadData().then(setData).catch(()=>setFailed(true))
    const onHistory=()=>{
      setDraft(null)
      const next=route()
      setView(previous=>JSON.stringify(previous.criteria)===JSON.stringify(next.criteria)
        ? {...next,criteria:previous.criteria} : next)
    }
    window.addEventListener('popstate',onHistory)
    return ()=>window.removeEventListener('popstate',onHistory)
  },[])
  useEffect(()=>{
    document.title=(current?.name??(book?'Saved trips':home?'Discover Queensland campgrounds':map?'Explore map':planning?'Trip planner':'Saved campgrounds'))+' | CampScout'
  },[current,page,book])
  function go(v:ReturnType<typeof route>,replace=false) {
    if(replace)history.replaceState(history.state,'',href(v))
    else history.pushState({profile:!!v.camp},'',href(v))
    setView(v)
  }
  function change(c:Partial<Criteria>){
    go({...view,focus:'',criteria:{...criteria,...c}},true)
    setLimit(12)
  }
  function rememberTrip(next:Trip) {
    try{localStorage.setItem(tripKey,JSON.stringify(next))}catch{setWarn(true)}
  }
  function updateTrip(patch:Partial<Trip>){
    const revised={...trip,...patch}
    rememberTrip(revised)
    go({...view,trip:revised},true)
  }
  function navigate(next:Page,pin='',add=''){
    let revised=trip
    let filters=next==='saved'||savedOnly?initial:criteria
    if(next==='plan'){
      if(!planning && !trip.ids.length && criteria.month>=0){
        const now=today()
        const month=String(criteria.month+1).padStart(2,'0')
        const year=Number(now.slice(0,4))+Number(month<now.slice(5,7))
        const first=year+'-'+month+'-01'
        revised=defaultTrip(first<now?now:first)
      }
      if(add&&!trip.ids.includes(add)&&trip.ids.length<3){
        revised={...revised,ids:[...revised.ids,add]}
        rememberTrip(revised)
      }
      filters={...filters,month:-1,sort:'Featured',q:add?'':filters.q}
    }
    if(pin)filters=initial
    const showTrips=next==='saved'&&library.entries.length>0
    go({criteria:filters,page:next,book:showTrips?'all':'',camp:'',focus:pin,trip:revised},!!camp)
    setLimit(12)
    window.scrollTo(0,0)
  }
  function visit(book:string,replace=false){
    go({...view,camp:'',page:'saved',book,criteria:initial,focus:''},replace)
    setLimit(12)
    window.scrollTo(0,0)
  }
  function toggle(id:string){
    const next=saved.includes(id)?saved.filter(c=>c!==id):[...saved,id]
    setSaved(next)
    try{localStorage.setItem(storeKey,JSON.stringify(next))}catch{setWarn(true)}
  }
  const open=(id:string)=>go({...view,camp:id})
  const close=()=>history.state?.profile?history.back():go({...view,camp:''},true)
  const searchActive=criteria.photos||criteria.q||criteria.tags.length||criteria.region||criteria.month!==-1
  const search=<SearchBar {...{criteria,change}} submit={()=>{top.current?.scrollIntoView({behavior:'smooth'})}}/>
  const heading=<div className="heading">
    <h2>{savedOnly?'Saved campgrounds':map||searchActive?'Campgrounds':'Explore campgrounds'}
      {data&&<span className="count" aria-live="polite">{results.length}</span>}</h2>
    <div className="sort"><span>Sort by</span>
      <Choice label="Sort by" items={Object.fromEntries(sorts.map(s=>[s,s]))} value={criteria.sort}
        onChange={s=>change({sort:s as Sort})}/>
    </div>
  </div>
  const cards=<>
    {failed ? <div className="empty" role="alert">Campground data couldn’t load.<button className="primary" onClick={()=>location.reload()}>Try again</button></div>
      :!data?<div className="empty" role="status">Loading campgrounds…</div>
      :!results.length?<div className="empty">
        {savedOnly&&!saved.length?<><Heart size={38}/><h3>No saved campgrounds yet</h3><p>Tap a heart to save a campground in this browser.</p>
          <button className="primary" onClick={()=>navigate('discover')}>Discover campgrounds</button></>:
          <><SearchX size={38}/><h3>No matches found</h3><p>Try a different place or fewer filters.</p>
          <button className="primary" onClick={()=>change(initial)}>Clear search and filters</button></>}
      </div>:
      <div className="cards">{results.slice(0,limit).map(c=><Card key={c.id} campgroundFirst={criteria.photos==='campground'} camp={c} saved={saved.includes(c.id)} toggle={toggle} open={open} month={criteria.month}/>)}</div>}
    {results.length>limit&&<div className="more"><button className="outline" onClick={()=>setLimit(limit+12)}>Show more <ChevronDown size={18}/></button></div>}
  </>
  return <>
    <header><div className="wrap nav-bar">
      <Brand/>
      <nav aria-label="Main navigation">{nav.map(([id,name,Icon])=>
        <a key={id} href={'#/'+id} aria-current={page===id?'page':undefined} onClick={e=>{
          if(!e.ctrlKey&&!e.metaKey){e.preventDefault();navigate(id)}
        }}><Icon size={19}/>{name}{id==='saved'&&saved.length+library.entries.length>0&&<small>{saved.length+library.entries.length}</small>}</a>)}</nav>
      <div className="region">{book?<span className="state-label"><MapPin size={18}/>Queensland</span>:<Region {...{criteria,change}}/>}</div>
    </div></header>
    <main>
      {savedOnly&&<div className="saved-switch"><div className="wrap">
        <button aria-pressed={!book} onClick={()=>visit('')}>Campgrounds <span>{saved.length}</span></button>
        <button aria-pressed={!!book} onClick={()=>visit('all')}>Trips <span>{library.entries.length}</span></button>
        {!book&&data&&<button className="under" onClick={()=>setDraft({})}>New trip</button>}
      </div></div>}
      {book&&failed&&<div role="alert" className="wrap notice">The park directory couldn’t load. Your saved trips are still here. <button className="under" onClick={()=>location.reload()}>Reload</button></div>}
      {book&&!data&&!failed?<div className="empty" role="status">Loading trips…</div>:book?<Trips {...library} id={book} camps={data?.camps??[]} visit={visit} open={open} edit={existing=>setDraft({existing})}/>:
      planning?<Planner onSave={()=>setDraft({trip})} camps={data?.camps??[]} {...{criteria,change,trip,saved,toggle,open,warn,failed}} update={updateTrip} span={data?.span??''}/>:<>
      {home?<div className="hero"><div className="wrap">
        <h1>Find your next escape<span>.</span></h1>
        <p>Discover Queensland campgrounds and the best times to visit.</p>
        {search}
      </div></div>:<div className="compact"><div className="wrap">
        <h1>{map?'Explore map':'Saved places'}</h1>{search}
      </div></div>}
      <div ref={top} className="filters"><Filters {...{criteria,change,camps:pool}}/></div>
      <div className="wrap">
        {(searchActive||criteria.sort!=='Featured')&&<div className="current">
          {criteria.q&&<button onClick={()=>change({q:''})}>{criteria.q}<X size={15}/></button>}
          {criteria.region&&<button onClick={()=>change({region:''})}><MapPin size={15}/>{regions[criteria.region]}<X size={15}/></button>}
          {criteria.month!==-1&&<button onClick={()=>change({month:-1})}>{months[criteria.month]} averages<X size={15}/></button>}
          {criteria.photos&&<button onClick={()=>change({photos:''})}>{photoFilters[criteria.photos]}<X size={15}/></button>}
          {criteria.tags.map(t=><button key={t} onClick={()=>change({tags:criteria.tags.filter(v=>v!==t)})}>{t}<X size={15}/></button>)}
          <button className="under" onClick={()=>change(initial)}>Clear all</button>
        </div>}
        {warn&&<p role="alert">Browser storage unavailable. Saved places will last for this session only.</p>}
        {map?<div className="split">
          <div className="map-list">{heading}{cards}</div>
          <Suspense fallback={<div className="map-area">Loading map…</div>}><MapView camps={results} focus={focus} open={open}/></Suspense>
        </div>:<section className="directory">{heading}{cards}</section>}
      </div>
      </>}
    </main>
    <footer><div className="wrap">
      <p>© State of Queensland · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · Adapted by CampScout<br/>
      {data?.span} · Historical bookings only. Check current availability with the park.</p>
      <button className="under" onClick={()=>setInfo(true)}>Data and photo credits</button>
    </div></footer>
    {current&&data&&<Profile key={current.id} campgroundFirst={criteria.photos==='campground'} camp={current} saved={saved.includes(current.id)} toggle={toggle} span={data.span} month={criteria.month} close={close} onMap={()=>navigate('map',current.id)}
      planLabel={trip.ids.includes(current.id)?'View in trip':trip.ids.length===3?'Manage trip':'Add to trip'}
      onPlan={()=>planning && trip.ids.includes(current.id)?close():navigate('plan','',current.id)}/>}
    {camp&&data&&!current&&<div className="invalid" role="alert">Campground no longer listed. <button className="under" onClick={close}>Dismiss</button></div>}
    {draft&&<ItineraryEditor draft={draft} saved={saved} camps={data?.camps??[]} close={()=>setDraft(null)} commit={item=>{
      library.save(item)
      setDraft(null)
      if(item.id!==book)visit(item.id)
    }}/>}
    {info&&<Sources span={data?.span??''} close={()=>setInfo(false)}/>}
  </>
}

createRoot(document.getElementById('root')!).render(<App/>)
