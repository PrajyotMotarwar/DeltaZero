"""Unified F1 data ingestion pipeline for DeltaZero.

Ingests:
1. F1/archive.zip (all 14 Ergast/Kaggle historical CSVs, 1950-2024) -> data/processed/*.parquet + laps/season=*
2. F1/archive (1).zip (33 event CSVs, 2023-2026 real telemetry + compound/tyre_age/stint) -> data/processed/telemetry_laps/season=*
3. F1/f1-circuits-master.zip (GeoJSON track layouts + championship locations) -> data/processed/tracks.json
4. Generates DATA_QUALITY_REPORT.md with exact record counts, nulls, outliers, and provenance.
"""
import csv
import io
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from zipfile import ZipFile

import duckdb
import pyarrow as pa
import pyarrow.csv as pacsv
import pyarrow.parquet as pq

ROOT = Path(__file__).resolve().parents[1]
F1_DIR = Path(os.getenv("F1_RESOURCES_DIR", ROOT / "F1")).resolve()
DATA_DIR = Path(os.getenv("PARQUET_DATA_DIR", ROOT / "data" / "processed")).resolve()
REPORT_PATH = ROOT / "DATA_QUALITY_REPORT.md"

ARCHIVE_TABLES = [
    "races", "circuits", "drivers", "results", "constructors",
    "lap_times", "pit_stops", "qualifying", "driver_standings",
    "constructor_standings", "constructor_results", "seasons",
    "sprint_results", "status",
]


def ingest_ergast_archive(f1_dir: Path, data_dir: Path) -> list[dict]:
    stats = []
    with ZipFile(f1_dir / "archive.zip") as src, duckdb.connect() as db:
        for name in ARCHIVE_TABLES:
            table = pacsv.read_csv(
                src.open(f"{name}.csv"),
                convert_options=pacsv.ConvertOptions(null_values=["\\N", ""], strings_can_be_null=True),
            )
            raw_rows = table.num_rows
            db.register("incoming", table)
            clean = db.sql("SELECT DISTINCT * FROM incoming").to_arrow_table()
            dedup_rows = clean.num_rows
            pq.write_table(clean, data_dir / f"{name}.parquet", compression="zstd")
            stats.append({
                "source": "F1/archive.zip",
                "table": name,
                "raw_rows": raw_rows,
                "clean_rows": dedup_rows,
                "duplicates_removed": raw_rows - dedup_rows,
                "provenance": "Historical Official Statistics (1950-2024)",
            })
            print(f"[archive.zip] {name}: {dedup_rows} rows (removed {raw_rows - dedup_rows} dups)")

        for name in ("races", "lap_times", "results", "drivers", "constructors", "circuits"):
            db.read_parquet(str(data_dir / f"{name}.parquet")).create_view(name)

        laps = db.sql("""
            SELECT raceId, year AS season, driverId, lap, position, milliseconds / 1000.0 AS seconds
            FROM lap_times
            JOIN races USING(raceId)
            WHERE milliseconds > 0 AND milliseconds < 3600000 AND lap > 0
        """).to_arrow_table()
        pq.write_to_dataset(
            laps, data_dir / "laps", partition_cols=["season"],
            basename_template="part-{i}.parquet", compression="zstd",
            existing_data_behavior="delete_matching",
        )

        races = db.sql("""
            SELECT raceId, year, round, date, races.name, circuitId, lat, lng
            FROM races
            JOIN circuits USING(circuitId)
            WHERE raceId IN (SELECT raceId FROM results)
            ORDER BY date DESC
        """).df()
        races.to_json(data_dir / "calendar.json", orient="records", date_format="iso")
    return stats


