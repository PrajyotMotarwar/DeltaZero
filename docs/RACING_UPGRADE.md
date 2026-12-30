# Racing upgrade

## Architecture and validation

The React circuit and map views share the mutable `SimulationEngine`. Its fixed 120 Hz step drives vehicle state independently of the R3F frame loop. Track samples provide position, tangent, curvature and sector. The scene owns camera motion and rendering. HUD updates are throttled. Garage and wind tunnel retain their existing component rigs.

The existing graphics include procedural PBR maps, a generated PMREM studio environment, ACES tone mapping, quality-dependent shadows and bloom, instanced scenery and CPU-updated weather particles. These are approximations. The studio environment is not a measured HDRI, and the wind tunnel is not validated CFD.

The new lap recorder interpolates samples at 0.5% distance intervals, preserves fractional finish-line time and retains the last 20 complete laps. The comparison panel displays simulated speed, throttle, brake, gear and elapsed-time differences. Positive delta means the comparison takes longer to reach the same distance. Sector boundaries follow the track sampler at 34% and 68%.

## Implementation sequence

1. Keep the existing procedural car and available GLBs. Inspect model orientation, material quality and file sizes before replacing any asset.
2. Refine road and terrain surfaces with existing PBR maps. Add measured elevation and surveyed geometry when available.
3. Tune lighting and shadow budgets by quality. Add licensed HDR environments and benchmark selective reflections before enabling them.
4. Tune chase spring and weather against the scene at each quality setting.
5. Calibrate tire and aero parameters against measured data before claiming predictive accuracy. The current controller follows the track automatically and uses simplified forces.
6. Extend replay with synchronized multi-driver session streams and race-control events. The existing OpenF1 replay is a single-driver view.
7. Import approved audio exports and verify levels and loop boundaries.
8. Profile GPU time, draw calls and memory on target hardware. Add LOD, compressed textures and GPU particles where measurements justify them.

## References

The requested reference concepts are session playback, driver selection, leaderboard and tire state, plus distance-aligned telemetry and time deltas. DeltaZero keeps its TypeScript architecture. The two requested GitHub pages could not be opened in this environment, so their exact source architecture remains unverified.

## Tripo export workflow

Place approved GLB/glTF exports under `public/assets/cars/`, `tracks/` or `environment/`. Use meters, Y up, nose along +Z for the current procedural car convention, and wheels resting at Y=0. Export separate wheel meshes when animation is needed. Verify orientation against the loaded scene before publishing.

The planned exports are listed in [racing-assets.json](racing-assets.json). Planned entries are not loaded automatically. Add a verified car to the car registry or integrate scenery into the scene after inspecting its scale and license.

Request a modern open-wheel chassis with separate front and rear wings, halo, sidepods, floor, diffuser, suspension and four wheels. For scenery request modular grandstands, barriers, pit garages and trees. Start with 30–80k triangles per car and lower-detail variants for opponents. Use UV-mapped metallic-roughness materials, 1–2k textures, and normal maps where available. These are starting budgets, subject to profiling. Record author, license and source in the car registry. Existing large GLBs need review and optimization.

## Higgsfield audio exports

Generate or license clean, isolated engine idle and high RPM loops, acceleration, shifts, downshifts, hybrid ambience, tire squeal, kerb and gravel impacts, wind, rain, spray, pit ambience, limiter warning, start lights, race start, collision and track ambience. Export short mono WAV files for loops and one-shots, with no music. Trim loops to seamless boundaries and leave headroom.

Copy approved files to `public/assets/audio/`. Set local URLs in `manifest.json` using the supported keys `engine`, `shift`, `tire` and `wind`. Engine, tire and wind loop, while shift plays on gear changes. The sound toggle starts Web Audio after a gesture. Until an engine export is installed, the app uses a quiet synthesized engine tone. Other planned effects require further event integration. No external generation or licensing is implied.

## Validation

Run `npm run build` and `node --test tests/lapTiming.test.mjs` with Node 24. Visual quality, audio balance and performance require browser testing on target hardware. The current implementation does not provide validated CFD, true volumetric lighting, full multi-driver replay, calibrated tire dynamics or a measured photorealistic asset pipeline.
