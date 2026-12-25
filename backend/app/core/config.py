import os
from pathlib import Path
from dotenv import load_dotenv
load_dotenv(Path(__file__).resolve().parents[3] / ".env")
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    env: str = os.getenv("APP_ENV") or os.getenv("DELTAZERO_ENV", "development")
    database_url: str = os.getenv("DATABASE_URL", "sqlite:///./deltazero.db")
    cors_origins: str = os.getenv(
        "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    )
    ai_provider: str = os.getenv("AI_PROVIDER", "none").lower()
    ai_model: str = os.getenv("AI_MODEL", "")
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
    openai_api_key: str = os.getenv("OPENAI_API_KEY", "")
    groq_api_key: str = os.getenv("GROQ_API_KEY", "")
    openrouter_api_key: str = os.getenv("OPENROUTER_API_KEY", "")
    fastf1_cache_dir: str = os.getenv("FASTF1_CACHE_DIR", "./data/cache")


settings = Settings()
