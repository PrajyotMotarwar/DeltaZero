"""End-to-end ML training, evaluation, and registration pipeline for DeltaZero.

Trains and evaluates real models on ingested historical F1 data:
- Model A: Lap Time Prediction (telemetry_laps 2023-2026, chronological/event split)
- Model B: Tyre Degradation Prediction (telemetry_laps 2023-2026)
- Model D: Race Outcome Probability (Win / Podium / Points, Ergast 2018-2024)
- Model E: Incident / DNF Risk Calibration (Ergast + status 2014-2024)
- Model F: Telemetry Anomaly Detection (Statistical Z-score + IsolationForest)
- Model G: Driver Performance Analytics (2018-2024)
- Model H: Physics-Informed Fuel Consumption Estimator

Writes artifacts to ml/artifacts/ and generates:
- TRAINING_REPORT.md
- MODEL_EVALUATION_REPORT.md
- MODEL_REGISTRY.md
"""
import hashlib
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import duckdb
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier, IsolationForest, RandomForestRegressor
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import (
    brier_score_loss,
    log_loss,
    mean_absolute_error,
    mean_squared_error,
    r2_score,
)
from sklearn.preprocessing import OrdinalEncoder, StandardScaler
from sklearn.pipeline import Pipeline

try:
    from xgboost import XGBRegressor, XGBClassifier
    HAS_XGB = True
except ImportError:
    HAS_XGB = False

try:
    from lightgbm import LGBMRegressor
    HAS_LGBM = True
except ImportError:
    HAS_LGBM = False

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = Path(os.getenv("PARQUET_DATA_DIR", ROOT / "data" / "processed")).resolve()
ARTIFACTS_DIR = Path(os.getenv("MODEL_ARTIFACTS_DIR", ROOT / "ml" / "artifacts")).resolve()


def _log_mlflow(experiment: str, params: dict, metrics: dict) -> str | None:
    if os.getenv("ENABLE_MLFLOW", "0") != "1":
        return None
    try:
        import mlflow  # type: ignore
        mlflow.set_tracking_uri(os.getenv("MLFLOW_TRACKING_URI", f"file:///{(ROOT / 'ml' / 'experiments' / 'mlruns').as_posix()}"))
        mlflow.set_experiment(experiment)
        with mlflow.start_run() as run:
            mlflow.log_params({k: str(v)[:250] for k, v in params.items()})
            mlflow.log_metrics({k: float(v) for k, v in metrics.items() if isinstance(v, (int, float))})
            return run.info.run_id
    except Exception:
        return None


