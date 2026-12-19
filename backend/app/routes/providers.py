from __future__ import annotations

from flask import Blueprint, jsonify, request

from ..extensions import db
from ..models import AIProvider
from ..services import (
    ProviderServiceError,
    create_provider_record,
    delete_provider_record,
    set_default_provider,
    test_provider_connection,
    update_provider_record,
)

providers_bp = Blueprint("providers", __name__, url_prefix="/api/providers")


def _json_body() -> dict:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ProviderServiceError("Request body must be valid JSON.", 400)
    return data


def _error_response(exc: ProviderServiceError):
    payload: dict = {"error": exc.message}
    if exc.field_errors:
        payload["fieldErrors"] = exc.field_errors
    return jsonify(payload), exc.status_code


@providers_bp.get("")
def list_providers():
    """List all configured AI providers without exposing decrypted credentials."""
    providers = (
        db.session.query(AIProvider)
        .order_by(AIProvider.is_default.desc(), AIProvider.updated_at.desc())
        .all()
    )
    return jsonify({"providers": [p.to_dict() for p in providers]}), 200


@providers_bp.post("")
def create_provider():
    """Create a new AI provider with validated endpoint and encrypted API key."""
    try:
        payload = _json_body()
        provider = create_provider_record(payload)
        return jsonify({"provider": provider.to_dict()}), 201
    except ProviderServiceError as exc:
        db.session.rollback()
        return _error_response(exc)


@providers_bp.get("/<provider_id>")
def get_provider(provider_id: str):
    """Retrieve a single provider's masked configuration metadata."""
    provider = db.session.get(AIProvider, provider_id)
    if provider is None:
        return jsonify({"error": "Provider not found."}), 404
    return jsonify({"provider": provider.to_dict()}), 200


@providers_bp.put("/<provider_id>")
def update_provider(provider_id: str):
    """Update provider configuration and optionally rotate or clear its encrypted key."""
    try:
        payload = _json_body()
        provider = update_provider_record(provider_id, payload)
        return jsonify({"provider": provider.to_dict()}), 200
    except ProviderServiceError as exc:
        db.session.rollback()
        return _error_response(exc)


@providers_bp.delete("/<provider_id>")
def delete_provider(provider_id: str):
    """Delete a provider and cascade its catalog models."""
    try:
        deleted_name = delete_provider_record(provider_id)
        return jsonify({"deleted": True, "id": provider_id, "name": deleted_name}), 200
    except ProviderServiceError as exc:
        db.session.rollback()
        return _error_response(exc)


@providers_bp.post("/test")
def test_provider():
    """Run a real connection verification against an existing or unsaved provider config."""
    try:
        payload = _json_body()
        result, provider = test_provider_connection(payload)
        body = result.to_dict()
        if provider is not None:
            body["provider"] = provider.to_dict()
        status_code = 200
        if not result.ok and result.status_code == 400:
            status_code = 400
        return jsonify(body), status_code
    except ProviderServiceError as exc:
        db.session.rollback()
        return _error_response(exc)


@providers_bp.patch("/<provider_id>/default")
def make_default_provider(provider_id: str):
    """Mark a provider as the workspace default."""
    provider = db.session.get(AIProvider, provider_id)
    if provider is None:
        return jsonify({"error": "Provider not found."}), 404
    try:
        updated = set_default_provider(provider)
        return jsonify({"provider": updated.to_dict()}), 200
    except ProviderServiceError as exc:
        db.session.rollback()
        return _error_response(exc)


@providers_bp.get("/<provider_id>/models")
def get_provider_models(provider_id: str):
    """Retrieve all catalog models associated with a single provider."""
    from ..services.model_service import ModelServiceError, list_provider_models

    try:
        models = list_provider_models(provider_id)
        return jsonify({"providerId": provider_id, "models": models}), 200
    except ModelServiceError as exc:
        return jsonify({"error": exc.message}), exc.status_code
