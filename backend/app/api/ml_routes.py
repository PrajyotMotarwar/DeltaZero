"""Real ML inference and model registry endpoints for DeltaZero."""
import json
import os
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ..core.metrics import HAS_PROM, ML_INFERENCE_LATENCY

router = APIRouter(prefix="/api/v1/ml", tags=["ML Intelligence"])

ROOT = Path(__file__).resolve().parents[3]
ARTIFACTS_DIR = Path(os.getenv("MODEL_ARTIFACTS_DIR", ROOT / "ml" / "artifacts")).resolve()
_CACHE: Dict[str, Any] = {}


def _load_artifact(filename: str) -> Any:
    path = ARTIFACTS_DIR / filename
    if not path.exists():
        raise HTTPException(
            status_code=503,
            detail=f"Trained artifact '{filename}' not found. Run `python ml/pipelines/train_all_models.py` first.",
        )
    mtime = path.stat().st_mtime
    cached = _CACHE.get(filename)
    if cached and cached[0] == mtime:
        return cached[1]
    obj = joblib.load(path)
    _CACHE[filename] = (mtime, obj)
    return obj


class LapTimeInferenceRequest(BaseModel):
    circuit: str = Field(default="Monza", max_length=64)
    compound: str = Field(default="MEDIUM", pattern=r"^(SOFT|MEDIUM|HARD|INTERMEDIATE|WET)$")
    session_type: str = Field(default="R", pattern=r"^(FP1|FP2|FP3|Q|SQ|S|R)$")
    driver: str = Field(default="VER", max_length=16)
    lap_number: int = Field(default=15, ge=1, le=100)
    tyre_age: int = Field(default=10, ge=1, le=70)
    stint_number: int = Field(default=1, ge=1, le=6)
    prev_lap_sec: float = Field(default=84.5, ge=50.0, le=200.0)


class TyreDegRequest(BaseModel):
    circuit: str = Field(default="Monza", max_length=64)
    compound: str = Field(default="MEDIUM", pattern=r"^(SOFT|MEDIUM|HARD)$")
    tyre_age: int = Field(default=15, ge=1, le=60)
    stint_number: int = Field(default=1, ge=1, le=5)
    lap_number: int = Field(default=20, ge=1, le=90)


class RaceOutcomeRequest(BaseModel):
    grid_pos: int = Field(default=3, ge=1, le=22)
    driver_form: float = Field(default=4.2, ge=1.0, le=22.0)
    team_form: float = Field(default=4.5, ge=1.0, le=22.0)


class AnomalyCheckRequest(BaseModel):
    max_speed: float = Field(default=325.0, ge=50.0, le=390.0)
    mean_speed: float = Field(default=210.0, ge=40.0, le=300.0)
    max_rpm: float = Field(default=12100.0, ge=3000.0, le=16000.0)
    full_throttle_pct: float = Field(default=64.0, ge=0.0, le=100.0)
    brake_pct: float = Field(default=16.0, ge=0.0, le=100.0)


class FuelEstimateRequest(BaseModel):
    race_laps: int = Field(default=53, ge=10, le=80)
    track_length_km: float = Field(default=5.793, ge=2.0, le=8.0)
    full_throttle_pct: float = Field(default=68.0, ge=20.0, le=95.0)
    fuel_saving_mode: bool = False


@router.get("/registry")
def get_model_registry() -> Dict[str, Any]:
    reg_path = ARTIFACTS_DIR / "registry.json"
    if not reg_path.exists():
        return {"generated_at": None, "models": [], "status": "untrained"}
    return json.loads(reg_path.read_text(encoding="utf-8"))


@router.get("/driver-analytics")
def get_driver_analytics() -> Dict[str, Any]:
    path = ARTIFACTS_DIR / "driver_analytics.json"
    if not path.exists():
        return {"drivers": [], "status": "unavailable"}
    return {
        "drivers": json.loads(path.read_text(encoding="utf-8")),
        "provenance": "Historical Measured Aggregation (2022–2024)",
    }


@router.post("/lap-time")
def predict_lap_time(req: LapTimeInferenceRequest) -> Dict[str, Any]:
    t0 = time.perf_counter()
    bundle = _load_artifact("lap_time_model.joblib")
    enc = bundle["encoder"]
    model = bundle["model"]
    X_cat = enc.transform([[req.circuit, req.compound, req.session_type, req.driver]])
    X_num = np.array([[req.lap_number, req.tyre_age, req.stint_number, req.prev_lap_sec]], dtype=float)
    pred = float(model.predict(np.hstack([X_cat, X_num]))[0])
    best_type = bundle["model_type"]
    mae = bundle["metrics"][best_type]["test_mae"]
    if HAS_PROM and ML_INFERENCE_LATENCY:
        ML_INFERENCE_LATENCY.labels("model_a_lap_time").observe(time.perf_counter() - t0)
    return {
        "predicted_lap_sec": round(pred, 3),
        "confidence_interval_95": [round(pred - 1.96 * mae, 3), round(pred + 1.96 * mae, 3)],
        "model_type": best_type,
        "test_mae_sec": mae,
        "provenance": "ML Prediction (Trained on 2023–2026 Telemetry Laps)",
    }


