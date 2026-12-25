# Application
```mermaid
flowchart LR
 React --> ThreeJS
 React --> Operations --> FastAPI
 FastAPI --> Sources --> Redis
 Sources --> OpenF1
 Sources --> Jolpica
 Sources --> OpenMeteo
 FastAPI --> LangGraph --> Passages
 FastAPI --> Jobs --> Threads
 Jobs --> Celery --> Redis
 SQLAlchemy --> PostgreSQL
 Passages --> PostgreSQL --> pgvector
 Passages --> Ollama
 ZIP --> PyArrow --> Parquet --> DuckDB
 DuckDB --> Training --> JSON
 DuckDB --> FastAPI
 JSON --> FastAPI
 React --> MapLibre
 React --> Vite --> FastAPI --> SQLAlchemy --> SQLite
 FastAPI --> Simulation
 FastAPI --> Engineer --> Simulation
 Engineer --> SyntheticForest
```
Local simulation state belongs to the browser. API setup estimates use separate Python equations.
