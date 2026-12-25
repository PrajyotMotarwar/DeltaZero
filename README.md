# DeltaZero

**[Current operations and setup guide](docs/OPERATIONS.md)**

Operations includes OpenF1 replay, Jolpica, weather, strategy jobs, document search and performance backtests. Before first launch run `.\scripts\local.ps1 migrate` and use `.\scripts\local.ps1 knowledge` for the supplied FIA documents. The current workspace has already completed these steps.

Open History for imported results, MapLibre outlines, sample replay and experimental models. The remaining workspace uses educational simulations. See [implementation status](docs/FINAL_UPGRADE_REPORT.md).

From the project root in PowerShell with Node 22.12+ and Python in a fresh environment, run the first three commands for a new installation. This workspace already has processed data. Setup replaces generated node_modules. Keep the supplied F1 folder in place.

```powershell
.\scripts\local.ps1 setup
.\scripts\local.ps1 import
.\scripts\local.ps1 train
.\scripts\local.ps1 api
# In another terminal
.\scripts\local.ps1 ui
```

Use http://127.0.0.1:5173 and http://127.0.0.1:8000/docs. Run `.\scripts\local.ps1 test` for build and backend tests. Use only on a trusted local machine. Do not deploy publicly.

## Simulation workspace

DeltaZero is an interactive, educational race engineering simulator built with **React, TypeScript, Vite, Three.js, React Three Fiber, Drei, and Recharts**. It lets you step into the role of a race engineer for the fictional **Valkyrie Motorsport VX-26** and explore how aerodynamics, mechanical setup, tire thermodynamics, and pit strategy shape lap times.

> **Note:** All car specs, track layouts (*Apex Valley International*), and telemetry values come from a simplified educational simulation model—not real Formula 1 telemetry.

---

## Features

- **Garage**: Rotate and zoom around the procedural 3D VX-26 race car and click any of 7 parts (Front Wing, Rear Wing, Venturi Floor, Sidepods, Suspension, Brakes, Tires) for plain-English explanations.
- **Circuit**: Watch the car lap *Apex Valley International* (4.85 km) in real time with lookahead braking, cornering, and acceleration. Includes Chase, T-Cam, Helicopter, and Trackside cameras plus `1x / 2x / 4x` speed, Pause, and Restart.
- **Wind Tunnel**: Visualize airflow particles colored by local speed in Streamlines or Smoke mode, toggle 3D Downforce & Drag vectors, adjust tunnel wind speed (50–320 km/h), and inspect live Downforce, Drag, Aero Balance, and L/D efficiency.
- **Strategy**: Compare three race strategies across Soft, Medium, Hard, Intermediate, and Wet tires, adjustable pit stop laps, race distances, and changing weather—plus a built-in **1-Stop & 2-Stop Optimizer**.
- **Guided Demo**: One-click automated tour showcasing every view and setup trade-off.

---

## Installation & Local Development

Requires **Node.js 22.12+** and a WebGL 2 capable browser.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`).

---

## Architecture

```text
src/
├── types/sim.ts              # Shared TypeScript interfaces for setup, telemetry, & strategy
├── sim/
│   ├── physics.ts            # Unified simulation model (aero v², grip, temp window, lockup, rain)
│   ├── track.ts              # Closed 3D Catmull-Rom spline & curvature lookup table
│   ├── engine.ts             # 60fps physics loop outside React state + 10Hz bounded chart history
│   └── strategy.ts           # Lap-by-lap race simulator & 1-stop / 2-stop optimizer
└── components/
    ├── CarModel3D.tsx        # Procedural 3D Valkyrie VX-26 with interactive parts & wing tilt
    ├── GarageView.tsx        # 3D inspection bay & beginner-friendly part explanations
    ├── CircuitView.tsx       # Real-time 3D circuit, cameras, and playback controls
    ├── WindTunnelView.tsx    # Airflow particle simulation, force arrows, & aero readouts
    ├── StrategyView.tsx      # 3-plan comparison, weather scenarios, & Recharts gap chart
    ├── SetupPanel.tsx        # Persistent left setup panel & predicted lap delta
    ├── TelemetryPanel.tsx    # Persistent right live telemetry & sector/lap timing
    ├── TelemetryCharts.tsx   # Bottom 10Hz Recharts graphs (Speed, Throttle/Brake, Tire Temps)
    └── GuidedDemo.tsx        # Automated multi-step showcase
```

### Performance Design
- Physics runs in `SimulationEngine` outside React state at 60fps (`useFrame` / `requestAnimationFrame`).
- React telemetry state and Recharts graphs update at **10Hz** with a bounded 100-point rolling history.

---

## Production Build & Deployment (Vercel)

Test the production build locally:

```bash
npm run build
npm run preview
```

To deploy to **Vercel**:
1. Push the project (including `package.json` and `package-lock.json`) to GitHub.
2. Import the repository in Vercel using the **Vite** framework preset.
3. Build command: `npm run build` • Output directory: `dist`.
