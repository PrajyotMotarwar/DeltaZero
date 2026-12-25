# Persistence
Alembic dz001 creates missing SQLAlchemy tables for setups, challenges, messages, jobs and passages. PostgreSQL adds pgvector and HNSW. The baseline imports current metadata, so freeze schema definitions before future revisions. SQLite development can create tables at startup. Historical inputs remain Parquet. No per-user isolation. See OPERATIONS.md.
