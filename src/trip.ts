import {addDays, nights} from './planning.ts'

export type Trip = {start:string,end:string,ids:string[]}

export function defaultTrip(now:string):Trip {
  const day = new Date(now+'T00:00:00Z').getUTCDay()
  const start = addDays(now,(5-day+7)%7)
  return {start,end:addDays(start,2),ids:[]}
}

function validDates(start:unknown,end:unknown) {
  if (typeof start!=='string' || typeof end!=='string') return false
  const count = nights(start,end)
  return count>=1 && count<=366
}

function campIds(values:unknown):string[] {
  const ids = new Set<string>()
  if (Array.isArray(values)) {
    for (const value of values) {
      if (typeof value==='string' && /^\d+$/.test(value)) ids.add(value)
      if (ids.size===3) break
    }
  }
  return [...ids]
}

export function parseTrip(params:URLSearchParams,fallback:Trip):Trip {
  if (!['start','end','camp'].some(key=>params.has(key))) return fallback
  const start = params.get('start') ?? ''
  const end = params.get('end') ?? ''
  // Shared links own their selection, even when the sender chose no sites.
  const ids = campIds(params.getAll('camp'))
  return validDates(start,end) ? {start,end,ids} : {...fallback,ids}
}

export function writeTrip(params:URLSearchParams,trip:Trip):void {
  params.delete('start')
  params.delete('end')
  params.delete('camp')
  if (validDates(trip.start,trip.end)) {
    params.set('start',trip.start)
    params.set('end',trip.end)
  }
  for (const id of campIds(trip.ids)) params.append('camp',id)
}

export function readTrip(raw:string|null,now:string):Trip {
  const fallback = defaultTrip(now)
  if (!raw) return fallback
  try {
    const saved = JSON.parse(raw)
    const ids = campIds(saved?.ids)
    if (validDates(saved?.start,saved?.end) && saved.start>=now) {
      return {start:saved.start,end:saved.end,ids}
    }
    return {...fallback,ids}
  } catch {
    return fallback
  }
}