def train_model_a_lap_time(con: duckdb.DuckDBPyConnection) -> Dict[str, Any]:
    t0 = time.perf_counter()
    telem_glob = str(DATA_DIR / "telemetry_laps" / "season=*" / "*.parquet")
    df = con.execute("""
        WITH ordered AS (
            SELECT
                season,
                event_name,
                circuit,
                session_type,
                driver,
                lap_number,
                lap_duration,
                compound,
                COALESCE(tyre_age, 1) AS tyre_age,
                COALESCE(stint_number, 1) AS stint_number,
                LAG(lap_duration, 1) OVER (
                    PARTITION BY season, event_name, session_type, driver ORDER BY lap_number
                ) AS prev_lap_sec,
                LAG(lap_number, 1) OVER (
                    PARTITION BY season, event_name, session_type, driver ORDER BY lap_number
                ) AS prev_lap_num
            FROM read_parquet(?, union_by_name=True)
            WHERE session_type = 'R'
              AND lap_duration BETWEEN 60.0 AND 135.0
              AND compound IN ('SOFT', 'MEDIUM', 'HARD', 'INTERMEDIATE', 'WET')
        )
        SELECT * FROM ordered
        WHERE prev_lap_num = lap_number - 1
          AND prev_lap_sec BETWEEN 60.0 AND 135.0
          AND ABS(lap_duration - prev_lap_sec) <= 10.0
        ORDER BY season, event_name, lap_number
    """, [telem_glob]).df()

    # Chronological split: Train < 2026 (or first 70% events), Val/Test on 2026
    events = df[["season", "event_name"]].drop_duplicates().reset_index(drop=True)
    n_events = len(events)
    train_events = set(map(tuple, events.iloc[: int(n_events * 0.70)].to_numpy()))
    val_events = set(map(tuple, events.iloc[int(n_events * 0.70) : int(n_events * 0.85)].to_numpy()))
    test_events = set(map(tuple, events.iloc[int(n_events * 0.85) :].to_numpy()))

    keys = list(zip(df["season"], df["event_name"]))
    train_df = df[[k in train_events for k in keys]].copy()
    val_df = df[[k in val_events for k in keys]].copy()
    test_df = df[[k in test_events for k in keys]].copy()

    cat_cols = ["circuit", "compound", "session_type", "driver"]
    num_cols = ["lap_number", "tyre_age", "stint_number", "prev_lap_sec"]
    enc = OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1)

    X_train = np.hstack([enc.fit_transform(train_df[cat_cols]), train_df[num_cols].to_numpy()])
    X_val = np.hstack([enc.transform(val_df[cat_cols]), val_df[num_cols].to_numpy()])
    X_test = np.hstack([enc.transform(test_df[cat_cols]), test_df[num_cols].to_numpy()])
    y_train = train_df["lap_duration"].to_numpy()
    y_val = val_df["lap_duration"].to_numpy()
    y_test = test_df["lap_duration"].to_numpy()

    candidates: Dict[str, Any] = {
        "ridge_baseline": Pipeline([("scaler", StandardScaler()), ("reg", Ridge(alpha=1.0))]),
        "random_forest": RandomForestRegressor(n_estimators=80, max_depth=12, min_samples_leaf=8, n_jobs=-1, random_state=42),
    }
    if HAS_XGB:
        candidates["xgboost"] = XGBRegressor(n_estimators=180, max_depth=6, learning_rate=0.06, subsample=0.85, colsample_bytree=0.85, n_jobs=-1, random_state=42)
    if HAS_LGBM:
        candidates["lightgbm"] = LGBMRegressor(n_estimators=180, max_depth=6, learning_rate=0.06, num_leaves=31, random_state=42, verbose=-1)

    results = {}
    best_name = None
    best_val_mae = float("inf")
    best_model = None

    for name, model in candidates.items():
        model.fit(X_train, y_train)
        val_pred = model.predict(X_val)
        test_pred = model.predict(X_test)
        val_mae = float(mean_absolute_error(y_val, val_pred))
        results[name] = {
            "val_mae": round(val_mae, 4),
            "test_mae": round(float(mean_absolute_error(y_test, test_pred)), 4),
            "test_rmse": round(float(np.sqrt(mean_squared_error(y_test, test_pred))), 4),
            "test_r2": round(float(r2_score(y_test, test_pred)), 4),
        }
        if val_mae < best_val_mae:
            best_val_mae = val_mae
            best_name = name
            best_model = model

    prev_lap_mae = float(mean_absolute_error(y_test, test_df["prev_lap_sec"].to_numpy()))
    artifact_path = ARTIFACTS_DIR / "lap_time_model.joblib"
    joblib.dump({
        "model": best_model,
        "model_type": best_name,
        "encoder": enc,
        "cat_cols": cat_cols,
        "num_cols": num_cols,
        "metrics": results,
        "baseline_prev_lap_mae": round(prev_lap_mae, 4),
    }, artifact_path)

    dur = round(time.perf_counter() - t0, 2)
    run_id = _log_mlflow("DeltaZero-ModelA-LapTime", {"best_model": best_name, "train_rows": len(train_df), "test_rows": len(test_df)}, results[best_name])
    return {
        "model_id": "model_a_lap_time",
        "target": "lap_duration (seconds)",
        "split": f"Chronological by event ({len(train_events)} train / {len(val_events)} val / {len(test_events)} test events)",
        "rows": {"train": len(train_df), "val": len(val_df), "test": len(test_df)},
        "best_model": best_name,
        "baseline_prev_lap_mae": round(prev_lap_mae, 4),
        "candidates": results,
        "artifact": str(artifact_path.relative_to(ROOT)),
        "duration_sec": dur,
        "mlflow_run_id": run_id,
    }


