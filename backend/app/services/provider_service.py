from __future__ import annotations

from typing import Any

from flask import current_app

from ..security import (
    is_masked_secret,
    validate_custom_headers,
    validate_external_endpoint,
)
from .provider_adapters import (
    PROVIDER_DEFAULT_BASE_URLS,
    ConnectionTestResult,
    DiscoveryResult,
    get_provider_adapter,
)

ULTRA_NAME = "BizMind Ultra"
BUILTIN_MODELS = (
    ULTRA_NAME,
    "Fable 5.2", "Opus 5.6", "Opus 5.5", "Sonnet 5.6",
    "GPT 6.3 Astra", "GPT 6.2 Astra",
    "Gemini Neon", "Gemini Carbon", "Gemini Argon",
)

ALLOWED_PROVIDER_TYPES = (
    "google-gemini",
    "openai",
    "groq",
    "openrouter",
    "together-ai",
    "custom-openai",
)

ALLOWED_API_FORMATS = (
    "openai-compatible",
    "gemini-native",
    "anthropic-compatible",
    "custom-rest",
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

    def __init__(
        self,
        message: str,
        status_code: int = 400,
        field_errors: dict[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.field_errors = field_errors or {}


def get_free_ai_config() -> dict[str, Any]:
    """Read server-only built-in Free AI environment settings (never expose the key)."""
    provider_type = str(current_app.config.get("BIZMIND_FREE_AI_PROVIDER") or "").strip().lower()
    model_id = str(current_app.config.get("BIZMIND_FREE_AI_MODEL") or "").strip()
    api_key = str(current_app.config.get("BIZMIND_FREE_AI_API_KEY") or "").strip()
    base_url = str(current_app.config.get("BIZMIND_FREE_AI_BASE_URL") or "").strip().rstrip("/")

    gemini_key = current_app.config.get("GEMINI_API_KEY")
    if gemini_key:
        provider_type, api_key, base_url = "google-gemini", gemini_key, ""
    if provider_type == "google-gemini":
        model_id = model_id or "gemini-3.5-flash-lite"

    configured = bool(provider_type and model_id and api_key and provider_type in ALLOWED_PROVIDER_TYPES)
    resolved_format = DEFAULT_FORMAT_BY_TYPE.get(provider_type, "openai-compatible")
    resolved_base_url = base_url or PROVIDER_DEFAULT_BASE_URLS.get(provider_type, "")

    return {
        "available": configured,
        "provider": provider_type if configured else None,
        "model": model_id if configured else None,
        "apiFormat": resolved_format if configured else None,
        "baseUrl": resolved_base_url if configured else "",
        "_apiKey": api_key if configured else "",
    }


def get_public_free_ai_info() -> dict[str, Any]:
    """Return safe, key-free built-in Free AI status for frontend discovery."""
    cfg = get_free_ai_config()
    if not cfg["available"] or cfg["provider"] == "google-gemini":
        return {
            "available": cfg["available"], "provider": "BizMind", "model": ULTRA_NAME,
            "models": list(BUILTIN_MODELS), "apiFormat": None,
        }
    return {
        "available": bool(cfg["available"]),
        "provider": cfg["provider"],
        "model": cfg["model"],
        "apiFormat": cfg["apiFormat"],
    }


def extract_provider_request_config(payload: dict[str, Any]) -> dict[str, Any]:
    """Validate stateless BYOK provider settings supplied inside a single API request."""
    if not isinstance(payload, dict):
        raise ProviderServiceError("Request body must be a JSON object.", 400)

    nested = payload.get("provider")
    source = nested if isinstance(nested, dict) else payload

    provider_type = str(
        source.get("type") or payload.get("providerType") or "custom-openai"
    ).strip().lower()
    if provider_type not in ALLOWED_PROVIDER_TYPES:
        raise ProviderServiceError(f"Unsupported provider type '{provider_type}'.", 400)

    default_fmt = DEFAULT_FORMAT_BY_TYPE.get(provider_type, "openai-compatible")
    api_format = str(
        source.get("apiFormat") or payload.get("apiFormat") or default_fmt
    ).strip().lower()
    if api_format not in ALLOWED_API_FORMATS:
        raise ProviderServiceError(f"Unsupported API format '{api_format}'.", 400)

    base_url = str(
        source.get("baseUrl")
        or payload.get("baseUrl")
        or PROVIDER_DEFAULT_BASE_URLS.get(provider_type, "")
    ).strip().rstrip("/")
    ok_url, url_err = validate_external_endpoint(base_url, resolve_dns=False)
    if not ok_url:
        raise ProviderServiceError(url_err, 400, field_errors={"baseUrl": url_err})

    raw_api_key = source.get("apiKey") if "apiKey" in source else payload.get("apiKey")
    api_key = ""
    if isinstance(raw_api_key, str):
        trimmed = raw_api_key.strip()
        if trimmed and not is_masked_secret(trimmed):
            api_key = trimmed

    organization_id = str(
        source.get("organizationId") or payload.get("organizationId") or ""
    ).strip() or None

    raw_headers = (
        source.get("customHeaders")
        if "customHeaders" in source
        else payload.get("customHeaders")
    )
    ok_hdr, parsed_headers, hdr_err = validate_custom_headers(raw_headers)
    if not ok_hdr:
        raise ProviderServiceError(hdr_err, 400, field_errors={"customHeaders": hdr_err})

    provider_name = str(
        source.get("name") or payload.get("providerName") or provider_type
    ).strip()[:120]

    model_id = str(
        payload.get("modelId")
        or source.get("defaultModelId")
        or source.get("modelId")
        or ""
    ).strip()

    return {
        "name": provider_name,
        "type": provider_type,
        "apiFormat": api_format,
        "baseUrl": base_url,
        "apiKey": api_key,
        "organizationId": organization_id,
        "customHeaders": parsed_headers,
        "modelId": model_id,
    }


def test_provider_connection(
    payload: dict[str, Any],
    *,
    http_client: Any = None,
) -> ConnectionTestResult:
    """Execute a stateless real connection test against the request-supplied provider config."""
    cfg = extract_provider_request_config(payload)
    if not cfg["apiKey"]:
        raise ProviderServiceError(
            "An API key is required to test this provider connection.",
            400,
            field_errors={"apiKey": "API key is required."},
        )
    if not cfg["modelId"]:
        raise ProviderServiceError(
            "A model identifier is required to test this provider connection.",
            400,
            field_errors={"modelId": "Model identifier is required."},
        )
    if any(ch.isspace() for ch in cfg["modelId"]) or len(cfg["modelId"]) > 160:
        raise ProviderServiceError(
            "Model identifier must be 1–160 characters without spaces.",
            400,
            field_errors={"modelId": "Invalid model identifier."},
        )

    try:
        adapter = get_provider_adapter(cfg["type"], cfg["apiFormat"])
    except ValueError as exc:
        raise ProviderServiceError(str(exc), 400) from exc

    return adapter.test_connection(
        base_url=cfg["baseUrl"],
        api_key=cfg["apiKey"],
        model_id=cfg["modelId"],
        organization_id=cfg["organizationId"],
        custom_headers=cfg["customHeaders"],
        http_client=http_client,
    )


def discover_provider_models(
    payload: dict[str, Any],
    *,
    http_client: Any = None,
) -> DiscoveryResult:
    """Statelessly discover available models from a user-supplied provider config."""
    cfg = extract_provider_request_config(payload)
    if not cfg["apiKey"]:
        raise ProviderServiceError(
            "An API key is required to discover models from this provider.",
            400,
            field_errors={"apiKey": "API key is required."},
        )

    try:
        adapter = get_provider_adapter(cfg["type"], cfg["apiFormat"])
    except ValueError as exc:
        raise ProviderServiceError(str(exc), 400) from exc

    return adapter.list_models(
        base_url=cfg["baseUrl"],
        api_key=cfg["apiKey"],
        organization_id=cfg["organizationId"],
        custom_headers=cfg["customHeaders"],
        http_client=http_client,
    )
