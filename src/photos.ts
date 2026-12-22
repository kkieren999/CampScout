import type { Camp } from './data'
import { regions } from './data'
import credits from './credits.json'
export { credits }

const exact:Record<string,string> = {
  '158517':'CNP2', '159341':'CNP3', '159357':'CNP4', '160566':'CNP12', '167787':'WB26',
  '161937':'CHNP39', '154407':'LNP14', '157549':'BMNP6', '155726':'LM49',
  '156034':'MRNP1', '152719':'QDNP4', '156083':'ENP7', '159719':'HI31',
}
// Parks and regions are deliberately distinguished from the actual pitch.
const parks:[string,string][] = [
  ['Bunya Mountains','BMNP3 BMNP6'], ['Cape Hillsborough','CHNP11 CHNP36 CHNP39'],
  ['Conondale','CNP2 CNP3 CNP4'], ['Carnarvon Gorge','CaNP21 CNP12'],
  ['Eungella','ENP7'], ['Girraween','GNP5'], ['Hinchinbrook','HI31 HI41'],
  ["K'gari",'LM1 QK6 LM49'], ['Lamington','LNP14 LNP39 LNP7'],
  ['Main Range National Park','MRNP20'], ['Whitsunday Islands','WB26 WB33'],
  ['Wallaman Falls','WF3'], ['Mount Barney','MBNP4'], ['Springbrook','SNP36'],
  ['Cooloola','QGSNP16'], ["D'Aguilar",'QDNP4'], ['Bribie Island','QBI5'],
  ['Daintree','QDT16'], ['Moreton Island','QMI27'], ['Rinyirru','QRLNP3'],
]
const regional:Record<string,string> = {
  brisbane:'MBNP4 QBI5 MRNP20', 'sunshine-coast':'CNP2 CNP3 QGHMNP14 CNP4',
  capricorn:'CaNP21 CNP12','gold-coast':'LNP14 LNP39 LNP7 SNP36',townsville:'HI31 WF3 HI41',
  mackay:'CHNP11 CHNP39 ENP7 CHNP36', 'tropical-north-qld':'QDT16 QRLNP3',
  'southern-qld-country':'GNP5 BMNP3 BMNP6','fraser-coast':'QK6 LM1 LM49',
  whitsundays:'WB26 WB33',
}
export function photo(c:Camp) {
  const parkPhoto=parks.find(([park])=>c.park.includes(park))?.[1]
  const region=c.regions.find(r=>regional[r])
  const keys=(exact[c.id] || parkPhoto || (region && regional[region]))?.split(' ')
  const key=keys?.[Number(c.id)%keys.length] as keyof typeof credits | undefined
  const caption = !key ? 'Illustration' : parkPhoto || exact[c.id] ? 'Park view' : regions[region!]+' region'
  return {key,caption}
}
