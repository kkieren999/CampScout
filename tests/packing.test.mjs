import assert from 'node:assert/strict'
import test from 'node:test'
import {starterItems} from '../src/packing.ts'

test('generic checklists start unchecked and edits are isolated between itineraries', () => {
  const list=starterItems([])
  assert.ok(list.length>0)
  assert.ok(list.every(item=>item.label && item.group && !item.packed))
  assert.equal(list.some(item=>item.group==='For this trip'), false)
  list[0].packed=true
  assert.equal(starterItems([])[0].packed,false)
})

test('starter items combine only relevant tags, once per trip, regardless of stop order', () => {
  const island={access:['access-boat'],facilities:['swimming','walking']}
  const forest={access:['access-walk-in'],facilities:['dogs','walking']}
  const combined=starterItems([island,forest,island])
  assert.deepEqual(combined,starterItems([forest,island]))
  const ids=combined.map(item=>item.id)
  assert.equal(new Set(ids).size,ids.length)
  assert.equal(ids.includes('bike'),false)
  for (const id of ['dry-bag','walking','swim','dog']) assert.ok(ids.includes(id))
})
