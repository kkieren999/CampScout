import {useEffect,useRef, type ReactNode} from 'react'
import {Heart, X, MapPin, CalendarDays, ChartNoAxesColumn, ChevronDown} from 'lucide-react'
import {months, average, type Camp} from './data'
import {Picture} from './Gallery'
export {Picture}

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
export function Card({camp,month,open,campgroundFirst,...save}:SaveProps & {campgroundFirst:boolean,month:number,open:(id:string)=>void}) {
  return <article className="camp-card">
    <Picture camp={camp} campgroundFirst={campgroundFirst}/>
    <Save camp={camp} {...save}/>
    <h3><a href={'#/camp/'+camp.id} onClick={e=>{
      if(!e.metaKey && !e.ctrlKey && !e.shiftKey){e.preventDefault();open(camp.id)}
    }}>{camp.name.replace(/ camping area$/i,'')}</a></h3>
    <p className="park"><MapPin size={16}/><span>{camp.park}</span></p>
    <p className="metric">{month===-1?<ChartNoAxesColumn size={17}/>:<CalendarDays size={16}/>}{cardMetric(camp,month)}</p>
  </article>
}
