import platform
from flask import Blueprint, current_app, jsonify

from ..services.provider_service import get_public_free_ai_info

health_bp = Blueprint("health", __name__, url_prefix="/api/health")


@health_bp.get("")
def api_health():
    """Stateless health check without database probes, secrets, or env dumps."""
    return (
        jsonify(
            {
                "status": "ok",
                "service": "BizMind AI Backend",
                "architecture": "stateless-vercel-flask",
                "database": None,
                "storage": "browser-sessionStorage",
                "environment": current_app.config.get("FLASK_ENV", "development"),
                "pythonVersion": platform.python_version(),
                "builtInFreeAI": get_public_free_ai_info(),
            }
        ),
        200,
    )
