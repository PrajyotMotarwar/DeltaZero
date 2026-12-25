# DeltaZero — Data Inventory

**Last Updated:** 2026-12-25  
**Source Directory:** `d:\Project\AI\DeltaZero\F1`  
**Processed Directory:** `d:\Project\AI\DeltaZero\data\processed`

---

## 1. Raw Datasets in `F1/`

| Resource | Format | Size | Provenance / Classification | Contents & Usability |
|---|---|---|---|---|
| `F1/archive.zip` | ZIP (14 CSVs) | 6.59 MB | **Historical Measured / Official Statistics** (1950–2024) | `races.csv`, `circuits.csv`, `drivers.csv`, `constructors.csv`, `results.csv`, `qualifying.csv`, `lap_times.csv`, `pit_stops.csv`, `driver_standings.csv`, `constructor_standings.csv`, `constructor_results.csv`, `seasons.csv`, `sprint_results.csv`, `status.csv`. |
| `F1/archive (1).zip` | ZIP (33 CSVs) | 719.17 MB | **Historical Measured Telemetry & Lap Data** (2023–2026) | Per-event CSVs (`2024_australian_grand_prix.csv`, `2025_*`, `2026_*`) with `season`, `event_name`, `circuit`, `session_type`, `driver`, `driver_number`, `lap_number`, `lap_time`, `lap_duration`, `compound`, `tyre_age`, `stint_number`, and JSON `telemetry` (`t`, `speed`, `throttle`, `brake`, `gear`, `rpm`, `drs`, `x`, `y`, `z`). |
| `F1/archive (2).zip` | ZIP (CSV + JSON) | 108.15 MB (8.75 GB raw) | **Game / Synthetic Telemetry** (F1 2021 Codemasters UDP) | `weather.csv` (733 MB) & `weather.json` (8.02 GB). Contains `M_PACKET_FORMAT`, `M_GAME_MAJOR_VERSION`, `M_SESSION_UID`, `"f1digest"`. **Excluded from real-world F1 ML training.** |
| `F1/f1-circuits-master.zip` | ZIP (GeoJSON + JSON) | 97.47 KB | **Geographic / Track Geometry** | 40+ circuit `.geojson` track layouts + `f1-locations-2020..2026.json` + `LICENSE.md` (MIT). |
| `F1/f1-2026-bahrain-testing-day-2-metadata.json` | JSON (Croissant) | 114.50 KB | **Dataset Metadata** | Schema/metadata descriptor for 2026 Bahrain testing Day 2 dataset. |
| `F1/FIA 2027 F1 Regulations - Section A..F.pdf` | 6 PDFs | 10.26 MB | **Regulatory Documents** | 2027 FIA Formula 1 Regulations (General Provisions, Sporting, Technical, Financial Teams, Financial PU, Operational). |
| `F1/OpenF1 API endpoints - full documentation.docx` | DOCX | 111.53 KB | **API Documentation** | Reference documentation for OpenF1 endpoints. |

---

## 2. 3D Car Models in `F1/F1 cars/`

Total: **22 car archives/models** + `Sources and attribution.txt`:
- **2026 Regulation Cars (4 models)**:
  1. `2026_redbull_rb22.glb` (30.73 MB) — standalone GLB
  2. `2026-aston-martin-amr26.zip` (59.80 MB) — contains `source/f1_2026_amr26.glb` + PNG textures
  3. `2026-audi-r26.zip` (61.98 MB) — contains `source/f1_2026_r26.glb` + PNG textures
  4. `2026-mclaren-mcl40.zip` (55.24 MB) — contains `source/f1_2026_mcl40.glb` + PNG textures
- **Historical & Special Models (18 archives)**:
  - `1949-ferrari-166-fl.zip`, `1965-honda-ra272.zip`, `1967-ferrari-312.zip`, `1972-lotus-72d.zip`, `1972-tyrrell-002.zip`, `1975-fittipaldi-fd02.zip`, `1976-ferrari-312t.zip`, `1978-brabham-bt46b.zip`, `1979-williams-fw07.zip`, `1981-lotus-88.zip` (+ duplicate `(1).zip`), `1983-mclaren-mp41.zip`, `1983-williams-fw08c.zip`, `1997-williams-fw19.zip`, `2000-ferrari-f2000.zip`, `2009-renault-r29.zip`, `2018-ferrari-sf71h.zip` (`source/acr_ferrari_sf71h.glb`), `centreline-downwash-generating-wing-on-redbull.zip`, `redbull-rb7-at-showrun.zip`.

---

## 3. Downloaded Source Repositories in `F1/`

| Archive | Size | Purpose |
|---|---|---|
| `F1/jolpica-f1-main.zip` | 1.24 MB | Jolpica-F1 Django/DRF API source code (Ergast successor) |
| `F1/openf1-main.zip` | 274.31 KB | OpenF1 open-source F1 data API & docs |
| `F1/fastest-lap-main.zip` | 110.06 MB | Fastest-lap C++ optimal lap-time & racing-line simulator |
| `F1/chrono-main.zip` | 611.24 MB | Project Chrono C++ multibody vehicle dynamics engine |
| `F1/faster-whisper-master.zip` | 21.39 MB | Faster-Whisper local speech-to-text (optional) |
| `F1/piper1-gpl-main.zip` | 25.59 MB | Piper local text-to-speech (optional) |

---

## 4. Currently Processed Data in `data/processed/`

- Parquet tables: `circuits.parquet`, `constructors.parquet`, `constructor_standings.parquet`, `drivers.parquet`, `driver_standings.parquet`, `lap_times.parquet`, `pit_stops.parquet`, `qualifying.parquet`, `races.parquet`, `results.parquet`, and `laps/season=1996..2024/part-0.parquet`.
- Missing from `data/processed/`: `seasons.parquet`, `status.parquet`, `sprint_results.parquet`, `constructor_results.parquet`, and all 2023–2026 lap/tyre/telemetry data from `F1/archive (1).zip`.
