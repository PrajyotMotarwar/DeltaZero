# DeltaZero — API Documentation

Base URL: `/api/v1` (Interactive OpenAPI docs at `/docs`)

## Core & Health
- `GET /api/v1/health` — Backend health and AI provider status
- `GET /metrics` — Prometheus metrics exposition

## Historical Data & External Integrations
- `GET /api/v1/history/calendar` — Historical F1 race calendar (1950–2024)
- `GET /api/v1/history/tracks` — GeoJSON circuit layouts (`f1-circuits-master`)
- `GET /api/v1/history/race/{race_id}` — Race results & lap stats via DuckDB
- `GET /api/v1/data/status` — Parquet table & `telemetry_laps` record counts
- `GET /api/v1/fastf1/health` — FastF1 cache status
- `GET /api/v1/fastf1/schedule/{year}` — FastF1 official event schedule
- `GET /api/v1/fastf1/session` — FastF1 session laps & weather
- `GET /api/v1/openf1/{resource}` — OpenF1 historical endpoints (cached)
- `GET /api/v1/jolpica/{season}/{resource}` — Jolpica-F1 historical endpoints (cached)
- `GET /api/v1/weather` — Open-Meteo forecast & historical air weather

## Machine Learning Intelligence
- `GET /api/v1/ml/registry` — Trained model inventory & metadata
- `GET /api/v1/ml/driver-analytics` — 2022–2024 driver performance metrics
- `POST /api/v1/ml/lap-time` — Model A: Lap time prediction + 95% CI
- `POST /api/v1/ml/tyre-degradation` — Model B: Estimated lap-time degradation
- `POST /api/v1/ml/race-outcome` — Model D: Win / Podium / Points probabilities
- `POST /api/v1/ml/telemetry-anomaly` — Model F: IsolationForest + Z-score anomaly check
- `POST /api/v1/ml/fuel-estimate` — Model H: Physics-informed fuel burn estimate

## 3D Cars & Physics Simulation
- `GET /api/v1/cars/registry` — 22-car asset registry (4 featured 2026 GLBs)
- `POST /api/v1/simulation/vehicle-dynamics` — Chrono / 4-DOF vehicle dynamics solver
- `POST /api/v1/simulation/lap-profile` — Fastest-lap / QSS speed-profile solver
- `POST /api/v1/simulations` — Submit async Monte Carlo strategy comparison (20–10,000 runs)
- `GET /api/v1/simulations/{job_id}` — Poll simulation progress & results

## AI Race Engineer & Knowledge
- `POST /api/v1/ai/ask` — LangGraph Race Engineer with DuckDB, ML, & sanitized RAG tools
- `GET /api/v1/knowledge` — Search indexed FIA 2027 regulation passages
