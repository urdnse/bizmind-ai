from __future__ import annotations

import json
from typing import Any

from flask import current_app

from ..extensions import db
from ..models import (
    ALLOWED_API_FORMATS,
    ALLOWED_PROVIDER_TYPES,
    AIModel,
    AIProvider,
    UsageEvent,
    WorkspaceSettings,
    _utcnow,
)
from ..security import (
    decrypt_secret,
    encrypt_secret,
    is_masked_secret,
    mask_secret,
    validate_custom_headers,
    validate_external_endpoint,
)
from .provider_adapters import (
    PROVIDER_DEFAULT_BASE_URLS,
    ConnectionTestResult,
    get_provider_adapter,
)

PROVIDER_CATEGORY_MAP = {
    "google-gemini": "Multimodal & Fast Reasoning",
    "openai": "General Purpose & Reasoning",
    "groq": "Ultra-Low Latency Inference",
    "openrouter": "Multi-Model Routing Gateway",
    "together-ai": "Open-Weight Model Hosting",
    "custom-openai": "Self-Hosted / Private Gateway",
}

DEFAULT_FORMAT_BY_TYPE = {
    "google-gemini": "gemini-native",
    "openai": "openai-compatible",
    "groq": "openai-compatible",
    "openrouter": "openai-compatible",
    "together-ai": "openai-compatible",
    "custom-openai": "openai-compatible",
}


