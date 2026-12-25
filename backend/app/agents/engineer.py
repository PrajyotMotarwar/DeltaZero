import json
import os
from pathlib import Path
from typing import Any, Dict, Optional

import duckdb

from ..analytics.physics_model import (
    SetupParams,
    predict_lap_performance,
    run_monte_carlo_strategy,
)
from ..ml.predictor import predict_lap_ml

ROOT = Path(__file__).resolve().parents[3]
DATA_DIR = Path(os.getenv("PARQUET_DATA_DIR", ROOT / "data" / "processed")).resolve()
ARTIFACTS_DIR = Path(os.getenv("MODEL_ARTIFACTS_DIR", ROOT / "ml" / "artifacts")).resolve()


def _query_historical_context(question: str) -> Dict[str, Any]:
    """Queries DuckDB Parquet tables for grounded historical stats when relevant."""
    q = question.lower()
    out: Dict[str, Any] = {}
    telem_glob = DATA_DIR / "telemetry_laps" / "season=*" / "*.parquet"
    try:
        with duckdb.connect() as con:
            if list((DATA_DIR / "telemetry_laps").glob("season=*/*.parquet")):
                row = con.execute(
                    "SELECT COUNT(*), MIN(season), MAX(season), COUNT(DISTINCT event_name) FROM read_parquet(?, union_by_name=True)",
                    [str(telem_glob)],
                ).fetchone()
                out["telemetry_laps_indexed"] = int(row[0])
                out["telemetry_seasons"] = f"{row[1]}-{row[2]}"
                out["telemetry_events"] = int(row[3])
            if (ARTIFACTS_DIR / "registry.json").exists():
                reg = json.loads((ARTIFACTS_DIR / "registry.json").read_text(encoding="utf-8"))
                out["trained_models_count"] = len(reg.get("models", []))
    except Exception:
        pass
    if "tyre" in q or "tire" in q or "degrad" in q:
        tyre_art = ARTIFACTS_DIR / "tyre_degradation_model.joblib"
        if tyre_art.exists():
            import joblib
            b = joblib.load(tyre_art)
            out["tyre_slopes_sec_per_lap"] = b.get("compound_slopes_sec_per_lap", {})
    return out


def _run_grounded_tools(question: str, setup_dict: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Calls real backend physics, strategy, and ML functions so numbers are never fabricated."""
    s = setup_dict or {}
    setup = SetupParams(
        front_wing=float(s.get("frontWing", 22)),
        rear_wing=float(s.get("rearWing", 24)),
        suspension_stiffness=float(s.get("suspensionStiffness", 6)),
        brake_balance=float(s.get("brakeBalance", 56)),
        tire_pressure=float(s.get("tirePressure", 22.0)),
        tire_compound=str(s.get("tireCompound", "medium")),
        track_wetness=float(s.get("trackWetness", 0)),
    )

    base_perf = predict_lap_performance(setup)
    high_wing = predict_lap_performance(
        SetupParams(
            front_wing=setup.front_wing,
            rear_wing=min(45.0, setup.rear_wing + 8.0),
            suspension_stiffness=setup.suspension_stiffness,
            brake_balance=setup.brake_balance,
            tire_pressure=setup.tire_pressure,
            tire_compound=setup.tire_compound,
            track_wetness=setup.track_wetness,
        )
    )
    ml_pred = predict_lap_ml(setup)
    mc_1stop = run_monte_carlo_strategy(
        40,
        [{"compound": "medium", "end_lap": 18}, {"compound": "hard", "end_lap": 40}],
        weather_wetness=setup.track_wetness,
        simulations=100,
        seed=42,
    )

    hist_ctx = _query_historical_context(question)
    return {
        "current_setup_perf": base_perf,
        "plus_8deg_rear_wing_perf": high_wing,
        "ml_prediction": ml_pred,
        "monte_carlo_1stop": mc_1stop,
        "historical_context": hist_ctx,
        "question_lower": question.lower(),
    }


async def ask_race_engineer(question: str, setup_dict: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    tools = _run_grounded_tools(question, setup_dict)
    cur = tools["current_setup_perf"]
    hw = tools["plus_8deg_rear_wing_perf"]
    ml = tools["ml_prediction"]
    mc = tools["monte_carlo_1stop"]
    q_low = tools["question_lower"]

    # Build grounded deterministic engineering answer
    if "wing" in q_low or "drag" in q_low or "downforce" in q_low:
        delta_lap = round(hw["lap_time_sec"] - cur["lap_time_sec"], 3)
        delta_vmax = round(hw["top_speed_kmh"] - cur["top_speed_kmh"], 1)
        direct = (
            f"Increasing Rear Wing by +8° changes simulated lap time by {delta_lap:+}s "
            f"(to {hw['lap_time_sec']}s) and trims top speed by {delta_vmax} km/h "
            f"(to {hw['top_speed_kmh']} km/h) while raising downforce at 250 km/h from "
            f"{cur['downforce_250_n']} N to {hw['downforce_250_n']} N."
        )
        next_action = "Test +4° to +8° rear wing in Wind Tunnel and check Sector 2 vs. main straight trade-off."
    elif "strategy" in q_low or "pit" in q_low or "tyre" in q_low or "tire" in q_low:
        direct = (
            f"Under {setup_dict.get('trackWetness', 0) if setup_dict else 0}% track wetness, "
            f"a 1-stop Medium→Hard plan yields a Monte Carlo median race time of {mc['median_time_sec']}s "
            f"(P10–P90: {mc['p10_time_sec']}s–{mc['p90_time_sec']}s over {mc['simulations']} runs)."
        )
        next_action = "Compare 1-stop vs. 2-stop in Race Strategy Optimizer and adjust pit lap +/- 3 laps."
    else:
        direct = (
            f"Your current setup predicts {cur['lap_time_sec']}s (Vmax {cur['top_speed_kmh']} km/h, "
            f"Aero Balance {cur['aero_balance_pct']}% F). The Random Forest ML model predicts "
            f"{ml['predicted_lap_sec']}s ± {ml['uncertainty_std_sec']}s."
        )
        next_action = "Inspect cornering vs. straight-line balance in F1 Data Lab or run an Engineering Challenge."

    provider_used = "deterministic-grounded"


    return {
        "direct_answer": direct,
        "supporting_evidence": {
            "simulated_lap_sec": cur["lap_time_sec"],
            "top_speed_kmh": cur["top_speed_kmh"],
            "downforce_250_n": cur["downforce_250_n"],
            "drag_250_n": cur["drag_250_n"],
            "ml_predicted_lap_sec": ml["predicted_lap_sec"],
            "ml_ci_95": ml["confidence_interval_95"],
            "monte_carlo_median_sec": mc["median_time_sec"],
        },
        "assumptions": "Simplified single-track vehicle dynamics + seeded Monte Carlo (seed=42); educational approximation.",
        "uncertainty": f"Synthetic model tree spread (uncalibrated): {ml['confidence_interval_95'][0]}s – {ml['confidence_interval_95'][1]}s",
        "recommended_next_action": next_action,
        "provider": provider_used,
        "provenance": "AI Interpretation",
    }
