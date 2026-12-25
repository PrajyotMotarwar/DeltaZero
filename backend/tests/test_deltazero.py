from fastapi.testclient import TestClient

from app.analytics.physics_model import (
    SetupParams,
    compute_aero_forces,
    compute_grip_factor,
    predict_lap_performance,
    run_monte_carlo_strategy,
)
from app.main import app
from app.ml.predictor import predict_lap_ml, train_and_evaluate

client = TestClient(app)


def test_wing_angle_increases_downforce_and_drag():
    low = compute_aero_forces(SetupParams(front_wing=8, rear_wing=8), speed_ms=70.0)
    high = compute_aero_forces(SetupParams(front_wing=38, rear_wing=40), speed_ms=70.0)
    assert high["downforce_n"] > low["downforce_n"]
    assert high["drag_n"] > low["drag_n"]


def test_fuel_load_increases_mass_and_lap_time():
    light = predict_lap_performance(SetupParams(), fuel_kg=10.0)
    heavy = predict_lap_performance(SetupParams(), fuel_kg=100.0)
    assert heavy["vehicle_mass_kg"] > light["vehicle_mass_kg"]
    assert heavy["lap_time_sec"] > light["lap_time_sec"]


def test_wet_conditions_reduce_slick_grip():
    dry = compute_grip_factor(SetupParams(tire_compound="soft", track_wetness=0.0))
    wet = compute_grip_factor(SetupParams(tire_compound="soft", track_wetness=80.0))
    assert wet["wet_multiplier"] < dry["wet_multiplier"]
    assert wet["total_grip"] < dry["total_grip"]


def test_monte_carlo_reproducibility():
    stints = [{"compound": "medium", "end_lap": 18}, {"compound": "hard", "end_lap": 40}]
    r1 = run_monte_carlo_strategy(40, stints, simulations=60, seed=123)
    r2 = run_monte_carlo_strategy(40, stints, simulations=60, seed=123)
    assert r1 == r2


def test_ml_training_and_prediction():
    report = train_and_evaluate()
    assert "random_forest" in report["metrics"]
    assert report["metrics"]["random_forest"]["r2"] > 0.85
    pred = predict_lap_ml(SetupParams())
    assert pred["provenance"] == "ML Prediction"
    assert len(pred["confidence_interval_95"]) == 2


def test_api_endpoints():
    h = client.get("/api/v1/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"

    sim = client.post("/api/v1/simulation/predict", json={"front_wing": 25, "rear_wing": 28})
    assert sim.status_code == 200
    assert sim.json()["provenance"] == "Simulated Data"

    ai = client.post("/api/v1/ai/ask", json={"question": "How does increasing rear wing affect lap time?"})
    assert ai.status_code == 200
    assert ai.json()["provenance"] == "AI Interpretation"
    assert "simulated_lap_sec" in ai.json()["supporting_evidence"]
