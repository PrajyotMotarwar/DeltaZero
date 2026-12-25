"""Pre-race features use only earlier races and current starting grid."""
import json
import numpy as np
import duckdb
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error
from fastapi import APIRouter, HTTPException
from .archive import DATA, read

router=APIRouter(prefix="/api/v1/analytics")


def features():
    with duckdb.connect() as db:
        for table in ("races","drivers","constructors","results","pit_stops","lap_times"):
            db.read_parquet(str(DATA/(table+".parquet"))).create_view(table)
        return db.sql("""
        with pace as (select raceId,driverId,median(milliseconds)/1000 as pace from lap_times
            group by raceId,driverId),
        stops as (select raceId,driverId,median(milliseconds)/1000 as pit from pit_stops group by raceId,driverId),
        observations as (
          select year, races.date as event_date, raceId, driverId, constructorId, circuitId,
           grid, positionOrder as finish, pace, pit, drivers.surname as driver, constructors.name as team,
           races.name as event, points
          from results join races using(raceId) join drivers using(driverId) join constructors using(constructorId)
          left join pace using(raceId,driverId) left join stops using(raceId,driverId)
          where year between 2011 and 2024)
        select *,
        avg(finish) over(partition by driverId order by event_date rows between 10 preceding and 1 preceding) driver_form,
        avg(finish) over(partition by constructorId order by event_date groups between 10 preceding and 1 preceding) team_form,
        median(pace) over(partition by circuitId order by event_date groups between 3 preceding and 1 preceding) circuit_pace,
        median(pit) over(partition by circuitId order by event_date groups between 3 preceding and 1 preceding) circuit_pit
        from observations order by event_date,driverId
        """).df()


def train():
    df=features()
    report={}
    for target,baseline in (("finish","grid"),("pace","circuit_pace"),("pit","circuit_pit")):
        cols=["grid","driver_form","team_form","circuit_pace","circuit_pit"]
        data=df.dropna(subset=[target,*cols])
        train=data[data.year<2024]
        test=data[data.year==2024]
        model=RandomForestRegressor(n_estimators=60,min_samples_leaf=12,random_state=42)
        model.fit(train[cols],train[target])
        predicted=model.predict(test[cols])
        mae=mean_absolute_error(test[target],predicted)
        reference=mean_absolute_error(test[target],test[baseline])
        print(target,len(test),mae,reference)
        rows=test[["event","driver","team",target,baseline]].copy()
        rows["prediction"]=np.round(predicted,3)
        report[target]=dict(mae=mae,baseline_mae=reference,baseline=baseline,count=len(test),
            features=dict(zip(cols,model.feature_importances_)),rows=rows.to_dict("records"))
    (DATA/"performance.json").write_text(json.dumps(report,allow_nan=False))


@router.get("/performance/{target}")
def performance(target:str):
    if target not in ("finish","pace","pit"):
        raise HTTPException(404,"Unknown target")
    return read("performance")[target]


@router.get("/season/{year}")
def standings(year:int):
    if not 1950<=year<=2024:
        raise HTTPException(422,"Outside archive years")
    with duckdb.connect() as db:
        for table in ("races","drivers","constructors","results"):
            db.read_parquet(str(DATA/(table+".parquet"))).create_view(table)
        rows=db.execute("""select forename||' '||surname as driver, constructors.name as team,
        count(*) as starts, sum(points) as race_points, count(*) filter(positionOrder=1) as wins,
        round(avg(positionOrder),2) as mean_order, round(avg(nullif(grid,0)),2) as mean_grid
        from results join races using(raceId) join drivers using(driverId) join constructors using(constructorId)
        where year=? group by driverId,constructorId,driver,team order by race_points desc""",[year]).df()
        return json.loads(rows.to_json(orient="records"))


if __name__=="__main__":
    train()
