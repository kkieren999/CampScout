import {useState} from 'react'
import {CarFront, Toilet, PawPrint, Waves, Caravan, ShowerHead, Flame, MapPin, SlidersHorizontal, CalendarDays, Search, X, Check, Tent} from 'lucide-react'
import {Choice,Dialog} from './common'
import {groups,months,regions,matches,type Camp,type Criteria} from './data'

type Change = (updates:Partial<Criteria>)=>void
type FilterProps = {criteria:Criteria, change:Change}
const quick = [['2WD access',CarFront], ['Toilets',Toilet], ['Campfires',Flame], ['Dog friendly',PawPrint], ['Swimming',Waves], ['Caravans',Caravan], ['Showers',ShowerHead], ['Tents',Tent]] as const
const options = Object.fromEntries([['any','Any month'], ...months.map((m,i)=>['m'+i,m])])
export function Region({criteria,change}:FilterProps){
  return <Choice label="Region" items={{'':'Queensland',...regions}} value={criteria.region} onChange={region=>change({region})}><MapPin size={19}/></Choice>
}
export function SearchBar({criteria,change,submit}:{submit:()=>void}&FilterProps) {
  return <form className="search" role="search" onSubmit={e=>{e.preventDefault();submit()}}>
    <div className="place"><MapPin size={22}/>
      <input type="text" aria-label="Park, campground or region" placeholder="Park, campground or region" autoComplete="off"
        value={criteria.q} onChange={e=>change({q:e.target.value})}/>
      {criteria.q && <button type="button" aria-label="Clear search" onClick={()=>change({q:''})}><X size={18}/></button>}
    </div>
    <Choice label="Travel month" items={options} value={criteria.month<0?'any':'m'+criteria.month}
      onChange={v=>change({month:v==='any'?-1:Number(v.slice(1))})}><CalendarDays size={20}/></Choice>
    <button className="primary" type="submit"><Search size={19}/>Search</button>
  </form>
}
function toggle(tags:string[],tag:string){
  return tags.includes(tag)?tags.filter(t=>t!==tag):[...tags,tag]
}
function FilterPanel({criteria,change,camps,close}:FilterProps&{camps:Camp[],close:()=>void}){
  const [draft,setDraft]=useState(criteria)
  const count=camps.filter(c=>matches(c,draft)).length
  const sections = [
    ['Access',Object.keys(groups).slice(0,5)],
    ['Camping style',Object.keys(groups).slice(5,9)],
    ['Facilities',Object.keys(groups).slice(9,13)],
    ['Activities and pets',Object.keys(groups).slice(13)]
  ] as const
  return <Dialog title="Filters" close={close}>
    <div className="inset filter-panel">
      <h2>Filters</h2>
      <h3>Region</h3><Region criteria={draft} change={c=>setDraft({...draft,...c})}/>
      {sections.map(([title,items])=><div key={title}>
        <h3>{title}</h3><div className="filter-choices">
          {items.map(t=><button key={t} className="chip" aria-pressed={draft.tags.includes(t)}
             onClick={()=>setDraft({...draft,tags:toggle(draft.tags,t)})}>{draft.tags.includes(t)&&<Check size={16}/>}{t}</button>)}
        </div>
      </div>)}
      <p className="muted">Results must match every selected filter. Check current conditions and rules with the park.</p>
    </div>
    <div className="panel-foot">
      <button className="under" onClick={()=>setDraft({...draft,region:'',tags:[]})}>Reset filters</button>
      <button className="primary" onClick={()=>{change(draft);close()}}>Show {count} {count===1?'result':'results'}</button>
    </div>
  </Dialog>
}
export function Filters({criteria,change,camps}:FilterProps &{camps:Camp[]}) {
  const [show,setShow]=useState(false)
  const n=criteria.tags.length+Number(!!criteria.region)
  return <div className="filter-row wrap">
    <button className="chip filter-button" onClick={()=>setShow(true)}><SlidersHorizontal size={18}/>Filters{n>0?' ('+n+')':''}</button>
    <div className="quick">
      {quick.map(([name,Icon])=><button key={name} className="chip" aria-pressed={criteria.tags.includes(name)}
        onClick={()=>change({tags:toggle(criteria.tags,name)})}><Icon size={19}/>{name}</button>)}
    </div>
    {show&&<FilterPanel {...{criteria,change,camps}} close={()=>setShow(false)}/>}
  </div>
}
