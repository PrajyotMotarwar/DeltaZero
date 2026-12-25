import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Literal

import numpy as np
from celery import Celery
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import Column, String, JSON, Integer, update

from .core.db import Base, SessionLocal

router = APIRouter(prefix="/api/v1/simulations")
pool = ThreadPoolExecutor(max_workers=2)
worker = Celery("deltazero", broker=os.getenv("CELERY_BROKER_URL","redis://localhost:6379/1"),
                backend=os.getenv("CELERY_RESULT_BACKEND","redis://localhost:6379/2"))
worker.conf.update(task_ignore_result=True, broker_connection_timeout=3, task_publish_retry=False)


class Job(Base):
    __tablename__="simulation_jobs"
    id=Column(String(32),primary_key=True)
    state=Column(String(20),index=True,nullable=False)
    progress=Column(Integer,default=0)
    scenario=Column(JSON,nullable=False)
    result=Column(JSON)


class Plan(BaseModel):
    stops:list[int]=Field(max_length=3)
    compounds:list[Literal["soft","medium","hard","intermediate","wet"]]=Field(min_length=1,max_length=4)


class Scenario(BaseModel):
    laps:int=Field(53,ge=3,le=100)
    runs:int=Field(1000,ge=20,le=10000)
    seed:int=Field(42,ge=0,le=2**32-1)
    pace:float=Field(85,ge=40,le=300)
    pit_loss:float=Field(22,ge=0,le=100)
    rain:float=Field(.15,ge=0,le=1)
    safety_car:float=Field(.35,ge=0,le=1)
    fuel:float=Field(95,ge=0,le=150)
    plans:list[Plan]=Field(min_length=2,max_length=6)

    @model_validator(mode="after")
    def validate_stops(self):
        for p in self.plans:
            if sorted(set(p.stops))!=p.stops or any(not 0<s<self.laps for s in p.stops) or len(p.compounds)!=len(p.stops)+1:
                raise ValueError("Provide increasing pit laps before the finish and one compound per stint")
        return self


def compare(s, progress=lambda pct: True):
    rng=np.random.default_rng(s.seed)
    times=[]
    # Illustrative dry offset, degradation per lap and wet offset in seconds
    tyres={"soft":(-.7,.105,12),"medium":(0,.065,10),"hard":(.55,.035,11),"intermediate":(4,.08,4),"wet":(8,.1,3)}
    for start in range(0,s.runs,250):
        if not progress(start*100//s.runs):
            return None
        n=min(250,s.runs-start)
        wet=rng.random(n)<s.rain
        caution=np.where(rng.random(n)<s.safety_car,rng.integers(1,s.laps,n),-10)
        wear=rng.lognormal(0,.16,n)
        stops=rng.normal(0,1,(3,n))
        base=s.laps*(s.pace+.015*s.fuel)+rng.normal(0,.4*np.sqrt(s.laps),n)+(caution>0)*35
        batch=[]
        for plan in s.plans:
            total=base.copy()
            last=0
            for i,(end,compound) in enumerate(zip(plan.stops+[s.laps],plan.compounds)):
                length=end-last
                offset,deg,rain=tyres[compound]
                total+=length*np.where(wet,rain,offset)+wear*deg*length*(length-1)/2
                if end<s.laps:
                    total+=np.maximum(0,s.pit_loss+stops[i])*np.where((end>=caution)&(end<caution+3),.6,1)
                last=end
            batch.append(total)
        times.append(np.stack(batch,axis=1))
    a=np.concatenate(times)
    best=a==a.min(axis=1,keepdims=True)
    shares=(best/best.sum(axis=1,keepdims=True)).mean(axis=0)
    return [dict(mean_seconds=float(t.mean()),p10=float(np.percentile(t,10)),p90=float(np.percentile(t,90)),
                 fastest_share=float(share)) for t,share in zip(a.T,shares)]


def change(key,**values):
    with SessionLocal.begin() as db:
        return db.execute(update(Job).where(Job.id==key,Job.state.in_(["queued","running"])).values(**values)).rowcount


@worker.task
def execute(key):
    try:
        with SessionLocal() as db:
            scenario=Scenario(**db.get(Job,key).scenario)
        result=compare(scenario,lambda pct:change(key,state="running",progress=pct))
        if result:
            change(key,state="completed",progress=100,result=result)
    except Exception:
        change(key,state="failed")
        raise


@router.post("",status_code=202)
def submit(payload:Scenario):
    key=uuid.uuid4().hex
    with SessionLocal.begin() as db:
        if db.query(Job).filter(Job.state.in_(["queued","running"])).count()>=20:
            raise HTTPException(429,"Queue full")
        db.add(Job(id=key,state="queued",scenario=payload.model_dump()))
    try:
        if os.getenv("JOB_MODE")=="celery":
            execute.delay(key)
        else:
            pool.submit(execute.run,key)
    except Exception:
        change(key,state="failed")
        raise HTTPException(503,"Worker queue unavailable") from None
    return {"id":key}


@router.get("/{key}")
def status(key:uuid.UUID):
    with SessionLocal() as db:
        row=db.get(Job,key.hex)
        if not row:
            raise HTTPException(404,"Unknown job")
        return dict(id=row.id,state=row.state,progress=row.progress,scenario=row.scenario,result=row.result,source="Simplified Monte Carlo • relative to submitted strategies only")


@router.delete("/{key}")
def cancel(key:uuid.UUID):
    change(key.hex,state="cancelled")
    return status(key)
