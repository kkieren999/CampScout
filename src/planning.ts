import type { Camp } from './data'

const day = 86_400_000
// The values describe local calendar dates. UTC avoids DST and browser zone shifts.
function timestamp(value:string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN
  const t = Date.parse(value+'T00:00:00Z')
  return Number.isFinite(t) && new Date(t).toISOString().startsWith(value) ? t : NaN
}

export function nights(start:string,end:string):number {
  const length = (timestamp(end)-timestamp(start))/day
  return length>0 ? length : 0
}

export function addDays(date:string,n:number):string {
  const shifted = new Date(timestamp(date)+n*day)
  if (!Number.isInteger(n) || !(shifted.getUTCFullYear()>=0 && shifted.getUTCFullYear()<=9999)) return ''
  return shifted.toISOString().slice(0,10)
}

export function today():string {
  return new Intl.DateTimeFormat('sv-SE',{
    timeZone:'Australia/Brisbane', year:'numeric', month:'2-digit', day:'2-digit'
  }).format(new Date())
}

export type TripStats = {
  monthMean:number|null
  weekdayMean:number|null
  relative:number|null
  reason:string|null
}

function unavailable(reason:string):TripStats {
  return {monthMean:null,weekdayMean:null,relative:null,reason}
}

// Month and weekday means come from separate historical totals. Keep them
// independent, since these reports cannot tell us the average for a July Friday.
export function assess(camp:Camp,start:string,end:string):TripStats {
  const count = nights(start,end)
  if (!count) return unavailable('Choose a valid arrival and a later departure.')
  const stats = camp.stats
  if (!stats) return unavailable('No matched booking history.')
  if (!stats.seasonal_index) return unavailable('Limited booking history.')

  const first = timestamp(start)
  const checkout = timestamp(end)
  let monthTotal = 0
  for (let t=first; t<checkout;) {
    const date = new Date(t)
    const month = date.getUTCMonth()
    const mean = stats.month_mean[month]
    if (!Number.isFinite(mean) || mean<=0) return unavailable('No bookings recorded for a selected month.')
    const next = Math.min(checkout,date.setUTCMonth(month+1,1))
    monthTotal += mean*((next-t)/day)
    t = next
  }

  // Monday is the first entry in QPWS aggregates. Count full weeks once,
  // then weight the remaining days in a consistent order to preserve ties.
  const firstWeekday = (new Date(first).getUTCDay()+6)%7
  let weekdayTotal = 0
  for (let i=0; i<7; i++) {
    const weight = Math.floor(count/7)+Number((i-firstWeekday+7)%7 < count%7)
    if (!weight) continue
    const mean = stats.weekday_mean[i]
    if (!Number.isFinite(mean) || mean<=0) return unavailable('No bookings recorded for a selected weekday.')
    weekdayTotal += weight*mean
  }
  const monthMean = monthTotal/count
  const peak = Math.max(...stats.month_mean.filter(Number.isFinite))
  return {monthMean,weekdayMean:weekdayTotal/count,relative:Math.round(100*monthMean/peak),reason:null}
}

type Alternative = {start:string,end:string,weekdayMean:number}
export function quieter(camp:Camp,start:string,end:string):Alternative|null {
  const current = assess(camp,start,end).weekdayMean
  if (current===null) return null
  let best:Alternative|null = null
  for (let shift=1; shift<=7; shift++) {
    // The final night (not checkout day) must still be in the arrival month.
    if (addDays(end,shift-1).slice(0,7)!==start.slice(0,7)) break
    const arrival = addDays(start,shift)
    const departure = addDays(end,shift)
    const mean = assess(camp,arrival,departure).weekdayMean
    if (mean!==null && mean < (best?.weekdayMean ?? current)-1e-10) {
      best = {start:arrival,end:departure,weekdayMean:mean}
    }
  }
  return best
}
