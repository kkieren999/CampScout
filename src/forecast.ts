import { addDays } from './planning.ts'

export type Day = {
  date:string
  code:number|null
  high:number|null
  low:number|null
  rainChance:number|null
  rainMm:number|null
  wind:number|null
}

const fields = {
  code:'weather_code',
  high:'temperature_2m_max',
  low:'temperature_2m_min',
  rainChance:'precipitation_probability_max',
  rainMm:'precipitation_sum',
  wind:'wind_speed_10m_max',
} as const

// The campground directory stores GeoJSON coordinates in longitude-first order.
export function forecastUrl([lng,lat]:[number,number]):string {
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lng)>180 || Math.abs(lat)>90) {
    throw new RangeError('Invalid campground coordinates')
  }
  const params = new URLSearchParams({
    latitude:String(lat),longitude:String(lng),timezone:'Australia/Brisbane',forecast_days:'14',
    daily:Object.values(fields).join(','),temperature_unit:'celsius',precipitation_unit:'mm',wind_speed_unit:'kmh',
  })
  return 'https://api.open-meteo.com/v1/forecast?'+params
}

function record(value:unknown):value is Record<string,unknown> {
  return typeof value==='object' && value!==null && !Array.isArray(value)
}

export function parseForecast(raw:unknown):Day[] {
  if (!record(raw) || raw.error || !record(raw.daily)) throw new Error('Forecast unavailable')
  const daily = raw.daily
  const dates = daily.time
  if (!Array.isArray(dates) || !dates.length) throw new Error('Missing forecast dates')
  const count = dates.length

  // Each column uses the same date index. Reject misalignment before pairing readings.
  function column(name:string,min=-Infinity,max=Infinity):(number|null)[] {
    const values = daily[name]
    if (!Array.isArray(values) || values.length!==count) throw new Error('Incomplete forecast')
    return values.map(value => {
      if (value===null) return null
      if (typeof value!=='number' || !Number.isFinite(value) || value<min || value>max) {
        throw new Error('Invalid forecast reading')
      }
      return value
    })
  }
  const code = column(fields.code,0,99)
  const high = column(fields.high)
  const low = column(fields.low)
  const rainChance = column(fields.rainChance,0,100)
  const rainMm = column(fields.rainMm,0)
  const wind = column(fields.wind,0)
  return dates.map((date,i) => {
    if (typeof date!=='string' || !addDays(date,0) || (i>0 && date<=dates[i-1])) {
      throw new Error('Invalid forecast dates')
    }
    if (code[i]!==null && !Number.isInteger(code[i])) throw new Error('Invalid weather code')
    return {date,code:code[i],high:high[i],low:low[i],rainChance:rainChance[i],rainMm:rainMm[i],wind:wind[i]}
  })
}

// Include travel home on checkout day. Never substitute a nearby date.
export function forecastWindow(days:Day[],start:string,end:string):Day[] {
  if (!addDays(start,0) || !addDays(end,0)) return []
  return days.filter(day => day.date>=start && day.date<=end)
}

// WMO weather codes for the most severe condition forecast for the day.
const conditions:Record<number,string> = {
  0:'Clear sky',1:'Mainly clear',2:'Partly cloudy',3:'Overcast',45:'Fog',48:'Rime fog',
  51:'Light drizzle',53:'Moderate drizzle',55:'Dense drizzle',
  56:'Light freezing drizzle',57:'Dense freezing drizzle',
  61:'Light rain',63:'Moderate rain',65:'Heavy rain',66:'Light freezing rain',67:'Heavy freezing rain',
  71:'Light snow',73:'Moderate snow',75:'Heavy snow',77:'Snow grains',
  80:'Light showers',81:'Moderate showers',82:'Violent showers',
  85:'Light snow showers',86:'Heavy snow showers',
  95:'Thunderstorm',96:'Thunderstorm with light hail',97:'Heavy thunderstorm',99:'Thunderstorm with heavy hail',
}

export function weatherName(code:number|null):string {
  return (code===null ? undefined : conditions[code]) ?? 'Conditions unavailable'
}
