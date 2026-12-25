"""FastF1 historical session & telemetry adapter with persistent local disk cache."""
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException, Query

router = APIRouter(prefix="/api/v1/fastf1", tags=["FastF1"])

ROOT = Path(__file__).resolve().parents[3]
CACHE_DIR = Path(os.getenv("FASTF1_CACHE_DIR", ROOT / "data" / "cache" / "fastf1")).resolve()


def _get_fastf1():
    try:
        import fastf1  # type: ignore
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        fastf1.Cache.enable_cache(str(CACHE_DIR))
        return fastf1
    except ImportError as exc:
        raise HTTPException(
            status_code=503,
            detail="fastf1 package is not installed in the active Python environment.",
        ) from exc


@router.get("/health")
def fastf1_health() -> Dict[str, Any]:
    try:
        ff1 = _get_fastf1()
        return {
            "status": "ok",
            "version": getattr(ff1, "__version__", "unknown"),
            "cache_dir": str(CACHE_DIR),
            "cache_exists": CACHE_DIR.exists(),
        }
    except HTTPException as exc:
        return {"status": "unavailable", "detail": exc.detail, "cache_dir": str(CACHE_DIR)}


@router.get("/schedule/{year}")
def get_schedule(year: int) -> Dict[str, Any]:
    if not 2018 <= year <= 2026:
        raise HTTPException(422, "FastF1 schedule supported for 2018–2026")
    ff1 = _get_fastf1()
    try:
        sched = ff1.get_event_schedule(year, include_testing=False)
        cols = [c for c in ["RoundNumber", "Country", "Location", "OfficialEventName", "EventName", "EventDate", "EventFormat"] if c in sched.columns]
        records = sched[cols].to_dict(orient="records")
        for r in records:
            if "EventDate" in r and r["EventDate"] is not None:
                r["EventDate"] = str(r["EventDate"])
        return {
            "source": "FastF1",
            "year": year,
            "fetched": datetime.now(timezone.utc).isoformat(),
            "count": len(records),
            "events": records,
            "provenance": "Historical Measured / Official Schedule",
        }
    except Exception as exc:
        raise HTTPException(503, f"FastF1 schedule fetch failed: {exc}") from exc


@router.get("/session")
def get_session_summary(
    year: int = Query(2024, ge=2018, le=2026),
    event: str = Query("Monza", min_length=2, max_length=80),
    session_type: str = Query("R", pattern=r"^(FP1|FP2|FP3|Q|SQ|S|R)$"),
    driver: Optional[str] = Query(None, min_length=2, max_length=4),
) -> Dict[str, Any]:
    ff1 = _get_fastf1()
    try:
        session = ff1.get_session(year, event, session_type)
        session.load(laps=True, telemetry=bool(driver), weather=True, messages=False)
        laps = session.laps
        if driver:
            laps = laps.pick_drivers(driver.upper())
        summary_cols = [c for c in ["Driver", "DriverNumber", "LapNumber", "LapTime", "Compound", "TyreLife", "Stint", "Sector1Time", "Sector2Time", "Sector3Time", "TrackStatus"] if c in laps.columns]
        lap_rows = laps[summary_cols].head(200).copy()
        for col in ("LapTime", "Sector1Time", "Sector2Time", "Sector3Time"):
            if col in lap_rows.columns:
                lap_rows[col] = lap_rows[col].dt.total_seconds().round(3)
        weather_summary = None
        if hasattr(session, "weather_data") and session.weather_data is not None and not session.weather_data.empty:
            wd = session.weather_data
            weather_summary = {
                "air_temp_c_mean": round(float(wd["AirTemp"].mean()), 2) if "AirTemp" in wd else None,
                "track_temp_c_mean": round(float(wd["TrackTemp"].mean()), 2) if "TrackTemp" in wd else None,
                "humidity_pct_mean": round(float(wd["Humidity"].mean()), 2) if "Humidity" in wd else None,
                "rainfall_any": bool(wd["Rainfall"].any()) if "Rainfall" in wd else None,
            }
        return {
            "source": "FastF1",
            "event": str(session.event["EventName"]),
            "session": session_type,
            "year": year,
            "fetched": datetime.now(timezone.utc).isoformat(),
            "weather": weather_summary,
            "laps_returned": len(lap_rows),
            "laps": lap_rows.fillna(value=None).to_dict(orient="records"),
            "provenance": "Historical Measured (FastF1)",
        }
    except Exception as exc:
        raise HTTPException(503, f"FastF1 session load failed: {exc}") from exc
