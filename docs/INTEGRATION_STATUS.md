# Integration checks
|System|Evidence|Limit|
|---|---|---|
|OpenF1|Real sessions, weather, car data and location|Other allowlisted resources untested, no live credentials|
|Jolpica|Real 2024 round 1 results|Additional routes untested|
|Open-Meteo|Real forecast and 2024-09-01 archive at 45.62, 9.28|Air only for temperature|
|OpenFreeMap|Browser tile requests 200 after Vite worker fix|Style warnings, no alignment certification|
|SQLite|Native dz001 and 2066 passages|Single workspace|
|PostgreSQL / pgvector|dz001, worker write, semantic lookup in disposable pg16|No persistent external instance configured|
|Redis 8 / Celery|Cache hit and completed job using local worker with temporary Docker services|Full Compose stack not run|
|Ollama|BGE-M3 1024 dimensions and semantic lookup|Qwen generation untested|
|LangGraph|Rules and cited retrieval tested|Remote model selection untested|
|MLflow / Langfuse|Optional code paths|Not verified|
|Fastest-lap / Chrono|Source ZIPs present|No binding integrated|
|CI|Workflow added|No external execution|
