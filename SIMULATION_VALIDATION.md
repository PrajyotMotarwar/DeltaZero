# DeltaZero — Simulation Validation Report

**Last Updated:** 2026-12-25

---

## 1. Vehicle Dynamics Adapter (`simulation/vehicle_dynamics/chrono_adapter.py`)

- **Native Check:** Inspects for `pychrono` (from `F1/chrono-main.zip`). Because native C++ PyChrono bindings are not compiled on the Windows host, the adapter transparently runs in `numerical_fallback` mode and explicitly reports `chrono_native_available: false`.
- **Physics Model:** 4-DOF longitudinal acceleration, aerodynamic downforce/drag ($q = \frac{1}{2}\rho v^2$), RWD traction limit, 300→80 km/h braking distance with brake-bias penalty, 220 km/h lateral g-force, and suspension heave calculation.
- **Validation:** Verified deterministic outputs under baseline 798 kg + 45 kg fuel configuration: 0–100 km/h within 1.5–4.5s and peak braking deceleration ≥ 3.0g.

---

## 2. Optimal Lap & Speed-Profile Adapter (`simulation/lap_simulation/fastest_lap_adapter.py`)

- **Native Check:** Inspects for `fastest_lap` (from `F1/fastest-lap-main.zip`, which requires C++/Ipopt/CppAD compilation). Transparently executes a Quasi-Steady-State (QSS) forward-backward velocity-profile solver over a 17-segment track curvature profile (`qss_numerical_fallback`).
- **Validation:** Verified deterministic reproducibility across identical inputs and realistic Monza-scale lap times (60–120s).

---

## 3. Monte Carlo Strategy Engine (`backend/app/jobs.py` & `backend/app/analytics/physics_model.py`)

- **Features:** Seeded RNG (`numpy.random.default_rng(seed)`), 20–10,000 runs, compound offsets, log-normal tyre wear multipliers, wet-weather penalties, and Safety Car pit-loss reductions.
- **Validation:** Verified deterministic reproducibility for fixed seeds (`test_monte_carlo_reproducibility`) and asynchronous Celery/ThreadPool execution.