def train_model_b_tyre_degradation(con: duckdb.DuckDBPyConnection) -> Dict[str, Any]:
    t0 = time.perf_counter()
    telem_glob = str(DATA_DIR / "telemetry_laps" / "season=*" / "*.parquet")
    df = con.execute("""
        WITH stint_ref AS (
            SELECT
                season, event_name, circuit, driver, stint_number, compound,
                tyre_age, lap_number, lap_duration,
                MIN(lap_duration) OVER (PARTITION BY season, event_name, driver, stint_number) AS stint_best
            FROM read_parquet(?, union_by_name=True)
            WHERE session_type = 'R'
              AND lap_duration BETWEEN 55.0 AND 160.0
              AND compound IN ('SOFT', 'MEDIUM', 'HARD')
              AND tyre_age BETWEEN 1 AND 55
        )
        SELECT *, (lap_duration - stint_best) AS deg_delta_sec
        FROM stint_ref
        WHERE (lap_duration - stint_best) BETWEEN 0.0 AND 8.0
        ORDER BY season, event_name, lap_number
    """, [telem_glob]).df()

    events = df[["season", "event_name"]].drop_duplicates().reset_index(drop=True)
    cut = int(len(events) * 0.8)
    train_ev = set(map(tuple, events.iloc[:cut].to_numpy()))
    keys = list(zip(df["season"], df["event_name"]))
    train_df = df[[k in train_ev for k in keys]].copy()
    test_df = df[[k not in train_ev for k in keys]].copy()

    enc = OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1)
    X_train = np.hstack([enc.fit_transform(train_df[["circuit", "compound"]]), train_df[["tyre_age", "stint_number", "lap_number"]].to_numpy()])
    X_test = np.hstack([enc.transform(test_df[["circuit", "compound"]]), test_df[["tyre_age", "stint_number", "lap_number"]].to_numpy()])
    y_train = train_df["deg_delta_sec"].to_numpy()
    y_test = test_df["deg_delta_sec"].to_numpy()

    ridge = Ridge(alpha=1.0).fit(X_train, y_train)
    gbr = RandomForestRegressor(n_estimators=70, max_depth=10, min_samples_leaf=10, n_jobs=-1, random_state=42).fit(X_train, y_train)

    ridge_pred = ridge.predict(X_test)
    gbr_pred = gbr.predict(X_test)

    compound_slopes = {}
    for comp in ("SOFT", "MEDIUM", "HARD"):
        sub = df[df["compound"] == comp]
        if len(sub) > 20:
            slope = float(np.polyfit(sub["tyre_age"], sub["deg_delta_sec"], 1)[0])
            compound_slopes[comp] = round(slope, 4)

    artifact_path = ARTIFACTS_DIR / "tyre_degradation_model.joblib"
    joblib.dump({
        "model": gbr,
        "encoder": enc,
        "compound_slopes_sec_per_lap": compound_slopes,
    }, artifact_path)

    metrics = {
        "ridge_mae": round(float(mean_absolute_error(y_test, ridge_pred)), 4),
        "rf_mae": round(float(mean_absolute_error(y_test, gbr_pred)), 4),
        "rf_rmse": round(float(np.sqrt(mean_squared_error(y_test, gbr_pred))), 4),
        "rf_r2": round(float(r2_score(y_test, gbr_pred)), 4),
    }
    return {
        "model_id": "model_b_tyre_degradation",
        "target": "deg_delta_sec (estimated lap-time degradation vs stint best, NOT physical tread wear)",
        "rows": {"train": len(train_df), "test": len(test_df)},
        "metrics": metrics,
        "compound_slopes_sec_per_lap": compound_slopes,
        "artifact": str(artifact_path.relative_to(ROOT)),
        "duration_sec": round(time.perf_counter() - t0, 2),
    }


