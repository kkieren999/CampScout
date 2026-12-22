import assert from 'node:assert/strict'
import test from 'node:test'
import { addDays, assess, nights, quieter, today } from '../src/planning.ts'

const stats = {
  month_mean:[12,6,18,12,12,12,12,12,12,12,12,24],
  weekday_mean:[2,2,2,4,10,14,6],
  seasonal_index:[50,25,75,50,50,50,50,50,50,50,50,100],
}
const camp = {stats}

test('date arithmetic counts booked nights across leap days and year boundaries', () => {
  assert.equal(nights('2028-02-28','2028-03-01'),2)
  assert.equal(nights('2027-12-31','2028-01-02'),2)
  assert.equal(addDays('2027-12-31',1),'2028-01-01')
  assert.equal(addDays('2028-03-01',-1),'2028-02-29')
  for (const bad of ['','2027-02-29','2027-02-30','2027-13-01','2027-1-2','2027-01-01T12:00Z']) {
    assert.equal(nights(bad,'2028-01-02'),0)
    assert.equal(addDays(bad,1),'')
  }
  assert.equal(nights('2027-01-03','2027-01-03'),0)
  assert.equal(nights('2027-01-04','2027-01-03'),0)
  assert.equal(assess(camp,'','').monthMean,null)
})

test('the planner changes date at midnight in Brisbane', t => {
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2027-12-31T13:59:59Z')})
  assert.equal(today(),'2027-12-31')
  t.mock.timers.tick(1000)
  assert.equal(today(),'2028-01-01')
})

test('historical month and weekday means are independent and exclude checkout', () => {
  // Sat 30 Jan, Sun 31 Jan, Mon 1 Feb
  assert.deepEqual(assess(camp,'2027-01-30','2027-02-02'),{
    monthMean:10, weekdayMean:(14+6+2)/3, relative:42, reason:null
  })
  assert.equal(assess(camp,'2027-12-31','2028-01-02').monthMean,18)
  assert.equal(assess(camp,'2027-01-30','2027-02-01').monthMean,12)
  assert.equal(assess(camp,'2027-01-01','2027-01-09').weekdayMean,(40+10)/8)
})

test('insufficient or missing history never makes a stay appear quiet', () => {
  for (const entry of [
    null, {...stats,seasonal_index:null}, {...stats,month_mean:[6]},
    {...stats,month_mean:[6,0]}, {...stats,weekday_mean:[0,2,2,4,10,14,6]},
  ]) {
    const result = assess({stats:entry},'2027-02-01','2027-02-03')
    assert.ok(result.reason)
    assert.equal(result.monthMean,null)
    assert.equal(result.weekdayMean,null)
    assert.equal(result.relative,null)
    assert.equal(quieter({stats:entry},'2027-02-01','2027-02-03'),null)
  }
})

test('alternate dates choose the earliest lowest weekday average within a week', () => {
  assert.deepEqual(quieter(camp,'2027-01-01','2027-01-03'),{
    start:'2027-01-04',end:'2027-01-06',weekdayMean:2
  })
  assert.equal(quieter(camp,'2027-01-04','2027-01-06'),null)
  assert.equal(quieter(camp,'2027-01-01','2027-01-08'),null)
  assert.equal(quieter({stats:{...stats,weekday_mean:Array(7).fill(3)}},'2027-01-01','2027-01-03'),null)
})

test('alternate dates can check out on the first but never include nights in another month', () => {
  assert.deepEqual(quieter(camp,'2027-01-30','2027-01-31'),{
    start:'2027-01-31',end:'2027-02-01',weekdayMean:6
  })
  assert.equal(quieter(camp,'2027-01-30','2027-02-01'),null)
  assert.equal(quieter(camp,'2027-01-30','2027-02-03'),null)
})
