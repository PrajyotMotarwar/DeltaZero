from dataclasses import dataclass
import math
import random
from typing import Dict, List, Literal

TireCompound = Literal["soft", "medium", "hard", "intermediate", "wet"]

COMPOUND_SPECS: Dict[str, Dict[str, float]] = {
    "soft": {"base_grip": 1.09, "wear_per_lap": 3.4, "opt_min": 90.0, "opt_max": 112.0, "wet_peak": 0.0},
    "medium": {"base_grip": 1.00, "wear_per_lap": 2.1, "opt_min": 85.0, "opt_max": 105.0, "wet_peak": 0.0},
    "hard": {"base_grip": 0.93, "wear_per_lap": 1.35, "opt_min": 80.0, "opt_max": 100.0, "wet_peak": 0.0},
    "intermediate": {"base_grip": 0.91, "wear_per_lap": 2.2, "opt_min": 55.0, "opt_max": 82.0, "wet_peak": 42.0},
    "wet": {"base_grip": 0.84, "wear_per_lap": 2.0, "opt_min": 40.0, "opt_max": 68.0, "wet_peak": 82.0},
}

BASE_CAR_MASS_KG = 798.0
AIR_DENSITY = 1.225
MAX_ENGINE_POWER_W = 735_000.0


@dataclass
class SetupParams:
    front_wing: float = 22.0
    rear_wing: float = 24.0
    suspension_stiffness: float = 6.0
    brake_balance: float = 56.0
    tire_pressure: float = 22.0
    tire_compound: str = "medium"
    track_wetness: float = 0.0


def compute_aero_forces(setup: SetupParams, speed_ms: float) -> Dict[str, float]:
    fw_norm = max(0.0, min(1.0, setup.front_wing / 45.0))
    rw_norm = max(0.0, min(1.0, setup.rear_wing / 45.0))

    floor_cla = 1.95
    front_cla = 0.55 + fw_norm * 1.15
    rear_cla = 0.70 + rw_norm * 1.35
    cl_a = floor_cla + front_cla + rear_cla

    base_cda = 0.68
    cd_a = base_cda + 0.14 * fw_norm + 0.36 * rw_norm + 0.12 * rw_norm * rw_norm

    q = 0.5 * AIR_DENSITY * speed_ms * speed_ms
    front_df = q * (front_cla + floor_cla * 0.44)
    rear_df = q * (rear_cla + floor_cla * 0.56)
    downforce_n = front_df + rear_df
    drag_n = q * cd_a
    aero_balance = (front_df / downforce_n * 100.0) if downforce_n > 1.0 else 45.0

    return {
        "downforce_n": round(downforce_n, 2),
        "drag_n": round(drag_n, 2),
        "aero_balance_pct": round(aero_balance, 2),
        "cl_a": round(cl_a, 4),
        "cd_a": round(cd_a, 4),
    }


def compute_grip_factor(setup: SetupParams, tire_wear_remaining: float = 88.0) -> Dict[str, float]:
    spec = COMPOUND_SPECS.get(setup.tire_compound, COMPOUND_SPECS["medium"])
    w = max(0.0, min(100.0, setup.track_wetness))

    if spec["wet_peak"] == 0.0:
        wet_mult = max(0.42, 1.0 - math.pow(w / 100.0, 1.35) * 0.62)
    else:
        dist = abs(w - spec["wet_peak"])
        tol = 38.0
        wet_mult = max(0.68, 1.0 - (dist / tol) * 0.18) * (0.96 - (w / 100.0) * 0.14)

    used_frac = max(0.0, 1.0 - tire_wear_remaining / 100.0)
    wear_mult = 1.0 - used_frac * 0.09 if tire_wear_remaining > 25.0 else 0.93 - ((25.0 - tire_wear_remaining) / 25.0) * 0.22

    ideal_stiff = 4.0 if w > 30.0 else 6.5
    stiff_mult = 1.0 - abs(setup.suspension_stiffness - ideal_stiff) * 0.007
    press_mult = 1.0 - abs(setup.tire_pressure - 22.0) * 0.008

    lock_threshold = 61.0 - (w / 100.0) * 3.0
    front_lock_risk = max(0.0, min(1.0, (setup.brake_balance - lock_threshold) / 9.0))

    total_grip = spec["base_grip"] * wear_mult * wet_mult * stiff_mult * press_mult
    return {
        "total_grip": total_grip,
        "wet_multiplier": wet_mult,
        "front_lock_risk": front_lock_risk,
    }


