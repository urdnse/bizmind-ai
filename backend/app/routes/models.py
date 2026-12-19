from __future__ import annotations

from flask import Blueprint, jsonify, request

from ..extensions import db
from ..services.model_service import (
    ModelServiceError,
    delete_model_record,
    get_model,
    query_models,
    register_manual_model,
    sync_provider_models,
    update_model_record,
)

models_bp = Blueprint("models", __name__, url_prefix="/api/models")


def _json_body() -> dict:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ModelServiceError("Request body must be valid JSON.", 400)
    return data


def _error_response(exc: ModelServiceError):
    payload: dict = {"error": exc.message}
    if exc.field_errors:
        payload["fieldErrors"] = exc.field_errors
    return jsonify(payload), exc.status_code


@models_bp.get("")
def list_models():
    """List persisted models with search, provider/category/availability filters, and pagination."""
    try:
        page = request.args.get("page", default=1, type=int)
        page_size = request.args.get("pageSize", default=100, type=int)
        data = query_models(
            query=request.args.get("q"),
            provider_id=request.args.get("providerId"),
            category=request.args.get("category"),
            availability=request.args.get("availability"),
            page=page,
            page_size=page_size,
        )
        return jsonify(data), 200
    except ModelServiceError as exc:
        return _error_response(exc)


@models_bp.post("")
def create_model():
    """Manually register a model under a configured provider."""
    try:
        payload = _json_body()
        model = register_manual_model(payload)
        return jsonify({"model": model.to_dict()}), 201
    except ModelServiceError as exc:
        db.session.rollback()
        return _error_response(exc)


@models_bp.post("/sync")
def sync_models():
    """Synchronize models from provider discovery APIs where supported."""
    try:
        payload = request.get_json(silent=True) or {}
        if not isinstance(payload, dict):
            raise ModelServiceError("Request body must be valid JSON.", 400)
        provider_id = str(payload.get("providerId") or "").strip() or None
        outcome = sync_provider_models(provider_id=provider_id)
        return jsonify(outcome), 200
    except ModelServiceError as exc:
        db.session.rollback()
        return _error_response(exc)


@models_bp.get("/<model_record_id>")
def get_single_model(model_record_id: str):
    """Retrieve metadata for a single model."""
    try:
        model = get_model(model_record_id)
        return jsonify({"model": model.to_dict()}), 200
    except ModelServiceError as exc:
        return _error_response(exc)


@models_bp.patch("/<model_record_id>")
def update_model(model_record_id: str):
    """Edit model metadata, capabilities, pricing, availability, or default assignment."""
    try:
        payload = _json_body()
        model = update_model_record(model_record_id, payload)
        return jsonify({"model": model.to_dict()}), 200
    except ModelServiceError as exc:
        db.session.rollback()
        return _error_response(exc)


@models_bp.delete("/<model_record_id>")
def delete_model(model_record_id: str):
    """Delete a model from the catalog and remove it from its provider's configured list."""
    try:
        name = delete_model_record(model_record_id)
        return jsonify({"deleted": True, "id": model_record_id, "name": name}), 200
    except ModelServiceError as exc:
        db.session.rollback()
        return _error_response(exc)