class ProviderServiceError(Exception):
    """Domain error mapped cleanly to HTTP responses in route handlers."""

    def __init__(self, message: str, status_code: int = 400, field_errors: dict[str, str] | None = None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.field_errors = field_errors or {}


def _encryption_key() -> str:
    return current_app.config.get("ENCRYPTION_KEY", "")


def _normalize_models(raw_models: Any, default_model_id: str) -> list[str]:
    result: list[str] = []
    if default_model_id:
        result.append(default_model_id)
    if isinstance(raw_models, list):
        for item in raw_models:
            cleaned = str(item).strip()
            if cleaned and " " not in cleaned and cleaned not in result:
                result.append(cleaned)
    return result


def validate_provider_payload(
    payload: dict[str, Any],
    *,
    is_update: bool = False,
    existing_provider: AIProvider | None = None,
) -> dict[str, Any]:
    """Validate and normalize create/update provider request payloads."""
    if not isinstance(payload, dict):
        raise ProviderServiceError("Request body must be a JSON object.", 400)

    errors: dict[str, str] = {}

    name = str(payload.get("name", existing_provider.name if existing_provider else "")).strip()
    if not name or len(name) < 2:
        errors["name"] = "Provider display name must be at least 2 characters."
    elif len(name) > 120:
        errors["name"] = "Provider display name must be 120 characters or fewer."

    provider_type = str(
        payload.get("type", existing_provider.type if existing_provider else "custom-openai")
    ).strip().lower()
    if provider_type not in ALLOWED_PROVIDER_TYPES:
        errors["type"] = f"Unsupported provider type '{provider_type}'."

    default_fmt = DEFAULT_FORMAT_BY_TYPE.get(provider_type, "openai-compatible")
    api_format = str(
        payload.get("apiFormat", existing_provider.api_format if existing_provider else default_fmt)
    ).strip().lower()
    if api_format not in ALLOWED_API_FORMATS:
        errors["apiFormat"] = f"Unsupported API format '{api_format}'."

    raw_base_url = payload.get("baseUrl")
    if raw_base_url is None and existing_provider:
        base_url = existing_provider.base_url
    else:
        base_url = str(raw_base_url or PROVIDER_DEFAULT_BASE_URLS.get(provider_type, "")).strip().rstrip("/")

    url_changed = existing_provider is None or base_url != existing_provider.base_url
    ok_url, url_err = validate_external_endpoint(base_url, resolve_dns=url_changed or not is_update)
    if not ok_url:
        errors["baseUrl"] = url_err

    model_id = str(
        payload.get(
            "defaultModelId",
            payload.get("modelId", existing_provider.default_model_id if existing_provider else ""),
        )
    ).strip()
    if not model_id:
        errors["modelId"] = "At least one model identifier is required."
    elif any(ch.isspace() for ch in model_id) or len(model_id) > 160:
        errors["modelId"] = "Model identifier must be 1–160 characters without spaces."

    clear_api_key = bool(payload.get("clearApiKey", False))
    raw_api_key = payload.get("apiKey")
    supplied_new_key: str | None = None
    if clear_api_key:
        supplied_new_key = ""
    elif isinstance(raw_api_key, str):
        trimmed_key = raw_api_key.strip()
        if trimmed_key and not is_masked_secret(trimmed_key):
            if len(trimmed_key) < 6:
                errors["apiKey"] = "API key must be at least 6 characters."
            else:
                supplied_new_key = trimmed_key
        elif not is_update and not trimmed_key:
            errors["apiKey"] = "API key is required when creating a provider."
    elif not is_update:
        errors["apiKey"] = "API key is required when creating a provider."

    headers_present = "customHeaders" in payload
    custom_headers_json: str | None = existing_provider.custom_headers_json if existing_provider else None
    parsed_headers: dict[str, str] = {}
    if headers_present:
        raw_headers = payload.get("customHeaders")
        ok_hdr, parsed_headers, hdr_err = validate_custom_headers(raw_headers)
        if not ok_hdr:
            errors["customHeaders"] = hdr_err
        else:
            custom_headers_json = json.dumps(parsed_headers) if parsed_headers else None
    elif existing_provider and existing_provider.custom_headers_json:
        _, parsed_headers, _ = validate_custom_headers(existing_provider.custom_headers_json)

    organization_id = (
        str(payload.get("organizationId") or "").strip() or None
        if "organizationId" in payload
        else (existing_provider.organization_id if existing_provider else None)
    )
    notes = (
        str(payload.get("notes") or "").strip() or None
        if "notes" in payload
        else (existing_provider.notes if existing_provider else None)
    )
    category = str(
        payload.get(
            "category",
            existing_provider.category if existing_provider else PROVIDER_CATEGORY_MAP.get(provider_type, "Custom"),
        )
    ).strip()

    if errors:
        first_msg = next(iter(errors.values()))
        raise ProviderServiceError(first_msg, 400, field_errors=errors)

    existing_models = existing_provider.get_configured_models() if existing_provider else []
    configured_models = _normalize_models(
        payload.get("configuredModels", existing_models),
        model_id,
    )

    return {
        "name": name,
        "type": provider_type,
        "category": category or PROVIDER_CATEGORY_MAP.get(provider_type, "Custom"),
        "api_format": api_format,
        "base_url": base_url,
        "default_model_id": model_id,
        "configured_models": configured_models,
        "organization_id": organization_id,
        "custom_headers_json": custom_headers_json,
        "parsed_headers": parsed_headers,
        "notes": notes,
        "is_custom": bool(payload.get("isCustom", provider_type == "custom-openai")),
        "new_api_key": supplied_new_key,
        "clear_api_key": clear_api_key,
    }


def _sync_provider_models(provider: AIProvider) -> None:
    """Keep the provider's AIModel catalog rows aligned with its configured model list."""
    existing_by_model_id = {m.model_id: m for m in provider.models}
    for model_id in provider.get_configured_models():
        existing = existing_by_model_id.get(model_id)
        if existing:
            if existing.access_status == "verified":
                existing.availability = "Available"
            elif provider.status == "connected":
                existing.availability = "Available"
            else:
                existing.availability = "Limited"
            continue
        db.session.add(
            AIModel(
                name=model_id,
                model_id=model_id,
                provider_id=provider.id,
                category="Custom Models" if provider.is_custom else "General Purpose",
                context_window="Unverified",
                catalog_status="manual",
                access_status="unverified",
                source="manual",
                description=f"Configured via {provider.name} ({provider.api_format}).",
                availability="Available" if provider.status == "connected" else "Limited",
                is_default=bool(provider.is_default and model_id == provider.default_model_id),
            )
        )


def _get_or_create_settings() -> WorkspaceSettings:
    settings = db.session.get(WorkspaceSettings, 1)
    if settings is None:
        settings = WorkspaceSettings(id=1)
        db.session.add(settings)
        db.session.flush()
    return settings


def create_provider_record(payload: dict[str, Any]) -> AIProvider:
    data = validate_provider_payload(payload, is_update=False)
    raw_key = data["new_api_key"] or ""
    enc_key = encrypt_secret(raw_key, _encryption_key()) if raw_key else ""

    provider = AIProvider(
        name=data["name"],
        type=data["type"],
        category=data["category"],
        api_format=data["api_format"],
        base_url=data["base_url"],
        api_key_encrypted=enc_key,
        api_key_preview=mask_secret(raw_key),
        default_model_id=data["default_model_id"],
        organization_id=data["organization_id"],
        custom_headers_json=data["custom_headers_json"],
        status="not_configured",
        is_custom=data["is_custom"],
        is_default=bool(payload.get("isDefault", False)),
        notes=data["notes"],
    )
    provider.set_configured_models(data["configured_models"])
    db.session.add(provider)
    db.session.flush()

    _sync_provider_models(provider)

    if provider.is_default:
        set_default_provider(provider)
    else:
        db.session.commit()
    return provider


def update_provider_record(provider_id: str, payload: dict[str, Any]) -> AIProvider:
    provider = db.session.get(AIProvider, provider_id)
    if provider is None:
        raise ProviderServiceError("Provider not found.", 404)

    data = validate_provider_payload(payload, is_update=True, existing_provider=provider)
    provider.name = data["name"]
    provider.type = data["type"]
    provider.category = data["category"]
    provider.api_format = data["api_format"]
    provider.base_url = data["base_url"]
    provider.default_model_id = data["default_model_id"]
    provider.organization_id = data["organization_id"]
    provider.custom_headers_json = data["custom_headers_json"]
    provider.is_custom = data["is_custom"]
    provider.notes = data["notes"]
    provider.set_configured_models(data["configured_models"])

    if data["clear_api_key"]:
        provider.api_key_encrypted = ""
        provider.api_key_preview = mask_secret("")
        provider.status = "not_configured"
    elif data["new_api_key"] is not None:
        raw_key = data["new_api_key"]
        provider.api_key_encrypted = encrypt_secret(raw_key, _encryption_key())
        provider.api_key_preview = mask_secret(raw_key)

    _sync_provider_models(provider)
    db.session.commit()
    return provider


def delete_provider_record(provider_id: str) -> str:
    provider = db.session.get(AIProvider, provider_id)
    if provider is None:
        raise ProviderServiceError("Provider not found.", 404)

    name = provider.name
    was_default = bool(provider.is_default)
    db.session.delete(provider)
    db.session.flush()

    settings = db.session.get(WorkspaceSettings, 1)
    if settings and (was_default or settings.default_provider_id == provider_id):
        replacement = (
            db.session.query(AIProvider)
            .order_by(AIProvider.updated_at.desc())
            .first()
        )
        if replacement:
            replacement.is_default = True
            settings.default_provider_id = replacement.id
            settings.default_model_id = replacement.default_model_id
        else:
            settings.default_provider_id = None
            settings.default_model_id = None

    db.session.commit()
    return name


def set_default_provider(provider: AIProvider) -> AIProvider:
    """Atomically designate one provider as the workspace default."""
    db.session.query(AIProvider).update({AIProvider.is_default: False})
    db.session.query(AIModel).update({AIModel.is_default: False})

    provider.is_default = True
    for model in provider.models:
        if model.model_id == provider.default_model_id:
            model.is_default = True

    settings = _get_or_create_settings()
    settings.default_provider_id = provider.id
    settings.default_model_id = provider.default_model_id
    db.session.commit()
    return provider


def test_provider_connection(payload: dict[str, Any], *, http_client: Any = None) -> tuple[ConnectionTestResult, AIProvider | None]:
    """Execute a real connection test against an existing provider or unsaved configuration."""
    if not isinstance(payload, dict):
        raise ProviderServiceError("Request body must be a JSON object.", 400)

    provider_id = str(payload.get("providerId") or "").strip() or None
    provider: AIProvider | None = None
    if provider_id:
        provider = db.session.get(AIProvider, provider_id)
        if provider is None:
            raise ProviderServiceError("Provider not found.", 404)

    provider_type = str(
        payload.get("type", provider.type if provider else "custom-openai")
    ).strip().lower()
    if provider_type not in ALLOWED_PROVIDER_TYPES:
        raise ProviderServiceError(f"Unsupported provider type '{provider_type}'.", 400)

    default_fmt = DEFAULT_FORMAT_BY_TYPE.get(provider_type, "openai-compatible")
    api_format = str(
        payload.get("apiFormat", provider.api_format if provider else default_fmt)
    ).strip().lower()
    if api_format not in ALLOWED_API_FORMATS:
        raise ProviderServiceError(f"Unsupported API format '{api_format}'.", 400)

    base_url = str(
        payload.get("baseUrl")
        or (provider.base_url if provider else PROVIDER_DEFAULT_BASE_URLS.get(provider_type, ""))
    ).strip().rstrip("/")
    model_id = str(
        payload.get("modelId")
        or payload.get("defaultModelId")
        or (provider.default_model_id if provider else "")
    ).strip()
    organization_id = (
        str(payload.get("organizationId") or "").strip() or None
        if "organizationId" in payload
        else (provider.organization_id if provider else None)
    )

    if "customHeaders" in payload:
        ok_hdr, parsed_headers, hdr_err = validate_custom_headers(payload.get("customHeaders"))
        if not ok_hdr:
            raise ProviderServiceError(hdr_err, 400, field_errors={"customHeaders": hdr_err})
    elif provider and provider.custom_headers_json:
        _, parsed_headers, _ = validate_custom_headers(provider.custom_headers_json)
    else:
        parsed_headers = {}

    raw_api_key = payload.get("apiKey")
    if isinstance(raw_api_key, str) and raw_api_key.strip() and not is_masked_secret(raw_api_key):
        api_key = raw_api_key.strip()
    elif provider and provider.api_key_encrypted:
        try:
            api_key = decrypt_secret(provider.api_key_encrypted, _encryption_key())
        except ValueError as exc:
            raise ProviderServiceError(str(exc), 500) from exc
    else:
        api_key = ""

    try:
        adapter = get_provider_adapter(provider_type, api_format)
    except ValueError as exc:
        raise ProviderServiceError(str(exc), 400) from exc

    result = adapter.test_connection(
        base_url=base_url,
        api_key=api_key,
        model_id=model_id,
        organization_id=organization_id,
        custom_headers=parsed_headers,
        http_client=http_client,
    )

    # Persist real test outcome for saved providers without modifying credentials.
    if provider is not None:
        provider.status = "connected" if result.ok else "failed"
        provider.last_tested_at = result.checked_at or _utcnow()
        provider.latency_ms = result.latency_ms
        _sync_provider_models(provider)
        tested_model_row = (
            db.session.query(AIModel)
            .filter(AIModel.provider_id == provider.id, AIModel.model_id == model_id)
            .first()
        )
        if tested_model_row is not None:
            if result.ok:
                tested_model_row.access_status = "verified"
                tested_model_row.availability = "Available"
            elif result.model_found is False or result.status_code == 404:
                tested_model_row.access_status = "not_found"
                tested_model_row.availability = "Offline"
            elif result.status_code in (401, 403):
                tested_model_row.access_status = "denied"
                tested_model_row.availability = "Limited"
        db.session.add(
            UsageEvent(
                provider_id=provider.id,
                model_identifier=model_id,
                request_type="test",
                request_status="success" if result.ok else "error",
                status_code=result.status_code or (200 if result.ok else 502),
                latency_ms=result.latency_ms,
            )
        )
        db.session.commit()

    return result, provider