@router.post("/tyre-degradation")
def predict_tyre_degradation(req: TyreDegRequest) -> Dict[str, Any]:
    t0 = time.perf_counter()
    bundle = _load_artifact("tyre_degradation_model.joblib")
    enc = bundle["encoder"]
    model = bundle["model"]
    X_cat = enc.transform([[req.circuit, req.compound]])
    X_num = np.array([[req.tyre_age, req.stint_number, req.lap_number]], dtype=float)
    deg_sec = float(model.predict(np.hstack([X_cat, X_num]))[0])
    slope = bundle["compound_slopes_sec_per_lap"].get(req.compound, 0.05)
    est_useful_laps = max(8, min(50, int(round(1.8 / max(slope, 0.025)))))
    if HAS_PROM and ML_INFERENCE_LATENCY:
        ML_INFERENCE_LATENCY.labels("model_b_tyre_degradation").observe(time.perf_counter() - t0)
    return {
        "estimated_deg_delta_sec": round(max(0.0, deg_sec), 3),
        "compound_slope_sec_per_lap": slope,
        "estimated_useful_stint_laps": est_useful_laps,
        "note": "Estimated lap-time degradation relative to stint best; not physical tread wear.",
        "provenance": "ML Prediction (Estimated Tyre Degradation)",
    }


@router.post("/race-outcome")
def predict_race_outcome(req: RaceOutcomeRequest) -> Dict[str, Any]:
    t0 = time.perf_counter()
    bundle = _load_artifact("race_outcome_model.joblib")
    X = np.array([[req.grid_pos, req.driver_form, req.team_form]], dtype=float)
    probs = {
        k: round(float(m.predict_proba(X)[0, 1]), 4)
        for k, m in bundle["models"].items()
    }
    if HAS_PROM and ML_INFERENCE_LATENCY:
        ML_INFERENCE_LATENCY.labels("model_d_race_outcome").observe(time.perf_counter() - t0)
    return {
        "win_probability": probs["is_win"],
        "podium_probability": probs["is_podium"],
        "points_probability": probs["is_points"],
        "calibration_metrics": bundle["metrics"],
        "provenance": "ML Prediction (Calibrated 2014–2024 Historical Model)",
    }


@router.post("/telemetry-anomaly")
def detect_telemetry_anomaly(req: AnomalyCheckRequest) -> Dict[str, Any]:
    t0 = time.perf_counter()
    bundle = _load_artifact("telemetry_anomaly_model.joblib")
    X = np.array([[req.max_speed, req.mean_speed, req.max_rpm, req.full_throttle_pct, req.brake_pct]], dtype=float)
    X_scaled = bundle["scaler"].transform(X)
    is_anomaly = bool(bundle["model"].predict(X_scaled)[0] == -1)
    score = float(bundle["model"].decision_function(X_scaled)[0])
    z_max = float(np.abs(X_scaled).max())
    if HAS_PROM and ML_INFERENCE_LATENCY:
        ML_INFERENCE_LATENCY.labels("model_f_telemetry_anomaly").observe(time.perf_counter() - t0)
    return {
        "anomaly_detected": is_anomaly,
        "isolation_forest_score": round(score, 4),
        "max_z_score": round(z_max, 2),
        "note": "Statistical telemetry outlier detection only; does not diagnose physical mechanical failures.",
        "provenance": "ML Prediction (IsolationForest + Z-Score)",
    }


@router.post("/fuel-estimate")
def estimate_fuel_consumption(req: FuelEstimateRequest) -> Dict[str, Any]:
    # Physics-informed statistical estimate: ~1.5-2.0 kg/lap depending on track length and throttle duty
    base_burn_per_km = 0.28 + (req.full_throttle_pct / 100.0) * 0.10
    if req.fuel_saving_mode:
        base_burn_per_km *= 0.93
    burn_per_lap = req.track_length_km * base_burn_per_km
    total_fuel_kg = min(110.0, burn_per_lap * req.race_laps)
    return {
        "estimated_burn_per_lap_kg": round(burn_per_lap, 3),
        "estimated_race_fuel_kg": round(total_fuel_kg, 2),
        "fia_max_race_fuel_kg": 110.0,
        "note": "Physics-informed estimate based on track length and throttle duty; not confidential team fuel data.",
        "provenance": "Estimated Data (Physics-Informed Fuel Model)",
    }
