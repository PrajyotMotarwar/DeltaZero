from pathlib import Path
from typing import Dict, List
import joblib
import numpy as np
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GroupShuffleSplit

from ..analytics.physics_model import SetupParams, predict_lap_performance

ARTIFACT_PATH = Path(__file__).resolve().parent / "lap_predictor.joblib"
COMPOUND_TO_NUM = {"soft": 0, "medium": 1, "hard": 2, "intermediate": 3, "wet": 4}


def _generate_session_grouped_dataset(n_sessions: int = 24, samples_per_session: int = 25):
    """Generates reproducible, session-grouped training data to prevent leakage."""
    rng = np.random.default_rng(2026)
    X_rows: List[List[float]] = []
    y_rows: List[float] = []
    groups: List[int] = []

    compounds = ["soft", "medium", "hard", "intermediate", "wet"]
    for sess in range(n_sessions):
        sess_wetness = float(rng.choice([0.0, 0.0, 0.0, 25.0, 55.0, 85.0]))
        for _ in range(samples_per_session):
            fw = float(rng.uniform(4, 44))
            rw = float(rng.uniform(4, 44))
            stiff = float(rng.integers(1, 11))
            bb = float(rng.uniform(48, 66))
            press = float(rng.uniform(19, 25))
            fuel = float(rng.uniform(5, 105))
            wear = float(rng.uniform(25, 100))
            comp = str(rng.choice(compounds))

            perf = predict_lap_performance(
                SetupParams(
                    front_wing=fw,
                    rear_wing=rw,
                    suspension_stiffness=stiff,
                    brake_balance=bb,
                    tire_pressure=press,
                    tire_compound=comp,
                    track_wetness=sess_wetness,
                ),
                fuel_kg=fuel,
                tire_wear_remaining=wear,
            )
            noise = float(rng.normal(0.0, 0.12))
            X_rows.append([fw, rw, stiff, bb, press, fuel, wear, sess_wetness, float(COMPOUND_TO_NUM[comp])])
            y_rows.append(perf["lap_time_sec"] + noise)
            groups.append(sess)

    return np.array(X_rows, dtype=float), np.array(y_rows, dtype=float), np.array(groups, dtype=int)


def train_and_evaluate() -> Dict[str, object]:
    X, y, groups = _generate_session_grouped_dataset()
    splitter = GroupShuffleSplit(n_splits=1, test_size=0.25, random_state=42)
    train_idx, test_idx = next(splitter.split(X, y, groups))

    X_train, X_test = X[train_idx], X[test_idx]
    y_train, y_test = y[train_idx], y[test_idx]

    ridge = Ridge(alpha=1.0)
    ridge.fit(X_train, y_train)
    ridge_pred = ridge.predict(X_test)

    rf = RandomForestRegressor(n_estimators=80, max_depth=10, random_state=42)
    rf.fit(X_train, y_train)
    rf_pred = rf.predict(X_test)

    metrics = {
        "ridge": {
            "mae": round(float(mean_absolute_error(y_test, ridge_pred)), 3),
            "rmse": round(float(np.sqrt(mean_squared_error(y_test, ridge_pred))), 3),
            "r2": round(float(r2_score(y_test, ridge_pred)), 4),
        },
        "random_forest": {
            "mae": round(float(mean_absolute_error(y_test, rf_pred)), 3),
            "rmse": round(float(np.sqrt(mean_squared_error(y_test, rf_pred))), 3),
            "r2": round(float(r2_score(y_test, rf_pred)), 4),
        },
    }

    feature_names = [
        "front_wing",
        "rear_wing",
        "suspension_stiffness",
        "brake_balance",
        "tire_pressure",
        "fuel_kg",
        "tire_wear",
        "track_wetness",
        "tire_compound",
    ]
    importances = {
        name: round(float(imp), 4)
        for name, imp in zip(feature_names, rf.feature_importances_)
    }

    bundle = {"model": rf, "metrics": metrics, "importances": importances}
    joblib.dump(bundle, ARTIFACT_PATH)
    return {"metrics": metrics, "importances": importances, "validation": "GroupShuffleSplit(by=session)"}


def predict_lap_ml(setup: SetupParams, fuel_kg: float = 45.0, tire_wear: float = 88.0) -> Dict[str, object]:
    if not ARTIFACT_PATH.exists():
        train_and_evaluate()
    bundle = joblib.load(ARTIFACT_PATH)
    rf: RandomForestRegressor = bundle["model"]

    comp_idx = float(COMPOUND_TO_NUM.get(setup.tire_compound, 1))
    X_in = np.array([[
        setup.front_wing,
        setup.rear_wing,
        setup.suspension_stiffness,
        setup.brake_balance,
        setup.tire_pressure,
        fuel_kg,
        tire_wear,
        setup.track_wetness,
        comp_idx,
    ]], dtype=float)

    tree_preds = np.array([tree.predict(X_in)[0] for tree in rf.estimators_])
    mean_pred = float(np.mean(tree_preds))
    std_pred = float(np.std(tree_preds))

    return {
        "predicted_lap_sec": round(mean_pred, 3),
        "uncertainty_std_sec": round(std_pred, 3),
        "confidence_interval_95": [round(mean_pred - 1.96 * std_pred, 3), round(mean_pred + 1.96 * std_pred, 3)],
        "model_metrics": bundle["metrics"],
        "feature_importance": bundle["importances"],
        "provenance": "ML Prediction",
    }
