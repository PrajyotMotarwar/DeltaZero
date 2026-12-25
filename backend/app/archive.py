"""Run python -m app.archive from backend."""
import csv
import pyarrow.csv
import io
import json
import os
from pathlib import Path
from zipfile import ZipFile

import duckdb
import pyarrow as pa
import pyarrow.parquet as pq
from fastapi import APIRouter, HTTPException

ROOT = Path(__file__).resolve().parents[2]
DATA = Path(os.getenv("PARQUET_DATA_DIR", ROOT / "data/processed")).resolve()
router = APIRouter(prefix="/api/v1/history")


def ingest(folder=ROOT / "F1"):
    DATA.mkdir(parents=True, exist_ok=True)
    with ZipFile(folder / "archive.zip") as src, duckdb.connect() as db:
        for name in "races circuits drivers results constructors lap_times pit_stops qualifying driver_standings constructor_standings".split():
            table = pa.csv.read_csv(src.open(name+".csv"), convert_options=pa.csv.ConvertOptions(null_values=["\\N", ""], strings_can_be_null=True))
            db.register("incoming", table)
            clean = db.sql("select distinct * from incoming").to_arrow_table()
            pq.write_table(clean, DATA / (name+".parquet"), compression="zstd")
            print(name, clean.num_rows)
        for name in ("races", "lap_times", "results", "drivers", "constructors", "circuits"):
            db.read_parquet(str(DATA / (name+".parquet"))).create_view(name)
        laps = db.sql("""select raceId, year as season, driverId, lap, position, milliseconds/1000.0 as seconds
            from lap_times join races using(raceId) where milliseconds>0 and lap>0""").to_arrow_table()
        pq.write_to_dataset(laps, DATA/"laps", partition_cols=["season"], basename_template="part-{i}.parquet", compression="zstd")
        races = db.sql("""select raceId, year, round, date, races.name, circuitId, lat, lng
            from races join circuits using(circuitId) where raceId in (select raceId from results)
            order by date desc""").df()
        races.to_json(DATA/"calendar.json",orient="records",date_format="iso")
    with ZipFile(folder/"f1-circuits-master.zip") as src:
        features = [json.loads(src.read(n))["features"][0] for n in src.namelist() if "/circuits/" in n and n.endswith(".geojson")]
        (DATA/"tracks.json").write_text(json.dumps(features))
        (DATA/"LICENSE.md").write_bytes(src.read("f1-circuits-master/LICENSE.md"))
    with ZipFile(folder/"archive (1).zip") as src:
        csv.field_size_limit(4000000)
        for n in src.namelist():
            if not n.startswith(("2024_", "2025_")) or not n.endswith(".csv"):
                continue
            with src.open(n) as stream:
                for row in csv.DictReader(io.TextIOWrapper(stream)):
                    if not row["lap_duration"] or not row["telemetry"]:
                        continue
                    points = json.loads(row.pop("telemetry"))
                    if len(points)>50 and points[-1]["t"]>50:
                        (DATA/"replay.json").write_text(json.dumps(dict(row, points=points)))
                        print(row)
                        return


def read(name):
    path = DATA / (name+".json")
    if not path.exists():
        raise HTTPException(503, "Run python -m app.archive in backend first.")
    return json.loads(path.read_text())


@router.get("/calendar")
def calendar():
    return read("calendar")


@router.get("/tracks")
def tracks():
    return read("tracks")


@router.get("/replay")
def replay():
    return read("replay")


@router.get("/race/{race_id}")
def race(race_id: int):
    event = next((r for r in calendar() if r["raceId"] == race_id), None)
    if not event:
        raise HTTPException(404, "Race unavailable")
    with duckdb.connect() as db:
        for name in ("results", "drivers", "constructors"):
            db.read_parquet(str(DATA / (name+".parquet"))).create_view(name)
        rows = db.execute("""select positionOrder, forename || ' ' || surname, constructors.name, grid, points,
            min(seconds), median(seconds) from results join drivers using(driverId) join constructors using(constructorId)
            left join read_parquet(?) using(raceId,driverId) where raceId=? group by all order by positionOrder""",
            [str(DATA/"laps/season=*/*.parquet"),race_id]).fetchall()
    return {"event":event,"results":rows,"source":"Local archive.zip • historical results and lap times"}


@router.get("/predict")
def predict(previous: float, earlier: float, lap: int, field: int = 20):
    if not (1 <= previous <= 3600 and 1 <= earlier <= 3600 and 3 <= lap <= 200 and 2 <= field <= 20):
        raise HTTPException(422, "Check times, lap and grid size")
    metrics = read("models")
    weights = metrics.pop("grid_prob")[:field]
    seconds = metrics.pop("intercept") + sum(a*b for a,b in zip(metrics.pop("coefficients"), [previous, earlier, lap]))
    return dict(metrics=metrics, seconds=seconds, win_by_grid=[w/sum(weights) for w in weights])


if __name__ == "__main__":
    ingest(Path(os.environ.get("F1_DIR", ROOT/"F1")))
