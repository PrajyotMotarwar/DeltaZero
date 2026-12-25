"""Simulation, 3D Car Registry, and Data Status endpoints for DeltaZero."""
import json
import os
import sys
from pathlib import Path
from typing import Any, Dict

import duckdb
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parents[3]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from simulation.lap_simulation.fastest_lap_adapter import solve_lap_profile  # noqa: E402
from simulation.vehicle_dynamics.chrono_adapter import (  # noqa: E402
    VehicleDynamicsConfig,
    simulate_vehicle_dynamics,
)
from ..core.metrics import HAS_PROM, SIMULATIONS_TOTAL

router = APIRouter(prefix="/api/v1", tags=["Simulation & Assets"])
DATA_DIR = Path(os.getenv("PARQUET_DATA_DIR", ROOT / "data" / "processed")).resolve()


class VehicleDynamicsInput(BaseModel):
    mass_kg: float = Field(default=798.0, ge=650.0, le=900.0)
    fuel_kg: float = Field(default=45.0, ge=0.0, le=110.0)
    power_kw: float = Field(default=735.0, ge=400.0, le=900.0)
    cl_a: float = Field(default=3.20, ge=1.0, le=6.0)
    cd_a: float = Field(default=0.92, ge=0.4, le=2.0)
    tyre_grip_mu: float = Field(default=1.65, ge=0.7, le=2.4)
    suspension_stiffness_n_mm: float = Field(default=180.0, ge=60.0, le=400.0)
    brake_bias_front_pct: float = Field(default=56.0, ge=45.0, le=70.0)
    track_wetness_pct: float = Field(default=0.0, ge=0.0, le=100.0)


class LapProfileInput(BaseModel):
    mass_kg: float = Field(default=843.0, ge=650.0, le=950.0)
    power_kw: float = Field(default=735.0, ge=400.0, le=900.0)
    cl_a: float = Field(default=3.20, ge=1.0, le=6.0)
    cd_a: float = Field(default=0.92, ge=0.4, le=2.0)
    tyre_grip_mu: float = Field(default=1.65, ge=0.7, le=2.4)
    track_length_scale: float = Field(default=1.0, ge=0.6, le=1.4)


@router.get("/cars/registry")
def get_car_registry() -> Dict[str, Any]:
    reg_path = ROOT / "assets" / "cars" / "registry.json"
    if not reg_path.exists():
        raise HTTPException(404, "Car asset registry not found.")
    cars = json.loads(reg_path.read_text(encoding="utf-8"))
    return {
        "total": len(cars),
        "featured_count": sum(1 for c in cars if c.get("featured")),
        "cars": cars,
    }


@router.post("/simulation/vehicle-dynamics")
def run_vehicle_dynamics(payload: VehicleDynamicsInput) -> Dict[str, Any]:
    cfg = VehicleDynamicsConfig(**payload.model_dump())
    res = simulate_vehicle_dynamics(cfg)
    if HAS_PROM and SIMULATIONS_TOTAL:
        SIMULATIONS_TOTAL.labels(res["engine"]).inc()
    return res


@router.post("/simulation/lap-profile")
def run_lap_profile(payload: LapProfileInput) -> Dict[str, Any]:
    res = solve_lap_profile(**payload.model_dump())
    if HAS_PROM and SIMULATIONS_TOTAL:
        SIMULATIONS_TOTAL.labels(res["engine"]).inc()
    return res


@router.get("/data/status")
def get_data_status() -> Dict[str, Any]:
    parquet_counts: Dict[str, int] = {}
    with duckdb.connect() as con:
        for p in sorted(DATA_DIR.glob("*.parquet")):
            try:
                cnt = con.execute("SELECT COUNT(*) FROM read_parquet(?)", [str(p)]).fetchone()[0]
                parquet_counts[p.stem] = int(cnt)
            except Exception:
                parquet_counts[p.stem] = -1
        telem_glob = DATA_DIR / "telemetry_laps" / "season=*" / "*.parquet"
        telem_count = 0
        if list((DATA_DIR / "telemetry_laps").glob("season=*/*.parquet")):
            telem_count = int(con.execute("SELECT COUNT(*) FROM read_parquet(?, union_by_name=True)", [str(telem_glob)]).fetchone()[0])
    return {
        "data_dir": str(DATA_DIR),
        "parquet_tables": parquet_counts,
        "telemetry_laps_count": telem_count,
        "tracks_available": (DATA_DIR / "tracks.json").exists(),
        "provenance": "Local Parquet + DuckDB Analytics",
    }
