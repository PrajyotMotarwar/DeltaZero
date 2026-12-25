# Verification results
- npm run build succeeded. Main and History chunks exceed 500 kB.
- python -m pytest -q passed 13 tests on an isolated SQLite database with imported local files.
- python scripts/browser_test.py passed in Edge against native servers. Covers Monte Carlo completion, performance, knowledge search, archive playback and mobile navigation.
- Chromium fetched OpenF1 session data, displayed a completed 1000-trial comparison, and loaded 18026 samples for session 9158, driver 1. OpenFreeMap returned tiles after the worker fix with style warnings.
- Alembic current dz001 verified in native SQLite and isolated pgvector PostgreSQL. All six supplied FIA documents imported. Malformed PDF object references produced warnings. Page-linked excerpts require manual verification.
- Docker Compose configuration passed with postgres and tracking profiles. Isolated Redis 8 and pgvector containers with a host Windows solo Celery worker passed backend/check_services.py. Temporary fixtures removed. No claim for Compose startup or external credentials.
- See INTEGRATION_STATUS.md for outstanding verification.
