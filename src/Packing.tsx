import {useRef, useState} from 'react'
import {Backpack, Check, Pencil, Plus, RotateCcw, X} from 'lucide-react'
import type {Camp} from './data'
import {starterItems, type Item} from './packing.ts'
import './packing.css'

type Props = {items:Item[], onChange:(items:Item[])=>void, camps?:readonly Camp[]}

export default function Packing({items,onChange,camps=[]}:Props) {
  const [label,setLabel]=useState('')
  const [edit,setEdit]=useState<Item>()
  const [undo,setUndo]=useState<{items:Item[],message:string}>()
  const input=useRef<HTMLInputElement>(null)
  const count=items.filter(item=>item.packed).length
  const sections=new Set(items.map(item=>item.group))

  function update(next:Item[],message?:string) {
    setUndo(message?{items,message}:undefined)
    setEdit(undefined)
    onChange(next)
  }
  function addItem() {
    if (!label.trim()) return
    const item={id:'custom-'+crypto.randomUUID(),label:label.trim(),group:'Your items',packed:false}
    update([item,...items])
    setLabel('')
    input.current?.focus()
  }

  return <section className="packing" aria-label="Packing list">
    <div className="packing-heading">
      <h2><Backpack size={23}/>Packing list</h2>
      <span role="status">{items.length&&count===items.length?'All packed':count+' of '+items.length+' packed'}</span>
    </div>
    <progress aria-label="Packing progress" max={items.length||1} value={count}/>
    <form className="packing-new" onSubmit={e=>{e.preventDefault();addItem()}}>
      <input ref={input} aria-label="New packing item" maxLength={100} placeholder="Add an item" value={label}
        onChange={e=>setLabel(e.target.value)}/>
      <button className="primary" disabled={!label.trim()}><Plus size={17}/>Add</button>
    </form>
    {[...sections].map(group=>{
      const rows=items.filter(item=>item.group===group)
      return <div key={group} className="packing-section">
        <h3>{group}<span>{rows.filter(item=>item.packed).length} / {rows.length}</span></h3>
        {rows.map(item=>edit?.id===item.id?
          <form className="packing-row" key={item.id} onSubmit={e=>{
            e.preventDefault()
            if(edit.label.trim())update(items.map(i=>i.id===item.id?{...i,label:edit.label.trim()}:i))
          }}>
            <input aria-label="Item name" autoFocus maxLength={100} value={edit.label} onChange={e=>setEdit({...edit,label:e.target.value})}
              onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();setEdit(undefined)}}}/>
            <button aria-label="Save item" disabled={!edit.label.trim()}><Check size={19}/></button>
            <button aria-label="Cancel edit" type="button" onClick={()=>setEdit(undefined)}><X size={18}/></button>
          </form>:
          <div className="packing-row" key={item.id}>
            <label>
              <input type="checkbox" checked={item.packed} onChange={()=>update(items.map(i=>
                i.id===item.id?{...i,packed:!i.packed}:i))}/>
              <span>{item.label}</span>
            </label>
            <button aria-label={'Edit '+item.label} title="Edit item" onClick={()=>setEdit(item)}><Pencil size={15}/></button>
            <button aria-label={'Remove '+item.label} title="Remove item"
              onClick={()=>update(items.filter(i=>i.id!==item.id),'Item removed.')}><X size={18}/></button>
          </div>
        )}
      </div>
    })}
    {items.length===0?<button className="outline" onClick={()=>update(starterItems(camps))}>Restore starter list</button>:
      <div className="packing-footer">
        <button disabled={!count} onClick={()=>update(items.map(item=>({...item,packed:false})),'Checks cleared.')}>
          <RotateCcw size={16}/>Reset checks
        </button>
      </div>}
    {undo&&<div className="packing-feedback">
      <span role="status">{undo.message}</span>
      <button className="under" onClick={()=>update(undo.items)}>Undo</button>
    </div>}
  </section>
}