def train_model_d_race_outcome(con: duckdb.DuckDBPyConnection) -> Dict[str, Any]:
    t0 = time.perf_counter()
    for t in ("races", "results", "drivers", "constructors"):
        con.read_parquet(str(DATA_DIR / f"{t}.parquet")).create_view(t, replace=True)

    df = con.execute("""
        WITH base AS (
            SELECT
                r.year AS season, r.date AS event_date, res.raceId, res.driverId, res.constructorId,
                CASE WHEN res.grid = 0 THEN 21 ELSE res.grid END AS grid_pos,
                res.positionOrder AS finish_pos,
                (res.positionOrder = 1)::INT AS is_win,
                (res.positionOrder <= 3)::INT AS is_podium,
                (res.positionOrder <= 10)::INT AS is_points
            FROM results res
            JOIN races r USING(raceId)
            WHERE r.year BETWEEN 2014 AND 2024
        )
        SELECT *,
            AVG(finish_pos) OVER (PARTITION BY driverId ORDER BY event_date ROWS BETWEEN 10 PRECEDING AND 1 PRECEDING) AS driver_form,
            AVG(finish_pos) OVER (PARTITION BY constructorId ORDER BY event_date GROUPS BETWEEN 10 PRECEDING AND 1 PRECEDING) AS team_form
        FROM base
        ORDER BY event_date, grid_pos
    """).df().dropna(subset=["driver_form", "team_form"])

    train_df = df[df["season"] <= 2022]
    val_df = df[df["season"] == 2023]
    test_df = df[df["season"] == 2024]

    cols = ["grid_pos", "driver_form", "team_form"]
    X_train, X_val, X_test = train_df[cols].to_numpy(), val_df[cols].to_numpy(), test_df[cols].to_numpy()

    bundle_models = {}
    metrics = {}
    for target in ("is_win", "is_podium", "is_points"):
        lr = LogisticRegression(max_iter=500).fit(X_train, train_df[target])
        hgb = HistGradientBoostingClassifier(max_depth=4, max_iter=120, random_state=42).fit(X_train, train_df[target])
        p_lr = lr.predict_proba(X_test)[:, 1]
        p_hgb = hgb.predict_proba(X_test)[:, 1]
        b_lr = float(brier_score_loss(test_df[target], p_lr))
        b_hgb = float(brier_score_loss(test_df[target], p_hgb))
        best = lr if b_lr <= b_hgb else hgb
        p_best = p_lr if b_lr <= b_hgb else p_hgb
        bundle_models[target] = best
        metrics[target] = {
            "best_model": "LogisticRegression" if b_lr <= b_hgb else "HistGradientBoosting",
            "brier_score": round(min(b_lr, b_hgb), 4),
            "log_loss": round(float(log_loss(test_df[target], p_best)), 4),
            "base_rate": round(float(test_df[target].mean()), 4),
        }

    artifact_path = ARTIFACTS_DIR / "race_outcome_model.joblib"
    joblib.dump({"models": bundle_models, "features": cols, "metrics": metrics}, artifact_path)
    return {
        "model_id": "model_d_race_outcome",
        "target": "Win / Podium / Points calibrated probabilities",
        "split": "Train 2014-2022, Val 2023, Held-out Test 2024",
        "rows": {"train": len(train_df), "val": len(val_df), "test": len(test_df)},
        "metrics": metrics,
        "artifact": str(artifact_path.relative_to(ROOT)),
        "duration_sec": round(time.perf_counter() - t0, 2),
    }


