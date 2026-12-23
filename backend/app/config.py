import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _parse_origins(raw: str) -> list[str]:
    origins = [item.strip() for item in raw.split(",") if item.strip()]
    return origins or ["http://localhost:3000", "http://127.0.0.1:3000"]


def _resolve_flask_env() -> str:
    if os.getenv("VERCEL"):
        return "production"
    raw = os.getenv("FLASK_ENV", "production").strip().lower()
    return raw or "production"


def _resolve_debug_mode() -> bool:
    # Never allow debug mode on Vercel regardless of environment overrides.
    if os.getenv("VERCEL"):
        return False
    return _resolve_flask_env() == "development"


class Config:
    FLASK_ENV: str = _resolve_flask_env()
    DEBUG: bool = _resolve_debug_mode()
    TESTING: bool = False

    SECRET_KEY: str = os.getenv("FLASK_SECRET_KEY") or os.urandom(32).hex()

    FRONTEND_ORIGINS: list[str] = _parse_origins(
        os.getenv("FRONTEND_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
    )

    # Built-in Free AI (server-only environment variables; optional during dev).
    # Never exposed to the frontend or returned in API responses.
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()
    BIZMIND_FREE_AI_PROVIDER: str = os.getenv("BIZMIND_FREE_AI_PROVIDER", "").strip().lower()
    BIZMIND_FREE_AI_MODEL: str = os.getenv("BIZMIND_FREE_AI_MODEL", "").strip()
    BIZMIND_FREE_AI_API_KEY: str = os.getenv("BIZMIND_FREE_AI_API_KEY", "").strip()
    BIZMIND_FREE_AI_BASE_URL: str = os.getenv("BIZMIND_FREE_AI_BASE_URL", "").strip()

    # Request validation & payload limits (2 MB hard limit).
    MAX_CONTENT_LENGTH: int = 2 * 1024 * 1024
    MAX_MESSAGE_CHARS: int = 32000
    MAX_CONTEXT_CHARS: int = 24000
    MAX_CONTEXT_MESSAGES: int = 24
    MAX_SYSTEM_INSTRUCTION_CHARS: int = 8000
    MAX_KNOWLEDGE_CONTEXT_CHARS: int = 12000
    MAX_KNOWLEDGE_CHUNKS: int = 200

    JSON_SORT_KEYS: bool = False


class TestingConfig(Config):
    TESTING: bool = True
    DEBUG: bool = False
    GEMINI_API_KEY: str = ""
    BIZMIND_FREE_AI_PROVIDER: str = ""
    BIZMIND_FREE_AI_MODEL: str = ""
    BIZMIND_FREE_AI_API_KEY: str = ""
    BIZMIND_FREE_AI_BASE_URL: str = ""