def predict_lap_performance(
    setup: SetupParams, fuel_kg: float = 45.0, tire_wear_remaining: float = 88.0
) -> Dict[str, float]:
    mass = BASE_CAR_MASS_KG + fuel_kg
    grip = compute_grip_factor(setup, tire_wear_remaining)
    aero_ref = compute_aero_forces(setup, 250.0 / 3.6)

    v_max_ms = math.pow((MAX_ENGINE_POWER_W * 0.92) / (0.5 * AIR_DENSITY * aero_ref["cd_a"]), 1.0 / 3.0)
    mass_penalty_speed = 1.0 - ((mass - BASE_CAR_MASS_KG) / 1000.0) * 0.08
    top_speed_kmh = min(358.0, v_max_ms * 3.6 * mass_penalty_speed)

    v_corner = 48.0
    for _ in range(4):
        aero_c = compute_aero_forces(setup, v_corner)
        normal_f = mass * 9.81 + aero_c["downforce_n"]
        lat_accel = grip["total_grip"] * 1.52 * (normal_f / mass)
        v_corner = math.sqrt(max(100.0, lat_accel * 115.0))
    corner_speed_kmh = v_corner * 3.6

    lock_penalty = grip["front_lock_risk"] * 1.15
    lap_time_sec = (
        2050.0 / ((top_speed_kmh / 3.6) * 0.84)
        + 2800.0 / ((corner_speed_kmh / 3.6) * 0.82)
        + lock_penalty
        + (mass - BASE_CAR_MASS_KG) * 0.028
    )

    return {
        "lap_time_sec": round(lap_time_sec, 3),
        "top_speed_kmh": round(top_speed_kmh, 1),
        "corner_speed_kmh": round(corner_speed_kmh, 1),
        "downforce_250_n": aero_ref["downforce_n"],
        "drag_250_n": aero_ref["drag_n"],
        "aero_balance_pct": aero_ref["aero_balance_pct"],
        "vehicle_mass_kg": round(mass, 1),
    }


def run_monte_carlo_strategy(
    race_laps: int,
    stints: List[Dict[str, object]],
    weather_wetness: float = 0.0,
    simulations: int = 200,
    seed: int = 42,
) -> Dict[str, object]:
    """Deterministic + seeded Monte Carlo race strategy evaluation."""
    rng = random.Random(seed)
    totals: List[float] = []
    pit_loss_base = 22.5

    for _ in range(simulations):
        cum = 0.0
        stint_idx = 0
        wear_rem = 100.0
        sc_lap = rng.randint(5, max(6, race_laps - 3)) if rng.random() < 0.22 else -1

        for lap in range(1, race_laps + 1):
            while stint_idx < len(stints) - 1 and lap > int(stints[stint_idx]["end_lap"]):
                stint_idx += 1
                wear_rem = 100.0
                pit_jitter = rng.gauss(0.0, 0.45)
                pit_time = pit_loss_base + pit_jitter
                if lap == sc_lap:
                    pit_time *= 0.58  # Safety car pit discount
                cum += pit_time

            comp = str(stints[stint_idx]["compound"])
            fuel_kg = max(2.0, (race_laps - lap + 1) * 1.75)
            wet_noise = max(0.0, min(100.0, weather_wetness + rng.gauss(0.0, 3.0)))
            perf = predict_lap_performance(
                SetupParams(tire_compound=comp, track_wetness=wet_noise),
                fuel_kg=fuel_kg,
                tire_wear_remaining=wear_rem,
            )
            lap_t = perf["lap_time_sec"] + rng.gauss(0.0, 0.18)
            if lap == sc_lap:
                lap_t *= 1.28
            cum += lap_t
            spec = COMPOUND_SPECS.get(comp, COMPOUND_SPECS["medium"])
            wear_rem = max(5.0, wear_rem - spec["wear_per_lap"])

        totals.append(cum)

    totals.sort()
    n = len(totals)
    median = totals[n // 2]
    p10 = totals[int(n * 0.10)]
    p90 = totals[int(n * 0.90)]
    return {
        "median_time_sec": round(median, 2),
        "p10_time_sec": round(p10, 2),
        "p90_time_sec": round(p90, 2),
        "pit_stops": max(0, len(stints) - 1),
        "simulations": simulations,
        "seed": seed,
        "provenance": "Simulated Data",
    }