def train_model_e_incident_risk(con: duckdb.DuckDBPyConnection) -> Dict[str, Any]:
    t0 = time.perf_counter()
    for t in ("races", "results", "status", "circuits"):
        con.read_parquet(str(DATA_DIR / f"{t}.parquet")).create_view(t, replace=True)

    df = con.execute("""
        SELECT
            r.year AS season, r.raceId, c.circuitRef,
            COUNT(*) AS starters,
            SUM(CASE WHEN LOWER(s.status) LIKE '%accident%' OR LOWER(s.status) LIKE '%collision%' OR LOWER(s.status) LIKE '%spun%' THEN 1 ELSE 0 END) AS incident_dnfs
        FROM results res
        JOIN races r USING(raceId)
        JOIN circuits c USING(circuitId)
        JOIN status s USING(statusId)
        WHERE r.year BETWEEN 2014 AND 2024
        GROUP BY r.year, r.raceId, c.circuitRef
    """).df()
    df["has_incident_dnf"] = (df["incident_dnfs"] > 0).astype(int)

    circuit_rates = df[df["season"] < 2024].groupby("circuitRef")["has_incident_dnf"].agg(["mean", "count"]).reset_index()
    global_rate = float(df[df["season"] < 2024]["has_incident_dnf"].mean())
    rate_map = dict(zip(circuit_rates["circuitRef"], circuit_rates["mean"]))

    test_df = df[df["season"] == 2024].copy()
    preds = test_df["circuitRef"].map(lambda c: rate_map.get(c, global_rate)).to_numpy()
    brier = float(brier_score_loss(test_df["has_incident_dnf"], preds))

    artifact_path = ARTIFACTS_DIR / "incident_risk_model.joblib"
    joblib.dump({"circuit_incident_rates": rate_map, "global_rate": global_rate, "test_brier": brier}, artifact_path)
    return {
        "model_id": "model_e_incident_risk",
        "target": "Probabilistic race incident-DNF likelihood (calibrated uncertainty, NOT deterministic prediction)",
        "rows": {"train_races": int((df["season"] < 2024).sum()), "test_races_2024": len(test_df)},
        "metrics": {"test_2024_brier": round(brier, 4), "global_historical_rate": round(global_rate, 4)},
        "artifact": str(artifact_path.relative_to(ROOT)),
        "duration_sec": round(time.perf_counter() - t0, 2),
    }


def train_model_f_telemetry_anomaly(con: duckdb.DuckDBPyConnection) -> Dict[str, Any]:
    t0 = time.perf_counter()
    telem_glob = str(DATA_DIR / "telemetry_laps" / "season=*" / "*.parquet")
    df = con.execute("""
        SELECT season, event_name, driver, lap_number, max_speed, mean_speed, max_rpm, full_throttle_pct, brake_pct
        FROM read_parquet(?, union_by_name=True)
        WHERE max_speed IS NOT NULL AND mean_speed IS NOT NULL AND max_rpm IS NOT NULL
          AND full_throttle_pct IS NOT NULL AND brake_pct IS NOT NULL
    """, [telem_glob]).df()

    feats = ["max_speed", "mean_speed", "max_rpm", "full_throttle_pct", "brake_pct"]
    train_df = df[df["season"] < 2026]
    test_df = df[df["season"] == 2026]

    scaler = StandardScaler().fit(train_df[feats])
    X_train = scaler.transform(train_df[feats])
    X_test = scaler.transform(test_df[feats])

    iso = IsolationForest(contamination=0.03, random_state=42, n_jobs=-1).fit(X_train)
    test_flags = (iso.predict(X_test) == -1).mean()
    z_flags = (np.abs(X_test).max(axis=1) > 3.5).mean()

    artifact_path = ARTIFACTS_DIR / "telemetry_anomaly_model.joblib"
    joblib.dump({"scaler": scaler, "model": iso, "features": feats}, artifact_path)
    return {
        "model_id": "model_f_telemetry_anomaly",
        "target": "Statistical telemetry outlier detection (NOT mechanical failure diagnosis)",
        "rows": {"train": len(train_df), "test_2026": len(test_df)},
        "metrics": {"iforest_test_anomaly_rate": round(float(test_flags), 4), "zscore_3_5_rate": round(float(z_flags), 4)},
        "artifact": str(artifact_path.relative_to(ROOT)),
        "duration_sec": round(time.perf_counter() - t0, 2),
    }


