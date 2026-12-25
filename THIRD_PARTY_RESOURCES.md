# DeltaZero — Third-Party Resources & Licensing

**Last Updated:** 2026-12-25

All original third-party archives in `F1/` are preserved untouched. Usage must comply with each resource's license and attribution requirements.

---

## 1. Datasets & Track Geometry

| Resource | Source / Origin | License / Terms | Notes |
|---|---|---|---|
| `F1/archive.zip` | Ergast / Kaggle F1 World Championship dataset (1950–2024) | Public dataset (check Kaggle/Ergast terms for commercial redistribution) | Historical race, lap, pit, qualifying, driver, constructor records. |
| `F1/archive (1).zip` | 2023–2026 F1 Lap & Telemetry CSVs | Historical motorsport telemetry export | Used for non-commercial research, analytics, and ML training. |
| `F1/archive (2).zip` | F1 2021 Game UDP Telemetry (`f1digest`) | Game telemetry dump | Excluded from real-world F1 statistical/ML models. |
| `F1/f1-circuits-master.zip` | `f1-circuits` GitHub repository | **MIT License** (`data/processed/LICENSE.md`) | GeoJSON track coordinates and championship location JSONs. |
| `F1/FIA 2027 F1 Regulations *.pdf` | FIA Published Regulations | Copyright FIA (reference / educational use) | Indexed locally for RAG citation; rights unverified for redistribution. |

---

## 2. 3D Car Models (`F1/F1 cars/`)

Per `F1/F1 cars/Sources and attribution.txt`:
- **Sketchfab Collection ("F1 Cars" by Dave Love)**: `https://sketchfab.com/Tyler_Dave/collections/f1-cars-df60e0fcb3416cba8087810d466104`
  - Checked model pages carry **CC Attribution (CC BY)** and require explicit credit to **Dave Love (Sketchfab)** in the application UI and documentation.
- **`2026_redbull_rb22.glb`**: Converted GLB file; license not shown in download dialog — marked as `Attribution / License Verification Pending` in the Car Asset Registry.

---

## 3. External APIs & Map Tiles

| Service | Usage | Terms / Limits |
|---|---|---|
| **FastF1** (`docs.fastf1.dev`) | Historical F1 timing & telemetry | MIT License; uses local disk cache; respect rate limits. |
| **Jolpica F1** (`api.jolpi.ca/ergast/f1/`) | Historical results, standings, schedules | Open-source Ergast-compatible API; rate-limited (~4 req/s, 500/hr). |
| **OpenF1** (`api.openf1.org/v1`) | Historical sessions, car_data, stints, race_control | Free for historical sessions; live data requires paid/authenticated access. |
| **Open-Meteo** (`api.open-meteo.com/v1`) | Weather forecast & historical reanalysis | Free for non-commercial use; air temperature only (not track temp). |
| **OpenFreeMap / OpenStreetMap** | MapLibre GL vector tiles | OpenFreeMap / ODbL (OSM); requires attribution in map control. |

---

## 4. Simulation & Software Repositories (`F1/*.zip`)

| Repository | License | Integration Status |
|---|---|---|
| `chrono-main.zip` (Project Chrono) | BSD-3-Clause | Source inspected; adapter + documented physics fallback provided. |
| `fastest-lap-main.zip` (Fastest-lap) | MIT License | Source inspected; adapter + documented numerical lap solver fallback provided. |
| `jolpica-f1-main.zip` | GPL-3.0 / Open Source | Reference inspected; hosted API used by default. |
| `openf1-main.zip` | AGPL-3.0 / Open Source | Reference inspected; hosted API used by default. |
