from flask import Blueprint, current_app, jsonify

from ..services.provider_service import (
    ALLOWED_API_FORMATS,
    ALLOWED_PROVIDER_TYPES,
    PROVIDER_CATEGORY_MAP,
    get_public_free_ai_info,
)

config_bp = Blueprint("config", __name__, url_prefix="/api/config")


@config_bp.get("/public")
def public_config():
    """Return safe, non-secret public configuration for the frontend."""
    return (
        jsonify(
            {
                "service": "BizMind AI",
                "architecture": "stateless",
                "storageMode": "sessionStorage",
                "requiresAuth": False,
                "builtInFreeAI": get_public_free_ai_info(),
                "supportedProviders": [
                    {"type": p_type, "category": PROVIDER_CATEGORY_MAP.get(p_type, "Custom")}
                    for p_type in ALLOWED_PROVIDER_TYPES
                ],
                "supportedApiFormats": list(ALLOWED_API_FORMATS),
                "limits": {
                    "maxPayloadBytes": int(current_app.config.get("MAX_CONTENT_LENGTH", 2 * 1024 * 1024)),
                    "maxMessageChars": int(current_app.config.get("MAX_MESSAGE_CHARS", 32000)),
                    "maxContextChars": int(current_app.config.get("MAX_CONTEXT_CHARS", 24000)),
                    "maxContextMessages": int(current_app.config.get("MAX_CONTEXT_MESSAGES", 24)),
                    "maxKnowledgeContextChars": int(
                        current_app.config.get("MAX_KNOWLEDGE_CONTEXT_CHARS", 12000)
                    ),
                },
            }
        ),
        200,
    )
