"""Chronological replay evaluation. No fitted objects loaded from external files."""
import hashlib
import json
import duckdb
import numpy as np
from sklearn.linear_model import HuberRegressor, LogisticRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, brier_score_loss
from .archive import DATA


def train():
    with duckdb.connect() as db:
        for name in ("races", "results"):
            db.read_parquet(str(DATA / (name+".parquet"))).create_view(name)
        laps = db.execute("""with ordered as (
        select season, lap, seconds, lag(seconds) over w as previous,
        lag(seconds,2) over w as earlier, lag(lap,2) over w as prior_lap
        from read_parquet(?) where season between 2018 and 2024
        window w as (partition by raceId,driverId order by lap))
        select * from ordered where prior_lap=lap-2 order by season,lap,previous,earlier,seconds""",
        [str(DATA/"laps/season=*/*.parquet")]).df()
        grid = db.sql("""select year as season, raceId, grid, (positionOrder=1)::int as won
            from results join races using(raceId) where year between 2018 and 2024 order by raceId, grid""").df()
    test = laps.season == 2024
    x = laps[["previous","earlier","lap"]].to_numpy()
    y = laps.seconds.to_numpy()
    model = HuberRegressor().fit(x[~test],y[~test])
    pred = model.predict(x[test])
    error = y[test]-pred
    valid = grid.season == 2024
    positions = grid.grid.replace(0,21).to_numpy().reshape(-1,1)
    winner = LogisticRegression().fit(positions[~valid],grid.won[~valid])
    raw = winner.predict_proba(positions[valid])[:,1]
    totals = grid[valid].assign(raw=raw).groupby("raceId").raw.transform("sum")
    report = dict(version=hashlib.sha256(laps.to_csv(index=False).encode()+grid.to_csv(index=False).encode()).hexdigest()[:16],
        train="2018–2023",evaluation="2024",laps=int(test.sum()), races=int(grid[valid].raceId.nunique()),
        mae=mean_absolute_error(y[test],pred),rmse=float(np.sqrt(mean_squared_error(y[test],pred))),
        previous_lap_mae=mean_absolute_error(y[test],x[test,0]),absolute_error_p90=float(np.quantile(abs(error),.9)),
        win_brier=brier_score_loss(grid.won[valid],raw/totals),uniform_brier=float(np.mean((grid.won[valid]-1/grid[valid].groupby("raceId").won.transform("size"))**2)),
        coefficients=model.coef_.tolist(),intercept=float(model.intercept_),
        grid_prob=winner.predict_proba(np.arange(1,22).reshape(-1,1))[:,1].tolist())
    import os
    if os.getenv("ENABLE_MLFLOW")=="1":
        import mlflow
        for task, keys in (("lap",["mae","rmse","previous_lap_mae"]),("win",["win_brier","uniform_brier"])):
            mlflow.set_experiment(os.getenv("MLFLOW_EXPERIMENT_NAME","DeltaZero")+"-"+task)
            with mlflow.start_run():
                mlflow.log_params({k:report[k] for k in ("version","train","evaluation")})
                mlflow.log_metrics({k:report[k] for k in keys})
                mlflow.log_dict(report,"coefficients.json")
    print(report)
    (DATA/"models.json").write_text(json.dumps(report))


if __name__ == "__main__":
    train()
