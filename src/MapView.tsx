import {useEffect,useRef} from 'react'
import type {Camp} from './data'
import {createCampMap} from './map'
export default function MapView({camps,focus,open}:{camps:Camp[],focus:string,open:(id:string)=>void}) {
  const ref=useRef<HTMLDivElement>(null)
  const instance=useRef<ReturnType<typeof createCampMap>|null>(null)
  const callback=useRef(open)
  callback.current=open
  useEffect(()=>{
    instance.current=createCampMap(ref.current!,id=>callback.current(id))
    return ()=>instance.current?.destroy()
  },[])
  useEffect(()=>instance.current?.update(camps),[camps])
  useEffect(()=>{if(focus)instance.current?.focus(focus)},[focus,camps])
  return <div ref={ref} className="map-area"/>
}
