# DeltaZero baseline
The workspace resides inside a parent Git tree with no scoped history. The original ZIPs remain intact. .audit/DeltaZero-archive-source holds a filtered application snapshot. F1.zip contains resources already expanded under F1. Avoid committing these, credentials, generated models and SQLite.
 
|Area|Baseline|Evidence|
|---|---|---|
|App, GuidedDemo, Command Centre|Requires improvement|Stale branding and mixed provenance|
|Garage, CarModel3D, SetupPanel|Working simulation implementation|Procedural geometry, visual checks pending|
|Circuit, track, engine, physics, TelemetryPanel and charts|Working simulation implementation|Fictional spline and bounded history, no measured input|
|Wind tunnel|Incomplete|Illustrative particles and simplified forces|
|Strategy view and solver, API physics|Requires improvement|Local optimizer and seeded simulations, loose stint validation|
|F1 Data Lab and catalog|Mock-only|Generated comparisons, hand-drawn outlines|
|AI Studio, engineer, exports and challenges|Incomplete|Rule fallback, global storage, external providers unverified|
|Predictor|Mock-only training data|Session split on synthetic labels, tree spread lacks calibration|
|FastAPI, config, entities and database|Requires improvement|Three tables created at import, no ownership checks|
|Compose|Broken configuration|Missing PostgreSQL driver, host-only proxy target, exposed Redis|
|Bundled Python environment|Broken|Missing pyvenv.cfg|
|Build and tests|Working|Vite 1742 kB chunk warning, six pytest passes using system Python|

Configuration names only: DELTAZERO_ENV, DATABASE_URL, REDIS_URL, FASTF1_CACHE_DIR, CORS_ORIGINS, AI_PROVIDER, AI_MODEL, GEMINI_API_KEY, OPENAI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, VITE_API_BASE_URL. No project-specific Git checkpoint. Browser interactions have not been verified.
