# Changelog

## 2026-12-25 — DeltaZero Platform Upgrade
- **Data Ingestion:** Added `scripts/ingest_f1_data.py` ingesting all 14 Ergast/Kaggle tables (`F1/archive.zip`), 143,118 valid real telemetry laps from `F1/archive (1).zip` (2023–2026) into partitioned Parquet, and 40+ GeoJSON circuits. Excluded F1 2021 game UDP dump (`F1/archive (2).zip`) from real-world F1 models.
- **ML Pipeline:** Added `ml/pipelines/train_all_models.py` training and evaluating Model A (Lap Time), Model B (Tyre Degradation), Model D (Race Outcome Probabilities), Model E (Incident Risk), Model F (Telemetry Anomaly Detection), and Model G (Driver Analytics) on real F1 data with chronological/event splits and zero target leakage.
- **3D Cars & Physics:** Extracted 4x 2026 GLB car models (`RB22`, `MCL40`, `AMR26`, `Audi R26`) to `public/assets/cars/`, built 22-car `assets/cars/registry.json`, upgraded `GarageView.tsx` with `GlbCarMesh.tsx` (side-by-side compare + fullscreen), and added `chrono_adapter.py` & `fastest_lap_adapter.py`.
- **Integrations & Observability:** Added FastF1 client (`backend/app/integrations/fastf1_client.py`), Prometheus `/metrics` middleware (`backend/app/core/metrics.py`), Grafana dashboard (`infrastructure/grafana/dashboards/deltazero_overview.json`), and `monitoring` profile in `docker-compose.yml`.
- **AI Guardrails:** Added DuckDB historical context & prompt-injection sanitization in `backend/app/agents/`.
- **Testing & Docs:** Added `pytest.ini`, `tests/test_upgrade_suite.py`, `PROJECT_AUDIT.md`, `DATA_INVENTORY.md`, `DATA_QUALITY_REPORT.md`, `TRAINING_REPORT.md`, `MODEL_EVALUATION_REPORT.md`, `MODEL_REGISTRY.md`, `SIMULATION_VALIDATION.md`, `THIRD_PARTY_RESOURCES.md`, and `API_DOCUMENTATION.md`.