def ingest_telemetry_archive(f1_dir: Path, data_dir: Path) -> dict:
    """Streams F1/archive (1).zip into partitioned lap+telemetry-summary Parquet without loading full JSONs into RAM."""
    csv.field_size_limit(10_000_000)
    out_root = data_dir / "telemetry_laps"
    out_root.mkdir(parents=True, exist_ok=True)

    rows_by_season: dict[int, list[dict]] = {}
    total_raw = 0
    valid_laps = 0
    missing_duration = 0
    outlier_duration = 0
    replay_saved = (data_dir / "replay.json").exists()

    with ZipFile(f1_dir / "archive (1).zip") as src:
        csv_names = sorted(n for n in src.namelist() if n.endswith(".csv"))
        for fname in csv_names:
            file_rows = 0
            with src.open(fname) as stream:
                reader = csv.DictReader(io.TextIOWrapper(stream, encoding="utf-8", errors="replace"))
                for row in reader:
                    total_raw += 1
                    file_rows += 1
                    dur_str = row.get("lap_duration", "")
                    if not dur_str:
                        missing_duration += 1
                        continue
                    try:
                        dur = float(dur_str)
                        season = int(row["season"])
                        lap_num = int(row["lap_number"])
                    except (ValueError, KeyError):
                        missing_duration += 1
                        continue
                    if not (35.0 <= dur <= 300.0):
                        outlier_duration += 1
                        continue

                    tyre_age = None
                    try:
                        tyre_age = int(float(row["tyre_age"])) if row.get("tyre_age") else None
                    except ValueError:
                        tyre_age = None
                    stint_num = None
                    try:
                        stint_num = int(float(row["stint_number"])) if row.get("stint_number") else None
                    except ValueError:
                        stint_num = None

                    max_speed = mean_speed = max_rpm = full_throttle_pct = brake_pct = drs_pct = None
                    sample_count = 0
                    telem_raw = row.get("telemetry", "")
                    if telem_raw:
                        try:
                            pts = json.loads(telem_raw)
                            if isinstance(pts, list) and pts:
                                sample_count = len(pts)
                                speeds = [p["speed"] for p in pts if isinstance(p.get("speed"), (int, float))]
                                rpms = [p["rpm"] for p in pts if isinstance(p.get("rpm"), (int, float))]
                                throttles = [p["throttle"] for p in pts if isinstance(p.get("throttle"), (int, float))]
                                brakes = [p["brake"] for p in pts if isinstance(p.get("brake"), (int, float))]
                                drs_vals = [p["drs"] for p in pts if isinstance(p.get("drs"), (int, float))]
                                if speeds:
                                    max_speed = float(max(speeds))
                                    mean_speed = float(sum(speeds) / len(speeds))
                                if rpms:
                                    max_rpm = float(max(rpms))
                                if throttles:
                                    full_throttle_pct = float(sum(1 for t in throttles if t >= 95) / len(throttles) * 100.0)
                                if brakes:
                                    brake_pct = float(sum(1 for b in brakes if b > 0) / len(brakes) * 100.0)
                                if drs_vals:
                                    drs_pct = float(sum(1 for d in drs_vals if d >= 10) / len(drs_vals) * 100.0)
                                if not replay_saved and season >= 2024 and len(pts) > 50 and pts[-1].get("t", 0) > 50:
                                    meta_row = {k: v for k, v in row.items() if k != "telemetry"}
                                    (data_dir / "replay.json").write_text(json.dumps(dict(meta_row, points=pts)))
                                    replay_saved = True
                        except (json.JSONDecodeError, TypeError):
                            pass

                    valid_laps += 1
                    rows_by_season.setdefault(season, []).append({
                        "season": season,
                        "event_name": row.get("event_name", ""),
                        "circuit": row.get("circuit", ""),
                        "session_type": row.get("session_type", ""),
                        "driver": row.get("driver", ""),
                        "driver_number": int(row["driver_number"]) if str(row.get("driver_number", "")).isdigit() else None,
                        "lap_number": lap_num,
                        "lap_duration": dur,
                        "compound": (row.get("compound") or "UNKNOWN").upper(),
                        "tyre_age": tyre_age,
                        "stint_number": stint_num,
                        "sample_count": sample_count,
                        "max_speed": max_speed,
                        "mean_speed": mean_speed,
                        "max_rpm": max_rpm,
                        "full_throttle_pct": full_throttle_pct,
                        "brake_pct": brake_pct,
                        "drs_pct": drs_pct,
                        "source_file": fname,
                    })
            print(f"[archive (1).zip] {fname}: {file_rows} raw rows")

    for season, srows in sorted(rows_by_season.items()):
        sdir = out_root / f"season={season}"
        sdir.mkdir(parents=True, exist_ok=True)
        table = pa.Table.from_pylist(srows)
        pq.write_table(table, sdir / "part-0.parquet", compression="zstd")
        print(f"  -> Wrote telemetry_laps/season={season}: {len(srows)} valid laps")

    return {
        "files_processed": len(csv_names),
        "total_raw_rows": total_raw,
        "valid_laps": valid_laps,
        "missing_or_invalid_duration": missing_duration,
        "outlier_duration_filtered": outlier_duration,
        "seasons": sorted(rows_by_season.keys()),
    }


