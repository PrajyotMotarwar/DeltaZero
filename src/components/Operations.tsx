import {useEffect,useRef,useState} from 'react'

import SessionReplay from './SessionReplay'
type Row=Record<string,unknown>
const base='/api/v1/'
async function request(path:string,init?:RequestInit){
 const res=await fetch(base+path,init)
 const data=await res.json()
 if(!res.ok)throw Error(typeof data.detail==='string'?data.detail:JSON.stringify(data.detail))
 return data
}
function Table({rows}:{rows:Row[]}){
 const [filter,set]=useState('')
 const keys=Array.from(new Set(rows.slice(0,20).flatMap(Object.keys)))
 const filtered=rows.filter(r=>!filter||JSON.stringify(r).toLowerCase().includes(filter.toLowerCase()))
 function download(format:'json'|'csv'){
  function cell(x:unknown){
   const s=typeof x==='object'?JSON.stringify(x):String(x??'')
   return '"'+(/^[=+@\-\t\r]/.test(s)?"'":"")+s.replaceAll('"','""')+'"'
  }
  const body=format==='json'?JSON.stringify(filtered,null,2):[keys.map(cell).join(','),...filtered.map(r=>keys.map(k=>cell(r[k])).join(','))].join('\r\n')
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([body],{type:format==='csv'?'text/csv':'application/json'}))
  a.download='deltazero-report.'+format
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
 }
 return <><button onClick={()=>download('csv')}>CSV</button><button onClick={()=>download('json')}>JSON</button><button onClick={()=>window.print()}>Print / PDF</button><p>{filtered.length} rows · showing up to 200</p><input placeholder="Filter rows" aria-label="Filter rows" value={filter} onChange={e=>set(e.target.value)}/>
 <div className="overflow-auto max-h-[52vh]"><table className="text-left whitespace-nowrap"><thead className="sticky top-0 bg-zinc-800"><tr>{keys.map(k=><th key={k}>{k.replaceAll('_',' ')}</th>)}</tr></thead>
 <tbody>{filtered.slice(0,200).map((row,i)=><tr key={i}>{keys.map(k=><td key={k}>{row[k]==null?'—':typeof row[k]==='object'?JSON.stringify(row[k]):String(row[k])}</td>)}</tr>)}</tbody></table></div></>
}
function displayRows(response:Row):Row[]{
 if(Array.isArray(response.data))return response.data
 const d=response.data as Row
 if(d.hourly){
  const hourly=d.hourly as Record<string,unknown[]>, units=d.hourly_units as Record<string,string>
  return hourly.time.map((_,i)=>Object.fromEntries(Object.entries(hourly).map(([k,v])=>[k+' '+(units[k]||''),v[i]])))
 }
 const table=Object.values(d.MRData as Row).find(x=>typeof x==='object') as Row
 const rows=Object.values(table||{}).find(Array.isArray) as Row[]|undefined
 return (rows||[]).flatMap(row=>{
  const list=Object.values(row).find(Array.isArray)
  return list?list.map(item=>({round:row.round,...item})):[row]
 })
}
const choices=[
 'sessions meetings drivers weather laps stints pit position intervals overtakes session_result race_control team_radio starting_grid car_data location',
 'results races drivers constructors circuits driverstandings constructorstandings qualifying laps pitstops',
 'historical forecast'
]
function Sources(){
 const [provider,pick]=useState(0),[resource,choose]=useState('sessions')
 const [year,season]=useState(2024),[session,key]=useState(9158),[driver,number]=useState(''),[round,setRound]=useState(1)
 const [lat,latitude]=useState(45.62),[lng,longitude]=useState(9.28),[date,day]=useState('2024-09-01')
 const [result,set]=useState<Row>(),[message,say]=useState(''),[busy,wait]=useState(false)
 const [sessions,save]=useState<Row[]>([])
 async function load(){
  wait(true);say('Loading…');set(undefined)
  try{
   const path=['openf1/'+resource+'?year='+year+'&session_key='+session+(driver?'&driver_number='+driver:''),
   'jolpica/'+year+'/'+resource+(round?'?round_no='+round:''),
   'weather?lat='+lat+'&lng='+lng+(resource==='historical'?'&day='+date:'')][provider]
   const r=await request(path)
   if(resource==='sessions'){save(r.data);if(r.data.length)key(r.data[0].session_key)}
   set(r);say([r.source,resource,r.mode,r.fetched,'cache '+r.cache].filter(Boolean).join(' · '))
  }catch(e){say(String(e))}finally{wait(false)}
 }
 return <><fieldset disabled={busy} className="flex flex-wrap items-end gap-3">
 <label>Source<select value={provider} onChange={e=>{pick(+e.target.value);choose(choices[+e.target.value].split(' ')[0]);set(undefined);say('')}}>{['OpenF1','Jolpica','Open-Meteo'].map((x,i)=><option key={x} value={i}>{x}</option>)}</select></label>
 <label>Dataset<select value={resource} onChange={e=>choose(e.target.value)}>{choices[provider].split(' ').map(x=><option key={x}>{x}</option>)}</select></label>
 {provider!==2?<label>Season<input type="number" value={year} onChange={e=>season(+e.target.value)}/></label>:<>
 <label>Latitude<input type="number" value={lat} onChange={e=>latitude(+e.target.value)}/></label>
 <label>Longitude<input type="number" value={lng} onChange={e=>longitude(+e.target.value)}/></label>
 {resource==='historical'&&<label>Day UTC<input type="date" value={date} onChange={e=>day(e.target.value)}/></label>}</>}
 {provider===0&&!['sessions','meetings'].includes(resource)&&<>
 <label>Session key<input type="number" list="events" value={session} onChange={e=>key(+e.target.value)}/></label>
 <datalist id="events">{sessions.map(s=><option key={String(s.session_key)} value={Number(s.session_key)}>{String(s.location)+' '+s.session_name}</option>)}</datalist>
 <label>Driver # (optional)<input type="number" value={driver} onChange={e=>number(e.target.value)}/></label></>}
 {provider===1&&<label>Round (0 for season)<input type="number" value={round} onChange={e=>setRound(+e.target.value)}/></label>}
 <button onClick={load}>Fetch data</button></fieldset>
 <p className="text-zinc-400">{provider===2?'Hourly UTC · Air temperature only. Select OpenF1 weather for measured track temperatures.':provider===0?'Load sessions first to populate completed event keys. Car data and location require a driver number.':'Up to 100 provider records per request.'}</p>
 <p role="status">{message}</p>{result&&<Table rows={displayRows(result)}/>}</>
}
type Job={id:string,state:string,progress:number,result:Row[]|null,scenario:{plans:Row[],seed:number,runs:number}}
function Strategies(){
 const [form,set]=useState({laps:53,runs:1000,seed:42,pace:85,pit_loss:22,rain:.15,safety_car:.35,fuel:95})
 const [plans,edit]=useState('medium 21 hard\nsoft 12 medium 32 hard')
 const [job,update]=useState<Job>(),[error,say]=useState(''),[busy,wait]=useState(false)
 const id=job?.id
 useEffect(()=>{
  if(!id||!['queued','running'].includes(job.state))return
  let active=true
  const timer=setTimeout(()=>request('simulations/'+id).then(r=>{if(active)update(r)}).catch(e=>say(String(e))),600)
  return ()=>{active=false;clearTimeout(timer)}
 },[id,job])
 async function run(){
  wait(true);say('')
  try{
   const body=JSON.stringify({...form,plans:plans.trim().split('\n').map(line=>{
    const parts=line.trim().toLowerCase().split(/\s+/)
    return {stops:parts.filter((_,i)=>i%2).map(Number),compounds:parts.filter((_,i)=>!(i%2))}
   })})
   const created=await request('simulations',{method:'POST',headers:{'Content-Type':'application/json'},body})
   update(await request('simulations/'+created.id))
  }catch(e){say(String(e))}finally{wait(false)}
 }
 const running=job&&['queued','running'].includes(job.state)
 return <><p>Simulated race · paired trials with shared weather, pit delays, wear and safety cars. Fastest share compares only these plans.</p>
 <div className="flex flex-wrap gap-3">{Object.entries(form).map(([k,v],i)=><label key={k}>{['Laps','Trials','Seed','Pace (s)','Pit loss (s)','Rain (0–1)','Safety car (0–1)','Fuel (kg)'][i]}<input type="number" step="any" value={v} onChange={e=>set({...form,[k]:+e.target.value})}/></label>)}</div>
 <label>One strategy per line · alternate compound and stop lap<textarea className="w-full font-mono" rows={4} value={plans} onChange={e=>edit(e.target.value)}/></label>
 <button disabled={busy||running} onClick={run}>Compare plans</button>
 {running&&<button onClick={()=>request('simulations/'+id,{method:'DELETE'}).then(update).catch(e=>say(String(e)))}>Cancel</button>}
 <p role="status">{error||job?.state}</p>{job&&<progress max="100" value={job.progress}/>}
 {job?.result&&<Table rows={job.result.map((r,i)=>({source:'Monte Carlo simulation',seed:job.scenario.seed,trials:job.scenario.runs,...job.scenario.plans[i],...Object.fromEntries(Object.entries(r).map(([k,v])=>[k,Number(v).toFixed(3)]))}))}/>}</>
}
function Library(){
 const file=useRef<HTMLInputElement>(null)
 const [year,set]=useState(''),[q,ask]=useState(''),[results,show]=useState<Row[]>([]),[message,say]=useState('')
 const [semantic,toggle]=useState(false)
 async function act(upload:boolean){
  say('Working…');show([])
  try{
   const data=new FormData()
   if(upload&&file.current?.files?.[0])data.append('file',file.current.files[0])
   const response=await request('knowledge?semantic='+semantic+(year?'&year='+year:'')+'&q='+encodeURIComponent(q),upload?{method:'POST',body:data}:undefined)
   if(upload)say(response.duplicate?'Already indexed':response.chunks+' passages indexed')
   else {show(response);say(response.length+' excerpts · verify original text and edition')}
  }catch(e){say(String(e))}
 }
 return <><div className="flex flex-wrap items-end gap-3"><label>Regulation year<input type="number" value={year} onChange={e=>set(e.target.value)}/></label>
 <label>Semantic · PostgreSQL<input type="checkbox" checked={semantic} onChange={e=>toggle(e.target.checked)}/></label>
 <input type="file" aria-label="Authorized document" ref={file} accept=".txt,.pdf,.csv,.md"/><button onClick={()=>act(true)}>Index document</button></div>
 <input aria-label="Search documents" placeholder="Search authorized sources" value={q} onChange={e=>ask(e.target.value)}/><button onClick={()=>act(false)}>Search</button>
 <p role="status">{message}</p>{results.map(r=><article className="border-l-2 border-cyan-500 pl-4" key={String(r.id)}><strong>{String(r.name)} · p. {Number(r.page)}</strong><p>{String(r.excerpt)}</p></article>)}</>
}
function Performance(){
 const [task,choose]=useState('season')
 const [year,select]=useState(2024)
 const [rows,show]=useState<Row[]>([])
 const [message,say]=useState('')
 useEffect(()=>{
  let mounted=true
  show([]);say('Loading…')
  request('analytics/'+(task==='season'?'season/'+year:'performance/'+task)).then(r=>{
   if(!mounted)return
   show(task==='season'?r:r.rows)
   say(task==='season'?'Historical race entries by driver and constructor · excludes sprint points and championship adjustments':
    '2024 walk-forward evaluation · '+r.count+' entries · mean absolute error '+r.mae.toFixed(3)+' vs '+r.baseline+' '+r.baseline_mae.toFixed(3)+(r.mae>=r.baseline_mae?' · Prefer baseline.':''))
  }).catch(e=>{if(mounted)say(String(e))})
  return ()=>{mounted=false}
 },[year,task])
 return <><select aria-label="Performance analysis" value={task} onChange={e=>choose(e.target.value)}>
 <option value="season">Driver and constructor results</option><option value="finish">Finishing order</option><option value="pace">Median lap time (s)</option><option value="pit">Median pit duration (s)</option></select>
 {task==='season'?<select aria-label="Year" value={year} onChange={e=>select(+e.target.value)}>{Array.from({length:75},(_,i)=><option key={i}>{2024-i}</option>)}</select>:<p>Historical backtest · random forest fitted through 2023. Only prior event form and starting grid. Records with missing history excluded. Pit times include long interruptions.</p>}
 <p>{message}</p>{rows.length>0&&<Table key={task} rows={rows}/>}</>
}
export default function Operations(){
 const [tab,select]=useState(0)
 return <main className="ops overflow-auto p-5 select-text text-sm"><div className="max-w-6xl mx-auto space-y-5">
 <div>{['Race data & weather','Monte Carlo','Knowledge base','Performance','Session replay'].map((name,i)=><button key={i} aria-pressed={tab===i} onClick={()=>select(i)}>{name}</button>)}</div>
 {[Sources,Strategies,Library,Performance,SessionReplay].map((Panel,i)=><div className="space-y-4" key={i} hidden={tab!==i}><Panel/></div>)}
 </div></main>
}
