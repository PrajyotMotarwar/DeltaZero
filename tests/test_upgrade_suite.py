"""Comprehensive verification suite for DeltaZero upgraded ML, Simulation, Car Registry, and APIs."""
from pathlib import Path
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
ROOT = Path(__file__).resolve().parents[1]


def test_car_registry_and_glb_assets():
    resp = client.get("/api/v1/cars/registry")
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] >= 20
    assert data["featured_count"] >= 4
    featured = [c for c in data["cars"] if c.get("featured")]
    for car in featured:
        glb = ROOT / "public" / car["url"].lstrip("/")
        assert glb.exists(), f"Missing extracted GLB: {glb}"
        assert glb.stat().st_size > 1_000_000


def test_vehicle_dynamics_and_lap_profile_adapters():
    vd = client.post("/api/v1/simulation/vehicle-dynamics", json={"mass_kg": 798.0, "fuel_kg": 45.0})
    assert vd.status_code == 200
    m = vd.json()["metrics"]
    assert 1.5 <= m["accel_0_100_kmh_s"] <= 4.5
    assert m["peak_braking_g"] >= 3.0

    lp1 = client.post("/api/v1/simulation/lap-profile", json={"mass_kg": 843.0})
    lp2 = client.post("/api/v1/simulation/lap-profile", json={"mass_kg": 843.0})
    assert lp1.status_code == 200
    assert lp1.json()["lap_time_sec"] == lp2.json()["lap_time_sec"]
    assert 60.0 <= lp1.json()["lap_time_sec"] <= 120.0


def test_real_ml_models_registry_and_inference():
    reg = client.get("/api/v1/ml/registry")
    assert reg.status_code == 200
    models = {m["model_id"] for m in reg.json()["models"]}
    assert {"model_a_lap_time", "model_b_tyre_degradation", "model_d_race_outcome", "model_f_telemetry_anomaly"}.issubset(models)

    lap = client.post("/api/v1/ml/lap-time", json={
        "circuit": "Monza", "compound": "MEDIUM", "session_type": "R",
        "driver": "VER", "lap_number": 15, "tyre_age": 10, "stint_number": 1, "prev_lap_sec": 83.2
    })
    assert lap.status_code == 200
    assert 70.0 <= lap.json()["predicted_lap_sec"] <= 95.0

    tyre = client.post("/api/v1/ml/tyre-degradation", json={"circuit": "Monza", "compound": "SOFT", "tyre_age": 12})
    assert tyre.status_code == 200
    assert tyre.json()["estimated_deg_delta_sec"] >= 0.0

    outcome = client.post("/api/v1/ml/race-outcome", json={"grid_pos": 1, "driver_form": 2.0, "team_form": 2.2})
    assert outcome.status_code == 200
    p = outcome.json()
    assert 0.0 <= p["win_probability"] <= p["podium_probability"] <= p["points_probability"] <= 1.0

    anom = client.post("/api/v1/ml/telemetry-anomaly", json={
        "max_speed": 328.0, "mean_speed": 212.0, "max_rpm": 12000.0, "full_throttle_pct": 66.0, "brake_pct": 15.0
    })
    assert anom.status_code == 200
    assert "anomaly_detected" in anom.json()

    fuel = client.post("/api/v1/ml/fuel-estimate", json={"race_laps": 53, "track_length_km": 5.793})
    assert fuel.status_code == 200
    assert 50.0 <= fuel.json()["estimated_race_fuel_kg"] <= 110.0


def test_data_status_fastf1_and_metrics():
    ds = client.get("/api/v1/data/status")
    assert ds.status_code == 200
    assert ds.json()["telemetry_laps_count"] > 100_000

    ff1 = client.get("/api/v1/fastf1/health")
    assert ff1.status_code == 200
    assert ff1.json()["status"] == "ok"

    met = client.get("/metrics")
    assert met.status_code == 200
    assert "deltazero_" in met.text