def ingest_circuits(f1_dir: Path, data_dir: Path) -> int:
    with ZipFile(f1_dir / "f1-circuits-master.zip") as src:
        features = [
            json.loads(src.read(n))["features"][0]
            for n in sorted(src.namelist())
            if "/circuits/" in n and n.endswith(".geojson")
        ]
        (data_dir / "tracks.json").write_text(json.dumps(features))
        (data_dir / "LICENSE.md").write_bytes(src.read("f1-circuits-master/LICENSE.md"))
    return len(features)


def write_quality_report(ergast_stats: list[dict], telem_stats: dict, circuit_count: int) -> None:
    lines = [
        "# DeltaZero — Data Quality Report",
        "",
        f"**Generated:** {datetime.now(timezone.utc).isoformat()}",
        "",
        "## 1. Historical Statistics (`F1/archive.zip`, 1950–2024)",
        "",
        "| Table | Raw Rows | Clean Rows | Duplicates Removed | Provenance |",
        "|---|---:|---:|---:|---|",
    ]
    for s in ergast_stats:
        lines.append(f"| `{s['table']}` | {s['raw_rows']:,} | {s['clean_rows']:,} | {s['duplicates_removed']:,} | {s['provenance']} |")

    lines.extend([
        "",
        "## 2. Historical Telemetry & Tyre/Stint Dataset (`F1/archive (1).zip`, 2023–2026)",
        "",
        f"- **CSV files processed:** {telem_stats['files_processed']}",
        f"- **Total raw lap rows:** {telem_stats['total_raw_rows']:,}",
        f"- **Valid laps ingested (35s <= lap_duration <= 300s):** {telem_stats['valid_laps']:,}",
        f"- **Missing/unparseable lap duration:** {telem_stats['missing_or_invalid_duration']:,}",
        f"- **Outlier lap duration filtered (<35s or >300s, e.g. in/out/SC/red-flag laps):** {telem_stats['outlier_duration_filtered']:,}",
        f"- **Seasons covered:** {', '.join(map(str, telem_stats['seasons']))}",
        "- **Provenance:** Historical Measured Telemetry & Timing (partitioned Parquet at `data/processed/telemetry_laps/season=*`).",
        "",
        "## 3. Geographic Circuit Layouts (`F1/f1-circuits-master.zip`)",
        "",
        f"- **Circuits ingested:** {circuit_count} GeoJSON track layouts (`data/processed/tracks.json`, MIT License).",
        "",
        "## 4. Excluded Datasets & Data Separation",
        "",
        "- **`F1/archive (2).zip` (`weather.csv` / `weather.json`)**: Inspected and identified as **F1 2021 Codemasters game UDP telemetry packets** (`M_PACKET_FORMAT`, `M_SESSION_UID`). Strictly excluded from real-world FIA historical analytics and ML training.",
    ])
    REPORT_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote {REPORT_PATH}")


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    ergast_stats = ingest_ergast_archive(F1_DIR, DATA_DIR)
    circuit_count = ingest_circuits(F1_DIR, DATA_DIR)
    telem_stats = ingest_telemetry_archive(F1_DIR, DATA_DIR)
    write_quality_report(ergast_stats, telem_stats, circuit_count)


if __name__ == "__main__":
    main()
