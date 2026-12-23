from __future__ import annotations

from flask import Blueprint, jsonify, request

from ..services.provider_service import (
    ProviderServiceError,
    discover_provider_models,
    get_public_free_ai_info,
)

models_bp = Blueprint("models", __name__, url_prefix="/api/models")


def _json_body() -> dict:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ProviderServiceError("Request body must be valid JSON.", 400)
    return data


@models_bp.get("")
def list_public_models():
    """Return built-in Free AI model metadata if configured (no DB, no invented models)."""
    free_ai = get_public_free_ai_info()
    models = []
    if free_ai["available"] and free_ai["model"] and free_ai["provider"]:
        for name in free_ai.get("models", [free_ai["model"]]):
            models.append(
                {
                    "id": f"builtin::{free_ai['provider']}::{name}",
                    "name": name,
                    "modelId": name,
                    "providerId": "builtin-free-ai",
                    "providerName": free_ai["provider"],
                    "category": "General Purpose",
                    "contextWindow": "Server configured",
                    "capabilities": ["text_generation", "streaming"],
                    "catalogStatus": "builtin",
                    "accessStatus": "verified",
                    "source": "server-env",
                    "availability": "Available",
                    "description": "Default platform-provided AI model configured via server environment variables.",
                    "speedTier": "Fast",
                    "isDefault": name == free_ai["model"],
                }
            )
    return jsonify({"models": models, "builtInFreeAI": free_ai}), 200


@models_bp.post("/discover")
def discover_models():
    """Statelessly discover available models from a user-supplied BYOK provider config."""
    try:
        payload = _json_body()
        outcome = discover_provider_models(payload)
        return (
            jsonify(
                {
                    "ok": outcome.ok,
                    "supported": outcome.supported,
                    "statusCode": outcome.status_code,
                    "message": outcome.message,
                    "checkedAt": outcome.checked_at.isoformat(),
                    "models": [
                        {
                            "modelId": m.model_id,
                            "name": m.display_name,
                            "description": m.description,
                            "contextWindowTokens": m.context_window_tokens,
                            "capabilities": list(m.capabilities),
                            "inputPricePer1M": m.input_price_per_1m,
                            "outputPricePer1M": m.output_price_per_1m,
                        }
                        for m in outcome.models
                    ],
                }
            ),
            200 if outcome.ok or not outcome.supported else (outcome.status_code or 502),
        )
    except ProviderServiceError as exc:
        payload: dict = {"error": exc.message}
        if exc.field_errors:
            payload["fieldErrors"] = exc.field_errors
        return jsonify(payload), exc.status_code
