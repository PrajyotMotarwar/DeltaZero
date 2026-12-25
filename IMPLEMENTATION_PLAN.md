# DeltaZero — Upgrade Implementation Plan

**Tagline:** Every Millisecond Matters.  
**Target:** Production-oriented, data-driven AI-powered Formula 1 Race Intelligence, Simulation, Analytics, and Prediction Platform.

---

## Phased Execution Roadmap

1. **Phase 1 — Existing Project & Resource Audit** *(Complete)*
   - Audited workspace, `F1/` archives, `backend/`, `src/`, `data/processed/`, `tests/`, and `.env.example`.
   - Produced `PROJECT_AUDIT.md`, `DATA_INVENTORY.md`, and `THIRD_PARTY_RESOURCES.md`.

2. **Phase 2 — Project Structure & Dependency Cleanup**
   - Create modular directories: `ml/`, `simulation/`, `assets/cars/`, `infrastructure/{prometheus,grafana}`, `reports/`, `configs/`.
   - Fix `pytest` root execution (`pyproject.toml` / `pytest.ini`), clean up `oxlint` warnings, and optimize Vite chunk splitting.

3. **Phase 3 — Data Ingestion & Database Integration**
   - Upgrade ingestion pipeline to process all 14 tables from `F1/archive.zip` plus all 2023–2026 lap/tyre/stint/telemetry records from `F1/archive (1).zip` into partitioned Parquet (`data/processed/laps_telemetry/season=*/`).
   - Generate `DATA_QUALITY_REPORT.md` with exact record counts, missingness, outlier checks, and provenance tags.

4. **Phase 4 — API Integration & Historical Data Validation**
   - Preserve OpenF1, Jolpica, Open-Meteo adapters; add FastF1 integration (`backend/app/integrations/fastf1_client.py`) with persistent local cache (`./data/cache/fastf1`), health checks, and freshness metadata.

5. **Phase 5 — ML Feature Engineering, Training, Evaluation & Registration**
   - Train real models on `archive.zip` + `archive (1).zip` (chronological / race-grouped splits, zero target leakage):
     - **Model A**: Lap Time Prediction (Ridge, RandomForest, XGBoost, LightGBM)
     - **Model B**: Tyre Degradation & Useful Stint Length Prediction
     - **Model D**: Race Outcome Probability (Win / Podium / Points with Brier score calibration)
     - **Model E**: Safety Car / Caution Probability (historical race control / DNF / incident proxies)
     - **Model F**: Telemetry Anomaly Detection (Statistical Z-score + Isolation Forest on real telemetry)
     - **Model G**: Driver Performance Analytics (Qualifying pace, Race pace, Consistency, Tyre management)
     - **Model H**: Fuel Consumption Estimation (physics-informed estimator, labeled as estimate)
   - Log experiments to local MLflow (when enabled) and JSON registry; generate `TRAINING_REPORT.md`, `MODEL_EVALUATION_REPORT.md`, `MODEL_REGISTRY.md`.

6. **Phase 6 — 3D Car Models & Vehicle Dynamics / Lap Simulation**
   - Extract 4x 2026 GLB car models (`2026_redbull_rb22.glb`, `f1_2026_amr26.glb`, `f1_2026_mcl40.glb`, `f1_2026_r26.glb`) to `public/assets/cars/` + build full 22-car Asset Registry.
   - Upgrade `CarModel3D.tsx` & `GarageView.tsx` to load real GLBs via `@react-three/drei` `useGLTF` with side-by-side comparison, camera presets, fullscreen, and attribution.
   - Implement `simulation/` adapters for Project Chrono & Fastest-lap with transparent numerical vehicle dynamics & lap simulation fallback + `SIMULATION_VALIDATION.md`.

7. **Phase 7 — Monte Carlo Race Simulation & Strategy Optimization**
   - Upgrade `jobs.py` / `simulation/race_simulation/` with pit-stop strategy optimization, traffic/SC/VSC/weather scenarios, sensitivity analysis, and historical race validation.

8. **Phase 8 — AI Race Engineer & Tool Integration**
   - Upgrade `backend/app/agents/graph.py` & `engineer.py` with DuckDB query tools, ML inference tools, simulation tools, pgvector/SQLite RAG, prompt-injection guardrails, and source/uncertainty citations.

9. **Phase 9 — Interactive Frontend & Backend Connectivity**
   - Connect all views (`CommandCentreView`, `GarageView`, `CircuitView`, `TelemetryPanel`, `StrategyView`, `F1DataLabView`, `AIStudioView`, `Operations`, `History`) to real backend endpoints, add ML Intelligence Center & Data Management controls, and enforce provenance labels.

10. **Phase 10 — Docker, MLflow, Prometheus, Grafana & Langfuse**
    - Add Prometheus `/metrics` middleware, `infrastructure/prometheus/prometheus.yml`, `infrastructure/grafana/` dashboards, and profile-based `docker-compose.yml` (`core`, `postgres`, `tracking`, `monitoring`).

11. **Phase 11 & 12 — Testing, Security, CI/CD & Documentation**
    - Expand `backend/tests/`, run `pytest`, `npm run lint`, `npm run build`, Playwright E2E checks, update GitHub Actions CI, and finalize all documentation (`README.md`, `ARCHITECTURE.md`, `API_DOCUMENTATION.md`, `TEST_REPORT.md`, `CHANGELOG.md`, etc.).
