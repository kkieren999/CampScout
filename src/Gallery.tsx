import {useLayoutEffect,useRef,useState,type KeyboardEvent,type PointerEvent} from 'react'
import {createPortal} from 'react-dom'
import {ChevronLeft,ChevronRight,Images,X} from 'lucide-react'
import {credits,photos,shiftPhoto,type Photo} from './photos'
import type {Camp} from './data'
import './gallery.css'

const src=(photo:Photo)=>'./images/'+photo.key+'.webp'
type Props={camp:Camp,full?:boolean,small?:boolean,campgroundFirst?:boolean}

export function Picture(props:Props){
  return <Gallery key={props.camp.id+(props.campgroundFirst?'-camp':'')} {...props}/>
}

function Gallery({camp,full,small,campgroundFirst}:Props){
  const [failed,setFailed]=useState<string[]>([])
  const items=photos(camp,campgroundFirst).filter(p=>!failed.includes(p.key))
  const [position,setPosition]=useState(0)
  const [expanded,setExpanded]=useState(false)
  const [engaged,setEngaged]=useState(false)
  const card=useRef<HTMLDivElement>(null)
  const viewer=useRef<HTMLDivElement>(null)
  const dialog=useRef<HTMLDialogElement>(null)
  const thumbs=useRef<HTMLDivElement>(null)
  const drag=useRef<{start:number,left:number}|null>(null)
  const dragged=useRef(false)
  const count=items.length
  const available=count>0
  const index=Math.min(position,count-1)
  const current=items[index]

  useLayoutEffect(()=>{
    const el=dialog.current
    if(!el||!expanded||!available)return
    const overflow=document.body.style.overflow
    el.showModal()
    document.body.style.overflow='hidden'
    return ()=>{el.close();document.body.style.overflow=overflow}
  },[expanded,available])

  // Preserve the selected photograph when moving between the two layouts.
  useLayoutEffect(()=>{
    const rail=expanded?viewer.current:card.current
    if(rail)rail.scrollLeft=Math.max(0,index)*rail.clientWidth
  },[expanded,count])
  useLayoutEffect(()=>{
    const strip=thumbs.current
    const thumb=strip?.children[index] as HTMLElement|undefined
    if(strip&&thumb)strip.scrollLeft=thumb.offsetLeft+(thumb.offsetWidth-strip.clientWidth)/2
  },[index,expanded])

  if(!current)return <div className="picture"><Landscape camp={camp}/><span className="photo-label">Illustration</span></div>
  const credit=credits[current.key]
  const counter=(index+1)+' / '+count
  const description=current.scope+' · '+current.caption
  function go(to:number){
    const rail=expanded?viewer.current:card.current
    if(!rail)return
    setEngaged(true)
    const smooth=Math.abs(to-index)===1&&!matchMedia('(prefers-reduced-motion: reduce)').matches
    rail.scrollTo({left:rail.clientWidth*to,behavior:smooth?'smooth':'instant'})
    setPosition(to)
  }
  function move(direction:number){go(shiftPhoto(index,direction,count))}
  function keys(e:KeyboardEvent){
    if(count<2||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
    e.preventDefault()
    if(e.key==='Home')go(0)
    else if(e.key==='End')go(count-1)
    else move(e.key==='ArrowLeft'?-1:1)
  }
  function endDrag(e:PointerEvent<HTMLDivElement>){
    if(!drag.current)return
    const rail=e.currentTarget
    const dx=drag.current.start-e.clientX
    drag.current=null
    rail.classList.remove('dragging')
    if(rail.hasPointerCapture(e.pointerId))rail.releasePointerCapture(e.pointerId)
    if(dragged.current){
      const nearest=Math.round(rail.scrollLeft/rail.clientWidth)
      const next=nearest===index&&Math.abs(dx)>rail.clientWidth*.18?index+Math.sign(dx):nearest
      go(Math.min(count-1,Math.max(0,next)))
    }
  }
  function rail(large:boolean){
    return <div className="photo-rail" ref={large?viewer:card}
      onPointerDown={e=>{
        setEngaged(true)
        dragged.current=false
        if(count>1&&e.pointerType==='mouse'&&e.button===0){
          drag.current={start:e.clientX,left:e.currentTarget.scrollLeft}
          e.currentTarget.setPointerCapture(e.pointerId)
        }
      }}
      onPointerMove={e=>{
        const origin=drag.current
        if(!origin)return
        const dx=origin.start-e.clientX
        if(Math.abs(dx)<5&&!dragged.current)return
        dragged.current=true
        e.currentTarget.classList.add('dragging')
        e.currentTarget.scrollLeft=origin.left+dx
      }}
      onPointerUp={endDrag} onPointerCancel={endDrag}
      onWheel={()=>setEngaged(true)}
      onScroll={e=>{
        const el=e.currentTarget
        if(large===expanded&&!drag.current&&el.clientWidth){
          setEngaged(true)
          setPosition(Math.max(0,Math.min(count-1,Math.round(el.scrollLeft/el.clientWidth))))
        }
      }}
      role={large?undefined:'button'} tabIndex={large?-1:0}
      aria-label={large?undefined:'Enlarge photos of '+camp.name+', '+counter+', '+description}
      onKeyDown={e=>{
        if(!large&&(e.key==='Enter'||e.key===' ')){
          e.preventDefault()
          setExpanded(true)
        }
      }}
      onClick={()=>{
        if(!large&&!dragged.current)setExpanded(true)
        dragged.current=false
      }}>
      {items.map((p,i)=><div className="photo-slide" key={p.key} aria-hidden={i!==index}>
        {(i===index||large||engaged&&Math.abs(i-index)<=1)&&<img alt={p.caption} draggable={false}
          src={src(p)} loading={large||full||engaged?'eager':'lazy'} decoding={large?'sync':'async'}
          onError={()=>setFailed(keys=>keys.includes(p.key)?keys:[...keys,p.key])}/>}
      </div>)}
    </div>
  }
  const arrows=count>1&&<>
    <button className="gallery-arrow before" aria-label="Previous photo" onClick={()=>move(-1)}><ChevronLeft/></button>
    <button className="gallery-arrow after" aria-label="Next photo" onClick={()=>move(1)}><ChevronRight/></button>
  </>
  return <>
    <div className={'picture gallery'+(small?' gallery-small':'')} role="group" aria-label={camp.name+' photos'} onKeyDown={keys}>
      {rail(false)}
      {!small&&arrows}
      <div className="gallery-overlay" aria-hidden="true">
        {!small&&<span>{current.scope}{credit.dateLabel&&' · '+credit.dateLabel}</span>}
        {count>1&&<>
          {!small&&<span className={'gallery-dots'+(credit.dateLabel?' dated':'')}>{items.map(p=><i key={p.key} className={p.key===current.key?'active':''}/>)}</span>}
          <span className="gallery-count"><Images size={14}/>{counter}</span>
        </>}
      </div>
      <span className="sr-only" aria-live="polite">{counter} · {description}</span>
    </div>
    {expanded&&createPortal(<dialog className="photo-viewer" aria-label={'Photos of '+camp.name} ref={dialog}
      onCancel={e=>{e.preventDefault();setExpanded(false)}} onKeyDown={keys}>
      <div className="viewer-head">
        <strong>{camp.name}</strong><span>{counter}</span>
        <button aria-label="Close gallery" onClick={()=>setExpanded(false)}><X size={23}/></button>
      </div>
      <div className="viewer-frame"><span className="viewer-loading" aria-hidden="true">Loading photo…</span>{rail(true)}{arrows}</div>
      <div className="viewer-foot">
        <div aria-live="polite"><strong>{description}</strong></div>
        <div className="viewer-credit">Photo by <a href={credit.source} target="_blank" rel="noreferrer">{credit.artist}</a>
          {' · '}<a href={credit.licenseUrl} target="_blank" rel="noreferrer">{credit.license}</a> · Resized for CampScout</div>
        {count>1&&<div className="viewer-thumbs" ref={thumbs}>
          {items.map((p,i)=><button key={p.key} aria-label={'Show photo '+(i+1)+' of '+count+' · '+p.caption}
            aria-pressed={i===index} onClick={()=>go(i)}><img src={src(p)} alt="" draggable={false}/></button>)}
        </div>}
      </div>
    </dialog>,document.body)}
  </>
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
