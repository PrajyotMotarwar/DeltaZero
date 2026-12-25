# DeltaZero local operations

Use a trusted single-user machine. Run scripts from the DeltaZero root. The current host has a populated SQLite database and processed files. For a new install use Node 22.12+, Python 3.12 or newer in a fresh environment, and the original F1 folder. Setup replaces generated node_modules. Stop servers and back up existing data before re-importing.

```powershell
.\scripts\local.ps1 setup
.\scripts\local.ps1 migrate
.\scripts\local.ps1 import
.\scripts\local.ps1 knowledge
.\scripts\local.ps1 train
.\scripts\local.ps1 api
# Second terminal
.\scripts\local.ps1 ui
```

Open http://127.0.0.1:5173 and select Operations. History still serves local results, maps, experimental lap and grid predictions. See http://127.0.0.1:8000/docs for request schemas.

## Data
Fetch [OpenF1](https://openf1.org/docs/) sessions, then select a session key. The selector shows completed sessions. The API accepts manual numeric identifiers and relies on upstream access controls. Live credentials are never attached. Location and car data require one driver. Session replay uses provider timestamps, hides stale positions and stays in local coordinates. Long sessions can exceed the 8 MB per-stream limit. Weather from OpenF1 includes track temperature when observed.

[Jolpica](https://github.com/jolpica/jolpica-f1/blob/main/docs/README.md) returns a maximum of 100 provider records per fetch. Use offset on the backend for further pages. [Open-Meteo historical](https://open-meteo.com/en/docs/historical-weather-api) and [forecast](https://open-meteo.com/en/docs) accept coordinates. Historical values are reanalysis. Rain probability is forecast only. Track temperature remains null. Cached responses retain their original fetch timestamp. External access is user-triggered. These requests do not update the offline training set. Check usage and redistribution terms before sharing.

## Simulation
Submit two to six lines under Monte Carlo. Each line alternates compound and end lap with a final compound. Results include mean and 10th/90th percentiles and the share of trials fastest among submitted strategies. Identical plans split ties. Whole-race wet/dry, one potential safety car, linear wear, fuel and pit assumptions are illustrative. No traffic simulation or season rule enforcement. The relative shares do not predict the winner of an actual race. Poll GET /api/v1/simulations/{id} or use DELETE for cooperative cancellation. Local threads stop on server shutdown. Jobs interrupted by crashes require manual reconciliation.

## Knowledge and AI
Use only permitted local documents up to 10 MB. PDF text extraction does not OCR scans. Check original pages. The six supplied 2027 editions are indexed from filenames with unverified rights. Search uses overlapping word windows and a bounded keyword candidate set. Semantic mode needs migrated PostgreSQL and Ollama BGE-M3. Select semantic when first indexing. Duplicate uploads are skipped. AI Studio uses keyword excerpts for regulations and otherwise uses the original simulation tools. LangGraph chooses a route and checks for evidence presence. No automated factual entailment guarantee.

For local optional routing set LLM_PROVIDER=ollama and OLLAMA_MODEL to the installed model. For remote routing use LLM_PROVIDER with groq, gemini, mistral, openai or openrouter, matching uppercase provider API key and LLM_MODEL. Remote routing sends question text to that provider and may incur charges. No remote key is needed by default. Only allowlisted routing decisions are accepted.

## Services and security
Copy .env.example only when .env does not exist. No browser secrets. Set WORKSPACE_TOKEN to a random value of 32+ characters for a shared workspace lock. API clients use Bearer auth or HTTP Basic with username deltazero. Production refuses requests without a sufficiently long token. This provides no per-user isolation or RLS. Use loopback only. Do not expose development servers. Request limits are per process. Restore from a stopped SQLite backup or PostgreSQL dump in a separate location. Do not load third-party joblib files.

Use docker compose up -d --build after stopping native servers. Compose SQLite uses ./data/deltazero.db, separate from native backend/deltazero.db. Default Compose includes Redis 8 and a Celery worker. With PostgreSQL set POSTGRES_PASSWORD and DATABASE_URL using postgresql+psycopg2, host postgres, port 5432 and database/user deltazero. Run docker compose --profile postgres up -d --wait postgres then docker compose run --rm backend python -m alembic upgrade head before starting the stack. For host access use port 15433. External PostgreSQL must allow vector extension installation. No migration downgrade is provided.

Optional tracking requires pip install -r backend/optional-observability.txt on the native host. Start docker compose --profile tracking up -d mlflow and explicitly enable ENABLE_MLFLOW=1 for app.train. Langfuse requires ENABLE_LANGFUSE=1 plus configured keys and endpoint. Only graph route metadata is instrumented. Both integrations need end-to-end validation.

## Verification
Run .\scripts\local.ps1 test with an isolated DATABASE_URL. Tests can write messages and refresh the demo forest. For browser verification install Python playwright with Edge available, launch both native services on default ports with supplied data and run python scripts/browser_test.py. backend/check_services.py is for a disposable migrated PostgreSQL database, dedicated Redis and Celery worker, Ollama and external OpenF1 access only. It writes fixtures when DZ_TEST_SERVICES=1 and JOB_MODE=celery. Do not target a real database.
