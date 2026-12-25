# DeltaZero — Model Evaluation Report

**Generated:** 2026-12-25T09:46:59.859948+00:00

## model_a_lap_time
- **Selected Model:** `ridge_baseline` (Previous-lap baseline MAE: `0.8884s`)
```json
{
  "ridge_baseline": {
    "val_mae": 0.8859,
    "test_mae": 0.9531,
    "test_rmse": 1.7462,
    "test_r2": 0.9711
  },
  "random_forest": {
    "val_mae": 1.1945,
    "test_mae": 1.0434,
    "test_rmse": 1.7427,
    "test_r2": 0.9712
  },
  "xgboost": {
    "val_mae": 7.1229,
    "test_mae": 5.9429,
    "test_rmse": 6.5541,
    "test_r2": 0.5931
  },
  "lightgbm": {
    "val_mae": 1.3138,
    "test_mae": 1.2402,
    "test_rmse": 1.8566,
    "test_r2": 0.9674
  }
}
```

## model_b_tyre_degradation
```json
{
  "ridge_mae": 0.9537,
  "rf_mae": 1.024,
  "rf_rmse": 1.5042,
  "rf_r2": -0.1513
}
```

## model_d_race_outcome
```json
{
  "is_win": {
    "best_model": "LogisticRegression",
    "brier_score": 0.0345,
    "log_loss": 0.1241,
    "base_rate": 0.0506
  },
  "is_podium": {
    "best_model": "LogisticRegression",
    "brier_score": 0.0708,
    "log_loss": 0.2311,
    "base_rate": 0.1519
  },
  "is_points": {
    "best_model": "LogisticRegression",
    "brier_score": 0.1241,
    "log_loss": 0.4017,
    "base_rate": 0.5042
  }
}
```

## model_e_incident_risk
```json
{
  "test_2024_brier": 0.2932,
  "global_historical_rate": 0.652
}
```

## model_f_telemetry_anomaly
```json
{
  "iforest_test_anomaly_rate": 0.1814,
  "zscore_3_5_rate": 0.122
}
```

## model_g_driver_analytics
