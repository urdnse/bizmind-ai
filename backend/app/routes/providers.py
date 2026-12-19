from __future__ import annotations

from flask import Blueprint, jsonify, request

from ..services.provider_service import ProviderServiceError, test_provider_connection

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


@providers_bp.post("/test")
def test_provider():
    """Run a stateless real connection verification against a request-supplied provider config."""
    try:
        payload = _json_body()
        result = test_provider_connection(payload)
        status_code = 200
        if not result.ok and result.status_code == 400:
            status_code = 400
        return jsonify(result.to_dict()), status_code
    except ProviderServiceError as exc:
        return _error_response(exc)
