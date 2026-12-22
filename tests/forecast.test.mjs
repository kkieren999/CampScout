import assert from 'node:assert/strict'
import test from 'node:test'
import { forecastUrl, forecastWindow, parseForecast, weatherName } from '../src/forecast.ts'

const daily = {
  time:['2028-02-28','2028-02-29','2028-03-01'],
  weather_code:[0,null,95],
  temperature_2m_max:[19.3,null,26],
  temperature_2m_min:[-1,null,14.5],
  precipitation_probability_max:[0,null,100],
  precipitation_sum:[0,null,11.5],
  wind_speed_10m_max:[0,null,39],
}

test('the request uses the campground position, Brisbane calendar days and metric units', () => {
  const url = new URL(forecastUrl([152.543654,-25.437058]))
  assert.equal(url.origin+url.pathname,'https://api.open-meteo.com/v1/forecast')
  assert.deepEqual(Object.fromEntries(url.searchParams),{
    latitude:'-25.437058',longitude:'152.543654',timezone:'Australia/Brisbane',forecast_days:'14',
    daily:Object.keys(daily).slice(1).join(','),temperature_unit:'celsius',wind_speed_unit:'kmh',precipitation_unit:'mm',
  })
  for (const coords of [[-25,152],[NaN,0],[181,0],[0,-91]]) {
    assert.throws(() => forecastUrl(coords),RangeError)
  }
})

test('forecast readings preserve missing values, genuine zeros and decimal precision', () => {
  assert.deepEqual(parseForecast({daily}),[
    {date:'2028-02-28',code:0,high:19.3,low:-1,rainChance:0,rainMm:0,wind:0},
    {date:'2028-02-29',code:null,high:null,low:null,rainChance:null,rainMm:null,wind:null},
    {date:'2028-03-01',code:95,high:26,low:14.5,rainChance:100,rainMm:11.5,wind:39},
  ])
})

test('API errors, missing or misaligned columns and invalid readings are rejected', () => {
  for (const raw of [null,[],{},{error:true,daily},{daily:{time:[]}}]) {
    assert.throws(() => parseForecast(raw))
  }
  for (const invalid of [
    {weather_code:undefined},{weather_code:[0,1]},{weather_code:[0,1.1,3]},
    {temperature_2m_max:['23',12,14]},{temperature_2m_min:[NaN,0,12]},
    {precipitation_probability_max:[-1,0,0]},{precipitation_probability_max:[101,1,1]},
    {precipitation_sum:[1,0,-1]},{wind_speed_10m_max:[1,Infinity,0]},
  ]) assert.throws(() => parseForecast({daily:{...daily,...invalid}}))
})

test('dates must be unambiguous valid calendar dates in ascending order', () => {
  for (const date of [null,'','2028-2-29','2028-02-30','2028-02-28','2028-02-27','2028-02-29T12:00Z']) {
    const time = ['2028-02-28',date,'2028-03-01']
    assert.throws(() => parseForecast({daily:{...daily,time}}))
  }
})

test('trip dates include checkout, clipping to available days across the month boundary', () => {
  const days = parseForecast({daily})
  assert.deepEqual(forecastWindow(days,'2028-02-29','2028-03-01'),days.slice(1))
  assert.deepEqual(forecastWindow(days,'2028-02-26','2028-02-29'),days.slice(0,2))
  assert.deepEqual(forecastWindow(days,'2028-03-01','2028-03-10'),days.slice(2))
  assert.deepEqual(forecastWindow(days,'2028-03-02','2028-03-10'),[])
  assert.deepEqual(forecastWindow(days,'2028-03-01','2028-02-28'),[])
  assert.deepEqual(forecastWindow(days,'','2028-03-01'),[])
  assert.deepEqual(forecastWindow(days,'2028-02-28','2028-02-30'),[])
})

test('weather labels distinguish clear skies, rain and thunder from unknown conditions', () => {
  assert.equal(weatherName(0),'Clear sky')
  assert.equal(weatherName(65),'Heavy rain')
  assert.equal(weatherName(97),'Heavy thunderstorm')
  assert.match(weatherName(99),/hail/)
  for (const code of [null,4,999]) assert.equal(weatherName(code),'Conditions unavailable')
})
