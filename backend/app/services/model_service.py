from __future__ import annotations

import logging
from typing import Any

from flask import current_app
from sqlalchemy import or_

from ..extensions import db
from ..models import (
    ALLOWED_ACCESS_STATUSES,
    ALLOWED_MODEL_CAPABILITIES,
    AIModel,
    AIProvider,
    WorkspaceSettings,
    _utcnow,
)
from ..security import decrypt_secret, validate_custom_headers
from .provider_adapters import DiscoveryResult, get_provider_adapter

logger = logging.getLogger(__name__)

ALLOWED_CATEGORIES = (
    "General Purpose",
    "Reasoning",
    "Coding",
    "Fast Response",
    "Custom Models",
)
ALLOWED_SPEED_TIERS = ("Instant", "Fast", "Deep")
ALLOWED_AVAILABILITIES = ("Available", "Limited", "Offline")


class ModelServiceError(Exception):
    """Domain error mapped cleanly to HTTP responses in Model Library routes."""

    def __init__(self, message: str, status_code: int = 400, field_errors: dict[str, str] | None = None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.field_errors = field_errors or {}


def _encryption_key() -> str:
    return current_app.config.get("ENCRYPTION_KEY", "")


def _escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _validate_optional_int(value: Any, field: str, *, min_value: int = 1) -> int | None:
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        raise ModelServiceError(f"{field} must be a positive integer.", 400, {field: "Must be a positive integer."})
    try:
        num = int(value)
    except (TypeError, ValueError) as exc:
        raise ModelServiceError(f"{field} must be a positive integer.", 400, {field: "Must be a positive integer."}) from exc
    if num < min_value:
        raise ModelServiceError(f"{field} must be at least {min_value}.", 400, {field: f"Must be at least {min_value}."})
    return num


def _validate_optional_price(value: Any, field: str) -> float | None:
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        raise ModelServiceError(f"{field} must be a non-negative number.", 400, {field: "Must be non-negative."})
    try:
        num = float(value)
    except (TypeError, ValueError) as exc:
        raise ModelServiceError(f"{field} must be a non-negative number.", 400, {field: "Must be non-negative."}) from exc
    if num < 0:
        raise ModelServiceError(f"{field} cannot be negative.", 400, {field: "Cannot be negative."})
    return round(num, 6)


def _validate_capabilities(raw: Any) -> list[str]:
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise ModelServiceError("capabilities must be a list of verified capability names.", 400)
    cleaned: list[str] = []
    for item in raw:
        val = str(item).strip().lower()
        if val not in ALLOWED_MODEL_CAPABILITIES:
            raise ModelServiceError(
                f"Unsupported capability '{val}'. Allowed: {', '.join(ALLOWED_MODEL_CAPABILITIES)}.",
                400,
            )
        if val not in cleaned:
            cleaned.append(val)
    return cleaned


def query_models(
    *,
    query: str | None = None,
    provider_id: str | None = None,
    category: str | None = None,
    availability: str | None = None,
    page: int = 1,
    page_size: int = 100,
) -> dict[str, Any]:
    safe_page = max(1, int(page or 1))
    safe_page_size = min(200, max(1, int(page_size or 100)))
    stmt = db.session.query(AIModel)

    clean_provider = (provider_id or "").strip()
    if clean_provider and clean_provider.lower() != "all":
        stmt = stmt.filter(AIModel.provider_id == clean_provider)

    clean_category = (category or "").strip()
    if clean_category and clean_category.lower() != "all":
        stmt = stmt.filter(AIModel.category == clean_category)

    clean_availability = (availability or "").strip()
    if clean_availability and clean_availability.lower() != "all":
        stmt = stmt.filter(AIModel.availability == clean_availability)

    clean_q = (query or "").strip()
    if clean_q:
        pattern = f"%{_escape_like(clean_q)}%"
        stmt = stmt.filter(
            or_(
                AIModel.name.ilike(pattern, escape="\\"),
                AIModel.model_id.ilike(pattern, escape="\\"),
                AIModel.description.ilike(pattern, escape="\\"),
                AIModel.category.ilike(pattern, escape="\\"),
            )
        )

    stmt = stmt.order_by(AIModel.is_default.desc(), AIModel.name.asc(), AIModel.created_at.desc())
    total = stmt.count()
    total_pages = max(1, (total + safe_page_size - 1) // safe_page_size)
    rows = stmt.offset((safe_page - 1) * safe_page_size).limit(safe_page_size).all()
    return {
        "models": [row.to_dict() for row in rows],
        "pagination": {
            "page": safe_page,
            "pageSize": safe_page_size,
            "total": total,
            "totalPages": total_pages,
        },
    }


def get_model(model_record_id: str) -> AIModel:
    model = db.session.get(AIModel, model_record_id)
    if model is None:
        raise ModelServiceError("Model not found.", 404)
    return model


def list_provider_models(provider_id: str) -> list[dict[str, Any]]:
    provider = db.session.get(AIProvider, provider_id)
    if provider is None:
        raise ModelServiceError("Provider not found.", 404)
    rows = (
        db.session.query(AIModel)
        .filter(AIModel.provider_id == provider.id)
        .order_by(AIModel.is_default.desc(), AIModel.name.asc())
        .all()
    )
    return [row.to_dict() for row in rows]


def _append_model_to_provider(provider: AIProvider, model_id: str) -> None:
    models = provider.get_configured_models()
    if model_id not in models:
        models.append(model_id)
        provider.set_configured_models(models)


def _remove_model_from_provider(provider: AIProvider, model_id: str) -> None:
    models = [m for m in provider.get_configured_models() if m != model_id]
    provider.set_configured_models(models)
    if provider.default_model_id == model_id and models:
        provider.default_model_id = models[0]


def register_manual_model(payload: dict[str, Any]) -> AIModel:
    if not isinstance(payload, dict):
        raise ModelServiceError("Request body must be a JSON object.", 400)

    provider_id = str(payload.get("providerId") or "").strip()
    if not provider_id:
        raise ModelServiceError("Select a provider for this model.", 400, {"providerId": "Provider is required."})
    provider = db.session.get(AIProvider, provider_id)
    if provider is None:
        raise ModelServiceError("Selected provider was not found.", 404)

    model_id = str(payload.get("modelId") or "").strip()
    if not model_id or any(ch.isspace() for ch in model_id) or len(model_id) > 160:
        raise ModelServiceError(
            "Model identifier must be 1–160 characters without spaces.",
            400,
            {"modelId": "Valid model ID without spaces is required."},
        )

    existing = (
        db.session.query(AIModel)
        .filter(AIModel.provider_id == provider.id, AIModel.model_id == model_id)
        .first()
    )
    if existing is not None:
        raise ModelServiceError(
            f"Model '{model_id}' is already registered under '{provider.name}'.",
            409,
        )

    display_name = str(payload.get("name") or model_id).strip()[:160] or model_id
    category = str(payload.get("category") or ("Custom Models" if provider.is_custom else "General Purpose")).strip()
    if category not in ALLOWED_CATEGORIES:
        raise ModelServiceError(f"Unsupported category '{category}'.", 400)

    speed_tier = str(payload.get("speedTier") or "Fast").strip()
    if speed_tier not in ALLOWED_SPEED_TIERS:
        raise ModelServiceError(f"Unsupported speed tier '{speed_tier}'.", 400)

    description = str(payload.get("description") or "").strip()
    ctx_tokens = _validate_optional_int(payload.get("contextWindowTokens"), "contextWindowTokens")
    input_price = _validate_optional_price(payload.get("inputPricePer1M"), "inputPricePer1M")
    output_price = _validate_optional_price(payload.get("outputPricePer1M"), "outputPricePer1M")
    capabilities = _validate_capabilities(payload.get("capabilities"))

    availability = str(payload.get("availability") or "Limited").strip()
    if availability not in ALLOWED_AVAILABILITIES:
        raise ModelServiceError(f"Unsupported availability '{availability}'.", 400)

    model = AIModel(
        name=display_name,
        model_id=model_id,
        provider_id=provider.id,
        category=category,
        context_window=f"{ctx_tokens:,} tokens" if ctx_tokens else "Unverified",
        context_window_tokens=ctx_tokens,
        input_price_per_1m=input_price,
        output_price_per_1m=output_price,
        catalog_status="manual",
        access_status="unverified",
        source="manual",
        availability=availability,
        description=description,
        speed_tier=speed_tier,
        is_default=bool(payload.get("isDefault", False)),
    )
    model.set_capabilities(capabilities)
    db.session.add(model)
    _append_model_to_provider(provider, model_id)
    db.session.flush()

    if model.is_default:
        _apply_default_model(model)
    else:
        db.session.commit()
    return model


def _apply_default_model(model: AIModel) -> None:
    db.session.query(AIModel).update({AIModel.is_default: False})
    db.session.query(AIProvider).update({AIProvider.is_default: False})
    model.is_default = True
    if model.provider is not None:
        model.provider.is_default = True
        model.provider.default_model_id = model.model_id
        _append_model_to_provider(model.provider, model.model_id)

    settings = db.session.get(WorkspaceSettings, 1)
    if settings is None:
        settings = WorkspaceSettings(id=1)
        db.session.add(settings)
    settings.default_provider_id = model.provider_id
    settings.default_model_id = model.model_id
    db.session.commit()


def update_model_record(model_record_id: str, payload: dict[str, Any]) -> AIModel:
    if not isinstance(payload, dict):
        raise ModelServiceError("Request body must be a JSON object.", 400)
    model = get_model(model_record_id)

    if "name" in payload:
        clean_name = str(payload.get("name") or "").strip()
        if not clean_name:
            raise ModelServiceError("Display name cannot be empty.", 400)
        model.name = clean_name[:160]

    if "category" in payload:
        category = str(payload.get("category") or "").strip()
        if category not in ALLOWED_CATEGORIES:
            raise ModelServiceError(f"Unsupported category '{category}'.", 400)
        model.category = category

    if "description" in payload:
        model.description = str(payload.get("description") or "").strip()

    if "speedTier" in payload:
        tier = str(payload.get("speedTier") or "").strip()
        if tier not in ALLOWED_SPEED_TIERS:
            raise ModelServiceError(f"Unsupported speed tier '{tier}'.", 400)
        model.speed_tier = tier

    if "availability" in payload:
        availability = str(payload.get("availability") or "").strip()
        if availability not in ALLOWED_AVAILABILITIES:
            raise ModelServiceError(f"Unsupported availability '{availability}'.", 400)
        model.availability = availability

    if "accessStatus" in payload:
        access_status = str(payload.get("accessStatus") or "").strip().lower()
        if access_status not in ALLOWED_ACCESS_STATUSES:
            raise ModelServiceError(f"Unsupported access status '{access_status}'.", 400)
        model.access_status = access_status

    if "contextWindowTokens" in payload:
        ctx_tokens = _validate_optional_int(payload.get("contextWindowTokens"), "contextWindowTokens")
        model.context_window_tokens = ctx_tokens
        model.context_window = f"{ctx_tokens:,} tokens" if ctx_tokens else "Unverified"

    if "inputPricePer1M" in payload:
        model.input_price_per_1m = _validate_optional_price(payload.get("inputPricePer1M"), "inputPricePer1M")

    if "outputPricePer1M" in payload:
        model.output_price_per_1m = _validate_optional_price(payload.get("outputPricePer1M"), "outputPricePer1M")

    if "capabilities" in payload:
        model.set_capabilities(_validate_capabilities(payload.get("capabilities")))

    if payload.get("isDefault") is True:
        _apply_default_model(model)
    else:
        model.updated_at = _utcnow()
        db.session.commit()
    return model


def delete_model_record(model_record_id: str) -> str:
    model = get_model(model_record_id)
    name = model.name
    model_id = model.model_id
    provider = model.provider
    db.session.delete(model)
    db.session.flush()
    if provider is not None:
        _remove_model_from_provider(provider, model_id)
    db.session.commit()
    return name


def sync_provider_models(
    *,
    provider_id: str | None = None,
    http_client: Any = None,
) -> dict[str, Any]:
    """Discover models via Phase 2 adapters and upsert AIModel catalog rows honestly."""
    if provider_id:
        provider = db.session.get(AIProvider, provider_id)
        if provider is None:
            raise ModelServiceError("Provider not found.", 404)
        targets = [provider]
    else:
        targets = db.session.query(AIProvider).order_by(AIProvider.is_default.desc()).all()

    results: list[dict[str, Any]] = []
    total_added = 0
    total_updated = 0

    for provider in targets:
        if not provider.api_key_encrypted:
            results.append(
                {
                    "providerId": provider.id,
                    "providerName": provider.name,
                    "ok": False,
                    "supported": True,
                    "added": 0,
                    "updated": 0,
                    "message": "No API key configured for this provider.",
                }
            )
            continue

        try:
            api_key = decrypt_secret(provider.api_key_encrypted, _encryption_key())
        except ValueError:
            results.append(
                {
                    "providerId": provider.id,
                    "providerName": provider.name,
                    "ok": False,
                    "supported": True,
                    "added": 0,
                    "updated": 0,
                    "message": "Unable to decrypt provider credentials.",
                }
            )
            continue

        custom_headers: dict[str, str] = {}
        if provider.custom_headers_json:
            ok_hdr, parsed_hdr, _ = validate_custom_headers(provider.custom_headers_json)
            if ok_hdr:
                custom_headers = parsed_hdr

        try:
            adapter = get_provider_adapter(provider.type, provider.api_format)
        except ValueError as exc:
            results.append(
                {
                    "providerId": provider.id,
                    "providerName": provider.name,
                    "ok": False,
                    "supported": False,
                    "added": 0,
                    "updated": 0,
                    "message": str(exc),
                }
            )
            continue

        discovery: DiscoveryResult = adapter.list_models(
            base_url=provider.base_url,
            api_key=api_key,
            organization_id=provider.organization_id,
            custom_headers=custom_headers,
            http_client=http_client,
        )

        if not discovery.ok:
            results.append(
                {
                    "providerId": provider.id,
                    "providerName": provider.name,
                    "ok": False,
                    "supported": discovery.supported,
                    "statusCode": discovery.status_code,
                    "added": 0,
                    "updated": 0,
                    "message": discovery.message,
                }
            )
            continue

        existing_map = {
            m.model_id: m
            for m in db.session.query(AIModel).filter(AIModel.provider_id == provider.id).all()
        }
        added = 0
        updated = 0
        now = discovery.checked_at or _utcnow()

        for item in discovery.models:
            existing = existing_map.get(item.model_id)
            if existing is not None:
                if not existing.description and item.description:
                    existing.description = item.description
                if item.context_window_tokens is not None:
                    existing.context_window_tokens = item.context_window_tokens
                    existing.context_window = f"{item.context_window_tokens:,} tokens"
                if item.capabilities:
                    existing.set_capabilities(list(item.capabilities))
                if item.input_price_per_1m is not None:
                    existing.input_price_per_1m = item.input_price_per_1m
                if item.output_price_per_1m is not None:
                    existing.output_price_per_1m = item.output_price_per_1m
                existing.catalog_status = "discovered"
                existing.last_synced_at = now
                existing.updated_at = now
                # Keep access_status distinct: catalog listing never proves API key access.
                if existing.access_status not in ("verified", "denied"):
                    existing.access_status = "unverified"
                updated += 1
            else:
                new_model = AIModel(
                    name=item.display_name or item.model_id,
                    model_id=item.model_id,
                    provider_id=provider.id,
                    category="Custom Models" if provider.is_custom else "General Purpose",
                    context_window=(
                        f"{item.context_window_tokens:,} tokens"
                        if item.context_window_tokens
                        else "Unverified"
                    ),
                    context_window_tokens=item.context_window_tokens,
                    input_price_per_1m=item.input_price_per_1m,
                    output_price_per_1m=item.output_price_per_1m,
                    catalog_status="discovered",
                    access_status="unverified",
                    source="discovered",
                    availability="Limited",
                    description=item.description or f"Discovered from {provider.name} model catalog.",
                    speed_tier="Fast",
                    is_default=False,
                    last_synced_at=now,
                )
                new_model.set_capabilities(list(item.capabilities))
                db.session.add(new_model)
                added += 1

            _append_model_to_provider(provider, item.model_id)

        db.session.commit()
        total_added += added
        total_updated += updated
        results.append(
            {
                "providerId": provider.id,
                "providerName": provider.name,
                "ok": True,
                "supported": True,
                "statusCode": discovery.status_code,
                "added": added,
                "updated": updated,
                "totalDiscovered": len(discovery.models),
                "message": discovery.message,
                "syncedAt": now.isoformat(),
            }
        )

    return {
        "results": results,
        "summary": {
            "providersChecked": len(results),
            "totalAdded": total_added,
            "totalUpdated": total_updated,
        },
    }