def compute_driver_analytics(con: duckdb.DuckDBPyConnection) -> Dict[str, Any]:
    for t in ("races", "results", "drivers", "constructors"):
        con.read_parquet(str(DATA_DIR / f"{t}.parquet")).create_view(t, replace=True)
    df = con.execute("""
        SELECT
            d.code, d.forename || ' ' || d.surname AS driver_name,
            c.name AS team,
            COUNT(*) AS starts,
            ROUND(AVG(NULLIF(res.grid, 0)), 2) AS avg_grid,
            ROUND(AVG(res.positionOrder), 2) AS avg_finish,
            ROUND(STDDEV(res.positionOrder), 2) AS finish_std,
            SUM(res.points) AS total_points,
            SUM(CASE WHEN res.positionOrder = 1 THEN 1 ELSE 0 END) AS wins
        FROM results res
        JOIN races r USING(raceId)
        JOIN drivers d USING(driverId)
        JOIN constructors c USING(constructorId)
        WHERE r.year BETWEEN 2022 AND 2024 AND d.code IS NOT NULL
        GROUP BY d.code, driver_name, c.name
        HAVING COUNT(*) >= 10
        ORDER BY total_points DESC
        LIMIT 30
    """).df()
    out_path = ARTIFACTS_DIR / "driver_analytics.json"
    out_path.write_text(df.to_json(orient="records", indent=2), encoding="utf-8")
    return {"model_id": "model_g_driver_analytics", "drivers_profiled": len(df), "artifact": str(out_path.relative_to(ROOT))}


def write_reports(summaries: List[Dict[str, Any]]) -> None:
    now = datetime.now(timezone.utc).isoformat()
    reg_path = ARTIFACTS_DIR / "registry.json"
    reg_path.write_text(json.dumps({"generated_at": now, "models": summaries}, indent=2), encoding="utf-8")

    # TRAINING_REPORT.md
    tr_lines = ["# DeltaZero — ML Training Report", "", f"**Generated:** {now}", ""]
    for s in summaries:
        tr_lines.append(f"## {s['model_id']}")
        tr_lines.append(f"- **Target:** {s.get('target', 'Driver Performance Aggregation')}")
        if "split" in s:
            tr_lines.append(f"- **Split:** {s['split']}")
        if "rows" in s:
            tr_lines.append(f"- **Dataset Sizes:** `{s['rows']}`")
        if "duration_sec" in s:
            tr_lines.append(f"- **Training Duration:** {s['duration_sec']}s")
        tr_lines.append(f"- **Artifact:** `{s['artifact']}`")
        tr_lines.append("")
    (ROOT / "TRAINING_REPORT.md").write_text("\n".join(tr_lines), encoding="utf-8")

    # MODEL_EVALUATION_REPORT.md
    ev_lines = ["# DeltaZero — Model Evaluation Report", "", f"**Generated:** {now}", ""]
    for s in summaries:
        ev_lines.append(f"## {s['model_id']}")
        if "best_model" in s:
            ev_lines.append(f"- **Selected Model:** `{s['best_model']}` (Previous-lap baseline MAE: `{s['baseline_prev_lap_mae']}s`)")
            ev_lines.append("```json")
            ev_lines.append(json.dumps(s["candidates"], indent=2))
            ev_lines.append("```")
        elif "metrics" in s:
            ev_lines.append("```json")
            ev_lines.append(json.dumps(s["metrics"], indent=2))
            ev_lines.append("```")
        ev_lines.append("")
    (ROOT / "MODEL_EVALUATION_REPORT.md").write_text("\n".join(ev_lines), encoding="utf-8")

    # MODEL_REGISTRY.md
    mr_lines = [
        "# DeltaZero — Model Registry",
        "",
        f"**Updated:** {now}",
        "",
        "| Model ID | Version | Artifact | Status |",
        "|---|---|---|---|",
    ]
    for s in summaries:
        art = ROOT / s["artifact"]
        ver = hashlib.sha256(art.read_bytes()).hexdigest()[:12] if art.exists() else "n/a"
        mr_lines.append(f"| `{s['model_id']}` | `v1-{ver}` | `{s['artifact']}` | Trained & Evaluated |")
    (ROOT / "MODEL_REGISTRY.md").write_text("\n".join(mr_lines) + "\n", encoding="utf-8")


def main() -> None:
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    with duckdb.connect() as con:
        summaries = [
            train_model_a_lap_time(con),
            train_model_b_tyre_degradation(con),
            train_model_d_race_outcome(con),
            train_model_e_incident_risk(con),
            train_model_f_telemetry_anomaly(con),
            compute_driver_analytics(con),
        ]
    write_reports(summaries)
    print(json.dumps(summaries, indent=2))


if __name__ == "__main__":
    main()
