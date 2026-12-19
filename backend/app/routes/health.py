import platform
from flask import Blueprint, current_app, jsonify
from sqlalchemy import text

from ..extensions import db
from ..models import (
    AIModel,
    AIProvider,
    ChatMessage,
    Conversation,
    KnowledgeEntry,
    UsageEvent,
)

health_bp = Blueprint("health", __name__, url_prefix="/api/health")


@health_bp.get("")
def api_health():
    """Lightweight service health check without exposing secrets or environment dumps."""
    return jsonify(
        {
            "status": "ok",
            "service": "BizMind AI Backend",
            "phase": "phase-4.1-conversations-models",
            "environment": current_app.config.get("FLASK_ENV", "development"),
            "pythonVersion": platform.python_version(),
            "encryptionConfigured": bool(current_app.config.get("ENCRYPTION_KEY")),
        }
    ), 200


@health_bp.get("/db")
def database_health():
    """Verify SQLite connectivity via parameterized query and return table counts."""
    try:
        db.session.execute(text("SELECT 1"))
        counts = {
            "providers": db.session.query(AIProvider).count(),
            "models": db.session.query(AIModel).count(),
            "conversations": db.session.query(Conversation).count(),
            "messages": db.session.query(ChatMessage).count(),
            "knowledgeEntries": db.session.query(KnowledgeEntry).count(),
            "usageEvents": db.session.query(UsageEvent).count(),
        }
        return jsonify({"status": "ok", "database": "sqlite", "counts": counts}), 200
    except Exception:
        db.session.rollback()
        return jsonify({"status": "error", "database": "unreachable"}), 503
