import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import test from 'node:test'
import {credits,photos,shiftPhoto,matchesPhotos} from '../src/photos.ts'
import {join,select,initial} from '../src/data.ts'

const images=new URL('../public/images/',import.meta.url)
const data=JSON.parse(readFileSync(new URL('../public/data/campgrounds.geojson',import.meta.url),'utf8'))
const directory=join(data.features,{series:{}},{})
const sites=new Map(directory.map(c=>[c.id,c]))
const parks=new Set(directory.map(c=>c.park_id))

test('every photo has a local WebP, caption, credit, licence and valid location references',()=>{
  const originals=new Set()
  const files=readdirSync(images).filter(s=>s.endsWith('.webp')&&s!=='hero.webp')
  assert.deepEqual(files.sort(),Object.keys(credits).map(k=>k+'.webp').sort())
  for(const [key,c] of Object.entries(credits)){
    assert.match(key,/^[A-Za-z0-9_-]+$/)
    const bytes=readFileSync(new URL(key+'.webp',images))
    assert.equal(bytes.toString('ascii',0,4),'RIFF')
    assert.equal(bytes.toString('ascii',8,12),'WEBP')
    assert.equal(bytes.readUInt32LE(4)+8,bytes.length)
    assert.ok(c.artist.trim()&&c.title.trim()&&c.caption.trim(),key)
    assert.match(c.source,/^https:\/\//)
    assert.match(c.license,/^(CC BY(-SA)? [0-9.]+|CC0|Public domain)$/)
    assert.match(c.licenseUrl,/^https:\/\/creativecommons\.org\//)
    assert.ok(!originals.has(decodeURIComponent(c.source)),key)
    originals.add(decodeURIComponent(c.source))
    for(const id of [...c.campIds??[],...c.nearbyIds??[]])assert.ok(sites.has(id),key+' campground '+id)
    for(const park of c.parkIds??[])assert.ok(parks.has(park),key+' park '+park)
  }
})

test('galleries are unique and never pad a campground with regional imagery',()=>{
  for(const camp of directory){
    const list=photos(camp)
    assert.equal(list.length,new Set(list.map(p=>p.key)).size)
    for(const p of list){
      const c=credits[p.key]
      if(p.scope==='Campground')assert.ok(c.campIds.includes(camp.id))
      else if(p.scope==='Nearby')assert.ok(c.nearbyIds.includes(camp.id))
      else if(p.scope==='Park view')assert.ok(c.parkIds.includes(camp.park_id))
      else {assert.equal(p.scope,'Region view');assert.equal(list.length,1)}
      if(c.campIds)assert.ok(c.campIds.includes(camp.id))
    }
  }
})

test('a recorded campsite photo stays local even within the same park',()=>{
  const archer=sites.get('152719')
  const sibling=directory.find(c=>c.id!==archer.id&&c.park_id===archer.park_id)
  assert.equal(photos(archer)[0].scope,'Campground')
  assert.ok(photos(archer).some(p=>p.key==='QDNP4'))
  assert.ok(!photos(sibling).some(p=>p.key==='QDNP4'))
  const whitehaven=photos(sites.get('167787'))
  assert.ok(whitehaven.some(p=>p.scope==='Campground'&&p.caption.includes('2007')))
  assert.ok(whitehaven.some(p=>p.scope==='Nearby'))
  assert.deepEqual(photos({id:'99',park_id:'unlisted',regions:[]}),[])
})

test('photo filters compose with search and never count illustrations or single images as galleries',()=>{
  const galleries=select(directory,{...initial,photos:'gallery'})
  const exact=select(directory,{...initial,photos:'campground'})
  assert.ok(galleries.length>0&&exact.length>0)
  assert.ok(galleries.every(c=>photos(c).length>1))
  assert.ok(exact.every(c=>photos(c).some(p=>p.scope==='Campground')))
  const found=select(directory,{...initial,q:'Manna Gum',photos:'campground'})
  assert.deepEqual(found.map(c=>c.id),['156034'])
  for(const c of directory)assert.equal(matchesPhotos(c,'gallery'),photos(c).length>1)
})

test('navigation wraps at both ends and stays stable for empty and single galleries',()=>{
  assert.equal(shiftPhoto(3,1,4),0)
  assert.equal(shiftPhoto(0,-1,4),3)
  assert.equal(shiftPhoto(2,-1,4),1)
  assert.equal(shiftPhoto(0,1,1),0)
  assert.equal(shiftPhoto(0,1,0),0)
})

test('campground-only searches lead with a dated on-site shot, preserving the other slides',()=>{
  for(const c of select(directory,{...initial,photos:'campground'})){
    const list=photos(c,true)
    assert.equal(list[0].scope,'Campground')
    assert.deepEqual(new Set(list),new Set(photos(c)))
    for(const p of list.filter(p=>p.scope==='Campground')){
      assert.match(credits[p.key].dateLabel,/^\d{4}( upload)?$/)
    }
  }
})
