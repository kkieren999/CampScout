import type { Camp } from './data'
import { nights } from './planning.ts'

type CalendarTrip = {
  id:string
  name:string
  stops:readonly {campId:string,start:string,end:string}[]
}
const utf8 = new TextEncoder()
const checkoutDate = new Intl.DateTimeFormat('en-AU',{
  weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'
})

function calendarText(input:string) {
  return input.replace(/[\\;,]/g,'\\$&')
    .replace(/\r\n?|\n|\u2028|\u2029/g,'\\n')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g,' ')
}

// RFC 5545 limits physical lines to 75 octets including continuation spaces.
function fold(line:string) {
  let result = ''
  let bytes = 0
  for (const character of line) {
    const size = utf8.encode(character).length
    if (bytes + size > 75) {
      result += '\r\n '
      bytes = 1
    }
    result += character
    bytes += size
  }
  return result
}

function parkUrl(camp?:Camp) {
  if (camp?.url.startsWith('https://parks.qld.gov.au/') && !/\s/.test(camp.url)) {
    return camp.url
  }
  return 'https://parks.qld.gov.au/camping'
}

export function calendarFilename(name:string):string {
  const title = name.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-')
  const slug = Array.from(title).slice(0,48).join('').replace(/^-|-$/g,'')
  return 'campscout-'+(slug||'trip')+'.ics'
}

export function makeCalendar(trip:CalendarTrip,camps:readonly Camp[],now:Date=new Date()):string {
  if (!trip.id || !trip.stops.length) throw new Error('Save at least one campground before exporting.')
  const stamp = now.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z')
  const key = Array.from(utf8.encode(trip.id),b=>b.toString(16).padStart(2,'0')).join('')
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//CampScout//Trip planner//EN']
  const stops = [...trip.stops].sort((a,b)=>a.start.localeCompare(b.start))
  stops.forEach(({campId,start,end},index)=>{
    if (!nights(start,end)) throw new Error('Check the arrival and departure dates before exporting.')
    const camp = camps.find(c=>c.id===campId)
    const place = camp?.name ?? 'Campground '+campId
    const location = [place,camp?.park,'Queensland','Australia'].filter(Boolean).join(', ')
    const url = parkUrl(camp)
    const description = [
      'Check out on '+checkoutDate.format(new Date(end+'T00:00:00Z'))+'.',
      'Planning only. Confirm your reservation with the park.',
      url
    ].join('\n')
    // Keep the same UID when the traveller renames a trip or moves its dates.
    lines.push(
      'BEGIN:VEVENT',
      'UID:'+key+'-'+(index+1)+'@campscout',
      'DTSTAMP:'+stamp,
      'DTSTART;VALUE=DATE:'+start.replaceAll('-',''),
      'DTEND;VALUE=DATE:'+end.replaceAll('-',''),
      'SUMMARY:'+calendarText(trip.name+' – '+place),
      'LOCATION:'+calendarText(location),
      'DESCRIPTION:'+calendarText(description),
      'URL:'+url,
      'END:VEVENT'
    )
  })
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n')+'\r\n'
}
