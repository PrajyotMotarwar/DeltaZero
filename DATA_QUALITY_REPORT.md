# DeltaZero — Data Quality Report

**Generated:** 2026-12-25T09:45:43.557570+00:00

## 1. Historical Statistics (`F1/archive.zip`, 1950–2024)

| Table | Raw Rows | Clean Rows | Duplicates Removed | Provenance |
|---|---:|---:|---:|---|
| `races` | 1,125 | 1,125 | 0 | Historical Official Statistics (1950-2024) |
| `circuits` | 77 | 77 | 0 | Historical Official Statistics (1950-2024) |
| `drivers` | 861 | 861 | 0 | Historical Official Statistics (1950-2024) |
| `results` | 26,759 | 26,759 | 0 | Historical Official Statistics (1950-2024) |
| `constructors` | 212 | 212 | 0 | Historical Official Statistics (1950-2024) |
| `lap_times` | 589,081 | 589,081 | 0 | Historical Official Statistics (1950-2024) |
| `pit_stops` | 11,371 | 11,371 | 0 | Historical Official Statistics (1950-2024) |
| `qualifying` | 10,494 | 10,494 | 0 | Historical Official Statistics (1950-2024) |
| `driver_standings` | 34,863 | 34,863 | 0 | Historical Official Statistics (1950-2024) |
| `constructor_standings` | 13,391 | 13,391 | 0 | Historical Official Statistics (1950-2024) |
| `constructor_results` | 12,625 | 12,625 | 0 | Historical Official Statistics (1950-2024) |
| `seasons` | 75 | 75 | 0 | Historical Official Statistics (1950-2024) |
| `sprint_results` | 360 | 360 | 0 | Historical Official Statistics (1950-2024) |
| `status` | 139 | 139 | 0 | Historical Official Statistics (1950-2024) |

## 2. Historical Telemetry & Tyre/Stint Dataset (`F1/archive (1).zip`, 2023–2026)

- **CSV files processed:** 32
- **Total raw lap rows:** 163,414
- **Valid laps ingested (35s <= lap_duration <= 300s):** 143,118
- **Missing/unparseable lap duration:** 19,390
- **Outlier lap duration filtered (<35s or >300s, e.g. in/out/SC/red-flag laps):** 906
- **Seasons covered:** 2023, 2024, 2025, 2026
- **Provenance:** Historical Measured Telemetry & Timing (partitioned Parquet at `data/processed/telemetry_laps/season=*`).

## 3. Geographic Circuit Layouts (`F1/f1-circuits-master.zip`)

- **Circuits ingested:** 40 GeoJSON track layouts (`data/processed/tracks.json`, MIT License).

## 4. Excluded Datasets & Data Separation

- **`F1/archive (2).zip` (`weather.csv` / `weather.json`)**: Inspected and identified as **F1 2021 Codemasters game UDP telemetry packets** (`M_PACKET_FORMAT`, `M_SESSION_UID`). Strictly excluded from real-world FIA historical analytics and ML training.
