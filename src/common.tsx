import {useEffect,useRef, type ReactNode} from 'react'
import {Heart, X, MapPin, CalendarDays, ChartNoAxesColumn, ChevronDown} from 'lucide-react'
import {months, average, type Camp} from './data'
import {photo,credits} from './photos'

export function Choice({label,value,items,onChange,children}:{label:string,value:string,items:Record<string,string>,onChange:(value:string)=>void,children?:ReactNode}) {
  return <label className="choice">
    {children}<span>{items[value]}</span><ChevronDown size={16}/>
    <select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>
      {Object.entries(items).map(([id,name])=><option value={id} key={id}>{name}</option>)}
    </select>
  </label>
}
export function Dialog({title,children,close,wide=false}:{title:string,children:ReactNode,close:()=>void,wide?:boolean}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const el=ref.current!
    const prev=document.body.style.overflow
    el.showModal()
    document.body.style.overflow='hidden'
    return ()=>{el.close();document.body.style.overflow=prev}
  },[])
  return <dialog ref={ref} className={wide?'wide':''} aria-label={title} onCancel={e=>{e.preventDefault();close()}}
    onClick={e=>{if(e.target===ref.current)close()}}>
    <div className="dialog-content">
      <button className="circle close" aria-label="Close" onClick={close}><X/></button>
      {children}
    </div>
  </dialog>
}
export type SaveProps={camp:Camp,saved:boolean,toggle:(id:string)=>void}
export function Save({camp,saved,toggle}:SaveProps) {
  return <button aria-label={(saved?'Unsave ':'Save ')+camp.name} aria-pressed={saved} onClick={()=>toggle(camp.id)}
    className={'circle save'+(saved?' liked':'')}><Heart size={21} fill={saved?'currentColor':'none'}/></button>
}
export function Picture({camp,full=false}:{camp:Camp,full?:boolean}) {
  const {key,caption}=photo(camp)
  const artist=key && credits[key]
  return <div className="picture">
    {key ? <img alt={caption+' · '+artist?.title} src={'./images/'+key+'.webp'} loading={full?'eager':'lazy'}/>
      : <Landscape camp={camp}/>}
    {(full || caption!=='Park view') && <span className="photo-label">{caption}{full && artist &&
      <> · <a href={artist.source} target="_blank" rel="noreferrer">{artist.artist}</a> · <a href={artist.licenseUrl} target="_blank" rel="noreferrer">{artist.license}</a></>}</span>}
  </div>
}
function Landscape({camp}:{camp:Camp}) {
  const colours=camp.regions.includes('outback')?['#f8d5a0','#cf8854','#a6513a','#6e3832']:['#dbe5ca','#80ada3','#387e70','#185350']
  const x=100+(Number(camp.id)%360)
  return <svg className="illustration" aria-hidden="true" viewBox="0 0 560 320" preserveAspectRatio="xMidYMid slice">
    <rect width="560" height="320" fill={colours[0]}/><circle cx={x} cy={95} r="43" fill="#fff3c8"/>
    <path fill={colours[1]} d="M0 138 85 86 194 154 296 125 342 140 457 92 560 129V320H0Z"/>
    <path fill={colours[2]} d="M0 148Q65 129 194 180T437 175L560 147V320H0Z"/>
    <path fill={colours[3]} d="M0 210Q95 187 222 225T560 205V320H0Z"/>
    <g transform={'translate('+x+' 205)'}><path fill="#ee833e" d="M0 0 52 0 89 51H-38Z"/><path fill="#ffba5c" d="M0 0 38 51H-38Z"/><path fill="#233d34" d="M0 14 20 51H-20Z"/></g>
  </svg>
}
export function cardMetric(camp:Camp,month:number) {
  const data=camp.stats
  if(!data) return 'No matched history'
  if(!data.seasonal_index) return 'Limited booking history'
  if(month>=0) {
    const n=average(camp,month)
    return months[month].slice(0,3)+(n===null?' · No bookings recorded':' · '+formatMean(n)+' booked per night')
  }
  if(!data.month_mean.every(n=>n>0)) return 'See seasonal history'
  const smallest=data.month_mean.indexOf(Math.min(...data.month_mean))
  return 'Lowest demand in '+months[smallest]
}
export const formatMean=(n:number)=> n>0 && n<0.1 ? '<0.1' : n.toLocaleString('en-AU',{maximumFractionDigits:1})
export function Card({camp,month,open,...save}:SaveProps & {month:number,open:(id:string)=>void}) {
  return <article className="camp-card">
    <Picture camp={camp}/>
    <Save camp={camp} {...save}/>
    <h3><a href={'#/camp/'+camp.id} onClick={e=>{
      if(!e.metaKey && !e.ctrlKey && !e.shiftKey){e.preventDefault();open(camp.id)}
    }}>{camp.name.replace(/ camping area$/i,'')}</a></h3>
    <p className="park"><MapPin size={16}/><span>{camp.park}</span></p>
    <p className="metric">{month===-1?<ChartNoAxesColumn size={17}/>:<CalendarDays size={16}/>}{cardMetric(camp,month)}</p>
  </article>
}
