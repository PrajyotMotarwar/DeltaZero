import {useEffect,useRef,useState} from 'react'
import * as maplibre from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'

type Race={raceId:number,year:number,name:string,date:string,lat:number,lng:number}
type Track={properties:{Name:string},geometry:{coordinates:[number,number][]}}
type Sample={t:number,speed:number,rpm:number,gear:number,drs:number,throttle:number,brake:number,x:number,y:number}
type Replay={points:Sample[],season:number,event_name:string,session_type:string,driver_number:string,lap_number:string}
type Prediction={seconds:number,win_by_grid:number[],metrics:Record<string,number>}
function useArchive<T>(path:string):{data?:T,error?:string}{
 const [result,set]=useState<{path:string,data?:T,error?:string}>()
 useEffect(()=>{
  if(!path)return
  const controller=new AbortController()
  fetch('/api/v1/history/'+path,{signal:controller.signal}).then(async r=>{
   if(!r.ok)throw Error((await r.json()).detail || 'Archive unavailable')
   return r.json()
  }).then(data=>set({path,data})).catch(e=>{if(!controller.signal.aborted)set({path,error:String(e)})})
  return ()=>controller.abort()
 },[path])
 return result?.path===path?result:{}
}
const control='rounded border border-zinc-700 bg-zinc-900 px-3 py-2'
function Explorer(){
 const {data,error}=useArchive<Track[]>('tracks')
 const node=useRef<HTMLDivElement>(null)
 const [index,select]=useState(0)
 const [failed,fail]=useState(false)
 useEffect(()=>{
  if(!node.current||!data)return
  const points=data[index].geometry.coordinates
  const bounds=new maplibre.LngLatBounds()
  points.forEach(p=>bounds.extend(p))
  const map=new maplibre.Map({container:node.current,style:import.meta.env.VITE_MAP_STYLE_URL||'https://tiles.openfreemap.org/styles/liberty',bounds,fitBoundsOptions:{padding:45}})
  map.on('error',()=>fail(true))
  map.addControl(new maplibre.NavigationControl())
  map.on('load',()=>{
   map.addSource('track',{type:'geojson',data:{type:'LineString',coordinates:points}})
   map.addLayer({id:'course',source:'track',type:'line',paint:{'line-width':5,'line-color':'#ef3030'}})
  })
  return ()=>map.remove()
 },[data,index])
 return <section>{error||(!data?'Loading tracks…':<select className={control} aria-label="Circuit" onChange={e=>select(+e.target.value)}>{data.map((d,i)=><option key={i} value={i}>{d.properties.Name}</option>)}</select>)}
 <div className="my-3 h-[52vh]" ref={node}/>{failed&&'Some map resources failed to load. '}
 Approximate outlines © Tomislav Bacinger · OpenFreeMap · OpenMapTiles · © OpenStreetMap contributors</section>
}
function Player(){
 const {data,error}=useArchive<Replay>('replay')
 const [i,seek]=useState(0)
 const [playing,play]=useState(false)
 useEffect(()=>{
  if(!playing||!data)return
  const p=data.points
  if(i===p.length-1)return
  const id=setTimeout(()=>seek(i+1),1000*(p[i+1].t-p[i].t))
  return ()=>clearTimeout(id)
 },[playing,i,data])
 if(!data)return <p>{error||'Loading samples…'}</p>
 const p=data.points,s=p[i],end=p.length-1
 const xs=p.map(a=>a.x),ys=p.map(a=>-a.y)
 const x=Math.min(...xs),y=Math.min(...ys)
 return <section><h2>{data.season} {data.event_name} · {data.session_type} · #{data.driver_number} · Lap {data.lap_number}</h2>
 <p className="text-zinc-400">Supplied telemetry excerpt · archive (1).zip · local coordinates · source accuracy unverified</p>
 <svg className="h-[38vh] w-full" viewBox={[x-200,y-200,Math.max(...xs)-x+400,Math.max(...ys)-y+400].join(' ')}>
 {p.slice(1).map((a,j)=><line key={j} x1={p[j].x} y1={-p[j].y} x2={a.x} y2={-a.y} stroke={a.brake?'#ff3030':'#00d9ff'} strokeWidth="60"/>)}
 <circle cx={s.x} cy={-s.y} r="140" fill="white"/></svg>
 <button className={control} onClick={()=>{if(i===end)seek(0);play(i===end||!playing)}}>{i===end?'Replay':playing?'Pause':'Play'}</button>
 <input aria-label="Replay sample" className="w-2/3 mx-4" type="range" min="0" max={end} value={i} onChange={e=>seek(+e.target.value)}/>
 <p className="font-mono mt-3">{s.t}s · {s.speed} km/h · {s.rpm} RPM · Gear {s.gear} · Throttle {s.throttle}% · Brake {s.brake} (red) · DRS code {s.drs}</p></section>
}
function Models(){
 const [inputs,set]=useState([90,91,4])
 const {data,error}=useArchive<Prediction>('predict?previous='+inputs[0]+'&earlier='+inputs[1]+'&lap='+inputs[2])
 const m=data?.metrics
 return <section className="space-y-4">{['Last lap (s)','Prior lap (s)','Target lap'].map((l,i)=><label key={l}>{l} <input className={control+' w-24 mr-4'} type="number" value={inputs[i]} onChange={e=>set(inputs.map((v,j)=>j===i?+e.target.value:v))}/></label>)}
 {data&&m?<><h2 className="text-xl text-cyan-400">Experimental next lap · {data.seconds.toFixed(3)} s</h2>
 <p>Huber regression · MAE {m.mae.toFixed(2)} s vs repeating last lap {m.previous_lap_mae.toFixed(2)} s. Prefer the baseline. Interruptions can cause large errors.</p>
 <p>Win probability by starting slot · logistic regression using grid only · Brier {m.win_brier.toFixed(4)} vs uniform {m.uniform_brier.toFixed(4)}</p>
 <p>Training {m.train} · exploratory {m.evaluation} evaluation · {m.laps} laps / {m.races} races · dataset {m.version}</p>
 {data.win_by_grid.map((v,i)=><div key={i} className="font-mono">P{i+1} <meter min="0" max="1" value={v} className="w-1/2"/> {(100*v).toFixed(3)}%</div>)}</>:<p>{error||'Calculating…'}</p>}</section>
}
function Results(){
 const {data,error}=useArchive<Race[]>('calendar')
 const [year,setYear]=useState(0),[id,setId]=useState(0)
 const years=[...new Set(data?.map(r=>r.year))]
 const events=data?.filter(r=>r.year===(year||years[0]))
 const key=id||events?.[0]?.raceId
 const race=useArchive<{source:string,results:(string|number|null)[][]}>(key?'race/'+key:'')
 return <section>{error||(!data?'Loading seasons…':<>
 <select aria-label="Season" className={control} onChange={e=>{setYear(+e.target.value);setId(0)}}>{years.map(y=><option key={y}>{y}</option>)}</select>
 <select aria-label="Race" className={control} value={key} onChange={e=>setId(+e.target.value)}>{events?.map(r=><option key={r.raceId} value={r.raceId}>{r.date.slice(0,10)} · {r.name}</option>)}</select>
 {race.data?<><a className="px-4 text-cyan-400" download={'race-'+key+'.json'} href={'/api/v1/history/race/'+key}>Download JSON</a>
 <p className="my-4 text-zinc-400">{race.data.source} · Missing times shown as —</p>
 <table className="w-full text-left whitespace-nowrap"><thead><tr>{['Order','Driver','Constructor','Grid','Points','Best (s)','Median (s)'].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead>
 <tbody>{race.data.results.map((r,i)=><tr className="border-t border-zinc-800 hover:bg-zinc-800" key={i}>{r.map((v,j)=><td key={j} className="p-2">{v??'—'}</td>)}</tr>)}</tbody></table></>:<p>{race.error||'Loading race…'}</p>}</>)}</section>
}
export default function History(){
 const [tab,set]=useState(0)
 const Panel=[Results,Explorer,Player,Models][tab]
 return <main className="overflow-auto p-5 text-sm select-text"><div className="mx-auto max-w-6xl">
 <div className="flex gap-2 flex-wrap mb-6">{['Historical results','Circuit explorer','Telemetry replay','Prediction lab'].map((name,i)=><button key={name} aria-pressed={tab===i} className={tab===i?'rounded bg-red-600 px-3 py-2':control} onClick={()=>set(i)}>{name}</button>)}</div>
 <Panel/></div></main>
}
