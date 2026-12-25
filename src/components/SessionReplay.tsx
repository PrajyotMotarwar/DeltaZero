import {useState,useEffect} from 'react'

type Sample={date:string,speed:number,rpm:number,n_gear:number,brake:number,throttle:number,drs:number}
type Location={date:string,x:number,y:number}
type Point=Sample&{x:number|null,y:number|null,time:number}

export default function SessionReplay(){
 const [key,session]=useState(9158),[driver,select]=useState(1)
 const [points,set]=useState<Point[]>([]),[status,say]=useState(''),[loading,wait]=useState(false)
 const [i,seek]=useState(0),[running,play]=useState(false)
 const [path,trace]=useState({d:'',box:'0 0 1 1'})
 async function load(){
  wait(true);play(false);set([]);seek(0);say('Loading OpenF1 samples…')
  async function get(name:string){
   const response=await fetch('/api/v1/openf1/'+name+'?session_key='+key+'&driver_number='+driver)
   const result=await response.json()
   if(!response.ok)throw Error(result.detail)
   return result.data
  }
  try{
   const samples:Sample[]=await get('car_data')
   await new Promise(resolve=>setTimeout(resolve,800))
   const locations:Location[]=await get('location')
   const valid=locations.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&(p.x||p.y)).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date))
   if(!samples.length||!valid.length)throw Error('No paired streams for this driver')
   samples.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date))
   let j=0
   const synced=samples.map(s=>{
    const time=Date.parse(s.date)
    while(j+1<valid.length&&Date.parse(valid[j+1].date)<=time)j++
    const p=valid[j],ok=time>=Date.parse(p.date)&&time-Date.parse(p.date)<=1000
    return {...s,time,x:ok?p.x:null,y:ok?-p.y:null}
   })
   const xs=valid.map(p=>p.x),ys=valid.map(p=>-p.y)
   const x=Math.min(...xs),y=Math.min(...ys)
   trace({d:valid.filter((_,idx)=>idx%4===0).map(p=>p.x+','+(-p.y)).join(' '),box:[x-300,y-300,Math.max(...xs)-x+600,Math.max(...ys)-y+600].join(' ')})
   set(synced);say('OpenF1 · session '+key+' · driver #'+driver+' · '+synced.length+' samples · local coordinates, position hidden across gaps over 1 s')
  }catch(e){say(String(e))}finally{wait(false)}
 }
 useEffect(()=>{
  if(!running||!points.length)return
  const start=performance.now(),origin=points[i].time
  let index=i
  const timer=setInterval(()=>{
   const t=origin+performance.now()-start
   while(index+1<points.length&&points[index+1].time<=t)index++
   seek(index)
   if(index===points.length-1)play(false)
  },60)
  return ()=>clearInterval(timer)
 },[running,points])
 const p=points[i]
 return <><label>Completed session key<input type="number" value={key} onChange={e=>session(+e.target.value)}/></label>
 <label>Driver number<input type="number" value={driver} onChange={e=>select(+e.target.value)}/></label>
 <button disabled={loading} onClick={load}>Load replay</button><p role="status">{status}</p>
 {p&&<><svg className="w-full h-[34vh]" viewBox={path.box}>
 <polyline points={path.d} fill="none" stroke="#667489" strokeWidth="90"/>
 {p.x!==null&&p.y!==null&&<circle cx={p.x} cy={p.y} r="235" fill={p.brake?'#ff3030':'#00d9ff'}/>}</svg>
 <button onClick={()=>{if(i===points.length-1)seek(0);play(!running)}}>{running?'Pause':'Play'}</button>
 <input className="w-2/3" type="range" min="0" max={points.length-1} aria-label="Session time" value={i} onChange={e=>{play(false);seek(+e.target.value)}}/>
 <p className="font-mono">{p.date} · {p.speed} km/h · {p.rpm} rpm · Gear {p.n_gear} · Throttle {p.throttle}% · Brake {p.brake} · DRS {p.drs}</p></>}</>
}
