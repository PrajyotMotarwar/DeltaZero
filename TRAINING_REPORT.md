# DeltaZero — ML Training Report

**Generated:** 2026-12-25T09:46:59.859948+00:00

## model_a_lap_time
- **Target:** lap_duration (seconds)
- **Split:** Chronological by event (20 train / 4 val / 5 test events)
- **Dataset Sizes:** `{'train': 18114, 'val': 3993, 'test': 5077}`
- **Training Duration:** 4.24s
- **Artifact:** `ml\artifacts\lap_time_model.joblib`

## model_b_tyre_degradation
- **Target:** deg_delta_sec (estimated lap-time degradation vs stint best, NOT physical tread wear)
- **Dataset Sizes:** `{'train': 42682, 'test': 11348}`
- **Training Duration:** 0.64s
- **Artifact:** `ml\artifacts\tyre_degradation_model.joblib`

## model_d_race_outcome
- **Target:** Win / Podium / Points calibrated probabilities
- **Split:** Train 2014-2022, Val 2023, Held-out Test 2024
- **Dataset Sizes:** `{'train': 3640, 'val': 437, 'test': 474}`
- **Training Duration:** 0.54s
- **Artifact:** `ml\artifacts\race_outcome_model.joblib`

## model_e_incident_risk
- **Target:** Probabilistic race incident-DNF likelihood (calibrated uncertainty, NOT deterministic prediction)
- **Dataset Sizes:** `{'train_races': 204, 'test_races_2024': 24}`
- **Training Duration:** 0.06s
- **Artifact:** `ml\artifacts\incident_risk_model.joblib`

## model_f_telemetry_anomaly
- **Target:** Statistical telemetry outlier detection (NOT mechanical failure diagnosis)
- **Dataset Sizes:** `{'train': 17404, 'test_2026': 122912}`
- **Training Duration:** 1.22s
- **Artifact:** `ml\artifacts\telemetry_anomaly_model.joblib`

## model_g_driver_analytics
- **Target:** Driver Performance Aggregation
- **Artifact:** `ml\artifacts\driver_analytics.json`
