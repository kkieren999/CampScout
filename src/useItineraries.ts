import {useEffect, useState} from 'react'
import {getItineraries,prefix,decodeItinerary,type Itinerary} from './itineraries'

export function useItineraries(){
  const [entries,setEntries]=useState<Itinerary[]>([])
  const [temporary,setTemporary]=useState(false)
  useEffect(()=>{
    try{setEntries(getItineraries(localStorage))}catch{setTemporary(true)}
    function onStorage(e:StorageEvent){
      if(!e.key){setEntries([]);return}
      if(!e.key.startsWith(prefix))return
      const item=decodeItinerary(e.newValue)
      setEntries(previous=>{
        const rest=previous.filter(x=>prefix+x.id!==e.key)
        return item && prefix+item.id===e.key?[item,...rest]:rest
      })
    }
    window.addEventListener('storage',onStorage)
    return ()=>window.removeEventListener('storage',onStorage)
  },[])
  function save(item:Itinerary){
    setEntries(previous=>[item,...previous.filter(t=>t.id!==item.id)])
    try{localStorage.setItem(prefix+item.id,JSON.stringify(item))}catch{setTemporary(true)}
  }
  function remove(id:string){
    try{localStorage.removeItem(prefix+id)}
    catch{setTemporary(true);return false}
    setEntries(previous=>previous.filter(t=>t.id!==id))
    return true
  }
  return {entries,temporary,save,remove}
}
