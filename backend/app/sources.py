import hashlib
import json
import os
import time
from datetime import date, datetime, timezone
from threading import Lock

import httpx
from fastapi import APIRouter, HTTPException, Query
from redis import Redis, RedisError

router = APIRouter(prefix="/api/v1", tags=["Sources"])
OPEN = "meetings sessions drivers car_data location laps position intervals pit stints race_control weather team_radio overtakes session_result starting_grid".split()
JOL = "races results drivers constructors circuits driverstandings constructorstandings qualifying laps pitstops".split()
cache = Redis.from_url(os.environ["REDIS_URL"], socket_connect_timeout=.4, socket_timeout=.6) if os.getenv("REDIS_URL") else None
memory = {}
lock = Lock()
last = {}


def fetch(provider, url, params, ttl=3600):
    key = "dz:source:" + hashlib.sha256(json.dumps([url, params], sort_keys=True).encode()).hexdigest()
    if cache:
        try:
            value = cache.get(key)
            if value:
                return dict(json.loads(value), cache="redis")
        except RedisError:
            pass
    with lock:
        expiry, item = memory.get(key, (0, None))
        if expiry > time.monotonic():
            return dict(item, cache="memory")
    for attempt in range(3):
        with lock:
            now = time.monotonic()
            if last.get(provider, 0) > now:
                raise HTTPException(429, "Source cooling down. Retry shortly.", headers={"Retry-After":"2"})
            last[provider] = now + (1.5 if provider == "Jolpica" else .65)
        try:
            with httpx.stream("GET", url, params=params, timeout=10) as response:
                if response.status_code == 429:
                    wait = response.headers.get("retry-after","60")
                    with lock:
                        last[provider] = time.monotonic() + (min(int(wait),86400) if wait.isdecimal() else 60)
                    raise HTTPException(429, "Provider rate limit reached", headers={"Retry-After":wait})
                if 400 <= response.status_code < 500:
                    raise HTTPException(502, f"{provider} declined request ({response.status_code})")
                response.raise_for_status()
                buf = bytearray()
                for part in response.iter_bytes():
                    buf.extend(part)
                    if len(buf)>8000000:
                        raise HTTPException(413,"Narrow the data selection")
                data = json.loads(buf)
            break
        except (httpx.HTTPError, ValueError):
            if attempt == 2:
                raise HTTPException(503, f"{provider} unavailable") from None
            time.sleep(2 ** (attempt+1))
    valid = (isinstance(data,list) and all(isinstance(r,dict) for r in data)) if provider=="OpenF1" else (
        isinstance(data,dict) and isinstance(data.get("MRData" if provider=="Jolpica" else "hourly"),dict))
    if not valid:
        raise HTTPException(502,"Unexpected provider schema")
    result = dict(source=provider, fetched=datetime.now(timezone.utc).isoformat(), data=data, cache="miss")
    if cache:
        try:
            cache.setex(key,ttl,json.dumps(result))
        except RedisError:
            pass
    with lock:
        if len(memory)>=12:
            memory.pop(next(iter(memory)))
        memory[key]=(time.monotonic()+ttl,result)
    return result


@router.get("/openf1/{resource}")
def openf1(resource:str, year:int=Query(2024,ge=2023,le=date.today().year),
           session_key:int|None=Query(None,gt=0), driver_number:int|None=Query(None,ge=1,le=99)):
    if resource not in OPEN:
        raise HTTPException(404,"Unsupported OpenF1 resource")
    params = {}
    if resource in ("meetings","sessions"):
        params["year"]=year
    else:
        if not session_key:
            raise HTTPException(422,"Select a completed session")
        params["session_key"]=session_key
        if resource in ("car_data","location") and not driver_number:
            raise HTTPException(422,"Select one driver")
        if driver_number:
            params["driver_number"]=driver_number
    base=os.getenv("OPENF1_BASE_URL","https://api.openf1.org/v1").rstrip("/")
    result=fetch("OpenF1",base+"/"+resource,params)
    if resource=="sessions":
        now=datetime.now(timezone.utc)
        result=dict(result,data=[r for r in result["data"] if r.get("date_end") and datetime.fromisoformat(r["date_end"])<now])
    return result


@router.get("/jolpica/{season}/{resource}")
def jolpica(resource:str,season:int,round_no:int|None=Query(None,ge=1,le=50),offset:int=Query(0,ge=0,le=100000)):
    if resource not in JOL or not 1950<=season<=date.today().year:
        raise HTTPException(404,"Unsupported season or resource")
    if resource in ("laps","pitstops") and not round_no:
        raise HTTPException(422,"Round required")
    base=os.getenv("JOLPICA_BASE_URL","https://api.jolpi.ca/ergast/f1").rstrip("/")
    path=f"{base}/{season}/" + (f"{round_no}/" if round_no else "")
    return fetch("Jolpica",path+resource+"/",dict(limit=100,offset=offset))


@router.get("/weather")
def weather(lat:float=Query(ge=-90,le=90),lng:float=Query(ge=-180,le=180),day:date|None=None):
    fields="temperature_2m,relative_humidity_2m,rain,wind_speed_10m,wind_direction_10m,surface_pressure,cloud_cover"
    params=dict(latitude=lat,longitude=lng,timezone="UTC")
    if day:
        if day>=date.today():
            raise HTTPException(422,"Choose a past date")
        url=os.getenv("HISTORICAL_WEATHER_API_URL","https://archive-api.open-meteo.com/v1/archive")
        params.update(start_date=str(day),end_date=str(day))
    else:
        url=os.getenv("WEATHER_API_URL","https://api.open-meteo.com/v1/forecast")
        fields+=",precipitation_probability"
        params.update(forecast_days=2)
    result=fetch("Open-Meteo",url,dict(params,hourly=fields),3600 if day else 900)
    return dict(result,mode="historical reanalysis" if day else "forecast",track_temperature=None)
