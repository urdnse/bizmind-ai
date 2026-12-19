from __future__ import annotations

import json
import logging
import time
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlparse

from ..security import (
    EndpointValidationError,
    safe_http_request,
    validate_external_endpoint,
)

logger = logging.getLogger(__name__)

DEFAULT_CONNECT_TIMEOUT = 5.0
DEFAULT_READ_TIMEOUT = 15.0
DEFAULT_CHAT_TIMEOUT = 60.0

PROVIDER_DEFAULT_BASE_URLS = {
    "google-gemini": "https://generativelanguage.googleapis.com",
    "openai": "https://api.openai.com/v1",
    "groq": "https://api.groq.com/openai/v1",
    "openrouter": "https://openrouter.ai/api/v1",
    "together-ai": "https://api.together.xyz/v1",
}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _redact_secret_from_message(message: str, api_key: str) -> str:
    """Strip any accidental echo of an API credential from outbound error strings."""
    cleaned = message or "Provider request failed."
    if api_key and len(api_key) >= 4:
        cleaned = cleaned.replace(api_key, "[REDACTED]")
    return cleaned[:400]


def _normalize_base_url(base_url: str) -> str:
    return (base_url or "").strip().rstrip("/")


def _extract_provider_error(response: Any) -> str:
    """Extract a concise human-readable error message from a JSON error body."""
    try:
        body = response.json()
    except Exception:
        body = None
    if isinstance(body, dict):
        err = body.get("error")
        if isinstance(err, dict):
            msg = err.get("message") or err.get("type") or err.get("code")
            if msg:
                return str(msg)
        elif isinstance(err, str) and err.strip():
            return err.strip()
        msg = body.get("message") or body.get("detail")
        if isinstance(msg, str) and msg.strip():
            return msg.strip()
    return f"Provider returned HTTP {getattr(response, 'status_code', 'error')}."


def _classify_http_status(status_code: int, detail: str, model_id: str) -> str:
    if status_code == 401:
        return f"Authentication failed (HTTP 401): Invalid or revoked API key. {detail}"
    if status_code == 403:
        return f"Access denied (HTTP 403): Key lacks permission for this endpoint or model. {detail}"
    if status_code == 404:
        return f"Endpoint or model '{model_id}' was not found (HTTP 404). {detail}"
    if status_code == 429:
        return f"Rate limit or quota reached (HTTP 429). {detail}"
    if 500 <= status_code < 600:
        return f"Upstream provider error (HTTP {status_code}). {detail}"
    return f"Connection failed (HTTP {status_code}): {detail}"


def _classify_chat_http_error(status_code: int, detail: str, model_id: str) -> tuple[str, str]:
    """Map provider HTTP errors to (error_category, user_friendly_message)."""
    lower = (detail or "").lower()
    if status_code == 401:
        return "invalid_api_key", f"Authentication failed (HTTP 401): Invalid or revoked API key. {detail}"
    if status_code == 402 or (
        status_code == 429 and any(tok in lower for tok in ("insufficient", "quota", "credit", "billing"))
    ):
        return (
            "insufficient_credits",
            f"Provider reported insufficient API credits or quota (HTTP {status_code}). {detail}",
        )
    if status_code == 403:
        return "access_denied", f"Access denied (HTTP 403): Key lacks permission for model '{model_id}'. {detail}"
    if status_code == 404 or (status_code == 400 and "model" in lower and ("not found" in lower or "exist" in lower or "unsupported" in lower)):
        return "unsupported_model", f"Model '{model_id}' is unsupported or unavailable on this endpoint (HTTP {status_code}). {detail}"
    if status_code == 429:
        return "rate_limit", f"Rate limit reached (HTTP 429). Wait a moment and retry. {detail}"
    if status_code in (500, 502, 503, 504):
        return "provider_outage", f"Provider is temporarily unavailable (HTTP {status_code}). {detail}"
    return "provider_error", f"Provider request failed (HTTP {status_code}). {detail}"


def _int_or_none(value: Any) -> int | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int) and value >= 0:
        return value
    return None


def _parse_retry_after(response: Any) -> float | None:
    """Parse HTTP Retry-After header (seconds or HTTP-date) safely into non-negative seconds."""
    headers = getattr(response, "headers", None) or {}
    raw = headers.get("Retry-After") or headers.get("retry-after")
    if raw is None:
        return None
    text = str(raw).strip()
    if not text:
        return None
    try:
        secs = float(text)
        return secs if secs >= 0 else None
    except ValueError:
        pass
    try:
        from email.utils import parsedate_to_datetime

        dt = parsedate_to_datetime(text)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        delta = (dt - _utcnow()).total_seconds()
        return max(0.0, delta)
    except Exception:
        return None


@dataclass(frozen=True)
class TokenUsage:
    input_tokens: int | None = None
    output_tokens: int | None = None
    total_tokens: int | None = None

    def to_dict(self) -> dict[str, int | None] | None:
        if self.input_tokens is None and self.output_tokens is None and self.total_tokens is None:
            return None
        return {
            "inputTokens": self.input_tokens,
            "outputTokens": self.output_tokens,
            "totalTokens": self.total_tokens,
        }


@dataclass(frozen=True)
class ChatCompletionResult:
    ok: bool
    content: str
    protocol: str
    status_code: int | None
    latency_ms: int | None
    usage: TokenUsage | None = None
    error_message: str | None = None
    error_category: str | None = None
    retry_after: float | None = None


@dataclass(frozen=True)
class StreamChunk:
    kind: str  # 'delta' | 'done' | 'error'
    text: str = ""
    usage: TokenUsage | None = None
    status_code: int | None = None
    error_message: str | None = None
    error_category: str | None = None
    retry_after: float | None = None


def _float_or_none(value: Any) -> float | None:
    if isinstance(value, bool) or value is None:
        return None
    try:
        num = float(value)
        return num if num >= 0 else None
    except (TypeError, ValueError):
        return None


@dataclass(frozen=True)
class DiscoveredModel:
    model_id: str
    display_name: str
    description: str = ""
    context_window_tokens: int | None = None
    capabilities: tuple[str, ...] = ()
    input_price_per_1m: float | None = None
    output_price_per_1m: float | None = None


@dataclass(frozen=True)
class DiscoveryResult:
    ok: bool
    supported: bool
    models: list[DiscoveredModel]
    status_code: int | None
    message: str
    checked_at: datetime


@dataclass(frozen=True)
class ConnectionTestResult:
    ok: bool
    status_code: int | None
    latency_ms: int | None
    message: str
    model_found: bool | None
    checked_at: datetime
    protocol: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "connected": self.ok,
            "status": "connected" if self.ok else "failed",
            "statusCode": self.status_code,
            "latencyMs": self.latency_ms,
            "latencyLabel": f"{self.latency_ms} ms" if self.latency_ms is not None else "Timeout",
            "message": self.message,
            "modelFound": self.model_found,
            "checkedAt": self.checked_at.isoformat(),
            "protocol": self.protocol,
        }


class BaseProviderAdapter:
    protocol_name = "unknown"
    supports_streaming = False

    def test_connection(
        self,
        *,
        base_url: str,
        api_key: str,
        model_id: str,
        organization_id: str | None = None,
        custom_headers: dict[str, str] | None = None,
        http_client: Any = None,
    ) -> ConnectionTestResult:
        raise NotImplementedError

    def list_models(
        self,
        *,
        base_url: str,
        api_key: str,
        organization_id: str | None = None,
        custom_headers: dict[str, str] | None = None,
        http_client: Any = None,
    ) -> DiscoveryResult:
        return DiscoveryResult(
            ok=False,
            supported=False,
            models=[],
            status_code=501,
            message="Automatic model discovery is not supported for this provider protocol. Register models manually.",
            checked_at=_utcnow(),
        )

    def send_chat(
        self,
        *,
        base_url: str,
        api_key: str,
        model_id: str,
        messages: list[dict[str, str]],
        temperature: float | None = None,
        max_tokens: int | None = None,
        organization_id: str | None = None,
        custom_headers: dict[str, str] | None = None,
        http_client: Any = None,
    ) -> ChatCompletionResult:
        raise NotImplementedError

    def stream_chat(
        self,
        *,
        base_url: str,
        api_key: str,
        model_id: str,
        messages: list[dict[str, str]],
        temperature: float | None = None,
        max_tokens: int | None = None,
        organization_id: str | None = None,
        custom_headers: dict[str, str] | None = None,
        http_client: Any = None,
    ) -> Iterator[StreamChunk]:
        result = self.send_chat(
            base_url=base_url,
            api_key=api_key,
            model_id=model_id,
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens,
            organization_id=organization_id,
            custom_headers=custom_headers,
            http_client=http_client,
        )
        if not result.ok:
            yield StreamChunk(
                kind="error",
                status_code=result.status_code,
                error_message=result.error_message or "Provider request failed.",
                error_category=result.error_category or "provider_error",
            )
            return
        if result.content:
            yield StreamChunk(kind="delta", text=result.content)
        yield StreamChunk(kind="done", usage=result.usage, status_code=result.status_code or 200)


class GoogleGeminiAdapter(BaseProviderAdapter):
    """Official Google GenAI SDK adapter (never uses OpenAI protocol assumptions)."""

    protocol_name = "gemini-native"
    supports_streaming = True

    def test_connection(
        self,
        *,
        base_url: str,
        api_key: str,
        model_id: str,
        organization_id: str | None = None,
        custom_headers: dict[str, str] | None = None,
        http_client: Any = None,
    ) -> ConnectionTestResult:
        checked_at = _utcnow()
        target_url = _normalize_base_url(base_url or PROVIDER_DEFAULT_BASE_URLS["google-gemini"])
        ok, err = validate_external_endpoint(target_url, resolve_dns=True)
        if not ok:
            return ConnectionTestResult(
                ok=False,
                status_code=400,
                latency_ms=None,
                message=err,
                model_found=None,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )

        if not api_key or not api_key.strip():
            return ConnectionTestResult(
                ok=False,
                status_code=401,
                latency_ms=None,
                message="A Google Gemini API key is required to test this connection.",
                model_found=None,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )

        clean_model = (model_id or "").strip()
        if not clean_model:
            return ConnectionTestResult(
                ok=False,
                status_code=400,
                latency_ms=None,
                message="A Gemini model identifier (e.g. gemini-2.5-flash) is required.",
                model_found=None,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )

        try:
            from google import genai
            from google.genai import types
        except ImportError:
            return ConnectionTestResult(
                ok=False,
                status_code=500,
                latency_ms=None,
                message="Official google-genai SDK is not installed in the backend environment.",
                model_found=None,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )

        http_opt_kwargs: dict[str, Any] = {
            "timeout": int(DEFAULT_READ_TIMEOUT * 1000),
        }
        parsed = urlparse(target_url)
        default_host = urlparse(PROVIDER_DEFAULT_BASE_URLS["google-gemini"]).netloc.lower()
        if parsed.netloc.lower() != default_host:
            http_opt_kwargs["base_url"] = target_url
        if custom_headers:
            http_opt_kwargs["headers"] = dict(custom_headers)

        started = time.perf_counter()
        try:
            client = genai.Client(
                api_key=api_key.strip(),
                http_options=types.HttpOptions(**http_opt_kwargs),
            )
            sdk_model_name = (
                clean_model if clean_model.startswith("models/") else f"models/{clean_model}"
            )
            model_info = client.models.get(model=sdk_model_name)
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            resolved_name = getattr(model_info, "name", None) or sdk_model_name
            return ConnectionTestResult(
                ok=True,
                status_code=200,
                latency_ms=elapsed_ms,
                message=f"Verified Gemini API access for {resolved_name} via official Google GenAI SDK.",
                model_found=True,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )
        except Exception as exc:
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            status_code = getattr(exc, "code", None)
            if not isinstance(status_code, int):
                status_code = getattr(exc, "status_code", None)
            safe_detail = _redact_secret_from_message(str(exc), api_key)
            if isinstance(status_code, int):
                message = _classify_http_status(status_code, safe_detail, clean_model)
            else:
                message = f"Gemini connection check failed: {safe_detail}"
            logger.warning("Gemini provider connection test failed (status=%s).", status_code)
            return ConnectionTestResult(
                ok=False,
                status_code=status_code if isinstance(status_code, int) else None,
                latency_ms=elapsed_ms,
                message=message,
                model_found=False if status_code == 404 else None,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )


    def list_models(
        self,
        *,
        base_url: str,
        api_key: str,
        organization_id: str | None = None,
        custom_headers: dict[str, str] | None = None,
        http_client: Any = None,
    ) -> DiscoveryResult:
        checked_at = _utcnow()
        if not api_key or not api_key.strip():
            return DiscoveryResult(
                ok=False,
                supported=True,
                models=[],
                status_code=401,
                message="A Google Gemini API key is required to discover models.",
                checked_at=checked_at,
            )
        try:
            client, _types = self._prepare_gemini_client(
                base_url=base_url,
                api_key=api_key,
                custom_headers=custom_headers,
                timeout_seconds=DEFAULT_READ_TIMEOUT,
            )
            items = list(client.models.list())
            discovered: list[DiscoveredModel] = []
            for item in items:
                raw_name = str(getattr(item, "name", "") or "").strip()
                if not raw_name:
                    continue
                model_id = raw_name[len("models/") :] if raw_name.startswith("models/") else raw_name
                display_name = str(getattr(item, "display_name", "") or model_id).strip() or model_id
                desc = str(getattr(item, "description", "") or "").strip()
                ctx = _int_or_none(getattr(item, "input_token_limit", None))
                methods = (
                    getattr(item, "supported_actions", None)
                    or getattr(item, "supported_generation_methods", None)
                    or []
                )
                caps: list[str] = []
                for m in methods:
                    ml = str(m).lower()
                    if "generatecontent" in ml or ml == "generate_content":
                        if "text_generation" not in caps:
                            caps.append("text_generation")
                    if "streamgeneratecontent" in ml or "stream" in ml:
                        if "streaming" not in caps:
                            caps.append("streaming")
                    if "embed" in ml:
                        if "embeddings" not in caps:
                            caps.append("embeddings")
                    if "generateimages" in ml or "imagen" in ml:
                        if "image_generation" not in caps:
                            caps.append("image_generation")
                discovered.append(
                    DiscoveredModel(
                        model_id=model_id,
                        display_name=display_name,
                        description=desc,
                        context_window_tokens=ctx,
                        capabilities=tuple(caps),
                    )
                )
            return DiscoveryResult(
                ok=True,
                supported=True,
                models=discovered,
                status_code=200,
                message=f"Discovered {len(discovered)} model(s) from Google Gemini.",
                checked_at=checked_at,
            )
        except EndpointValidationError as exc:
            return DiscoveryResult(
                ok=False,
                supported=True,
                models=[],
                status_code=400,
                message=str(exc),
                checked_at=checked_at,
            )
        except ImportError:
            return DiscoveryResult(
                ok=False,
                supported=False,
                models=[],
                status_code=500,
                message="Official google-genai SDK is not installed in the backend environment.",
                checked_at=checked_at,
            )
        except Exception as exc:
            status_code = getattr(exc, "code", None)
            if not isinstance(status_code, int):
                status_code = getattr(exc, "status_code", None)
            safe_detail = _redact_secret_from_message(str(exc), api_key)
            return DiscoveryResult(
                ok=False,
                supported=True,
                models=[],
                status_code=status_code if isinstance(status_code, int) else 502,
                message=f"Gemini model discovery failed: {safe_detail}",
                checked_at=checked_at,
            )

    def _prepare_gemini_client(
        self,
        *,
        base_url: str,
        api_key: str,
        custom_headers: dict[str, str] | None,
        timeout_seconds: float,
    ):
        from google import genai
        from google.genai import types

        target_url = _normalize_base_url(base_url or PROVIDER_DEFAULT_BASE_URLS["google-gemini"])
        ok, err = validate_external_endpoint(target_url, resolve_dns=True)
        if not ok:
            raise EndpointValidationError(err)

        http_opt_kwargs: dict[str, Any] = {
            "timeout": int(timeout_seconds * 1000),
        }
        parsed = urlparse(target_url)
        default_host = urlparse(PROVIDER_DEFAULT_BASE_URLS["google-gemini"]).netloc.lower()
        if parsed.netloc.lower() != default_host:
            http_opt_kwargs["base_url"] = target_url
        if custom_headers:
            http_opt_kwargs["headers"] = dict(custom_headers)

        client = genai.Client(
            api_key=api_key.strip(),
            http_options=types.HttpOptions(**http_opt_kwargs),
        )
        return client, types

    def _build_gemini_contents(self, types: Any, messages: list[dict[str, str]]) -> tuple[list[Any], str | None]:
        system_parts: list[str] = []
        contents: list[Any] = []
        for msg in messages:
            role = (msg.get("role") or "user").strip().lower()
            text = str(msg.get("content") or "")
            if not text.strip():
                continue
            if role == "system":
                system_parts.append(text.strip())
                continue
            gemini_role = "model" if role == "assistant" else "user"
            contents.append(
                types.Content(
                    role=gemini_role,
                    parts=[types.Part.from_text(text=text)],
                )
            )
        system_instruction = "\n\n".join(system_parts) if system_parts else None
        return contents, system_instruction

    def _extract_gemini_usage(self, response: Any) -> TokenUsage | None:
        meta = getattr(response, "usage_metadata", None)
        if meta is None:
            return None
        inp = _int_or_none(getattr(meta, "prompt_token_count", None))
        out = _int_or_none(getattr(meta, "candidates_token_count", None))
        tot = _int_or_none(getattr(meta, "total_token_count", None))
        if inp is None and out is None and tot is None:
            return None
        return TokenUsage(input_tokens=inp, output_tokens=out, total_tokens=tot)

    def _extract_gemini_text(self, response: Any) -> str:
        raw_text = getattr(response, "text", None)
        if isinstance(raw_text, str) and raw_text:
            return raw_text
        candidates = getattr(response, "candidates", None) or []
        parts_out: list[str] = []
        for cand in candidates:
            content = getattr(cand, "content", None)
            for part in getattr(content, "parts", None) or []:
                t = getattr(part, "text", None)
                if isinstance(t, str) and t:
                    parts_out.append(t)
        return "".join(parts_out)

    def send_chat(
        self,
        *,
        base_url: str,
        api_key: str,
        model_id: str,
        messages: list[dict[str, str]],
        temperature: float | None = None,
        max_tokens: int | None = None,
        organization_id: str | None = None,
        custom_headers: dict[str, str] | None = None,
        http_client: Any = None,
    ) -> ChatCompletionResult:
        if not api_key or not api_key.strip():
            return ChatCompletionResult(
                ok=False,
                content="",
                protocol=self.protocol_name,
                status_code=401,
                latency_ms=None,
                error_message="Google Gemini API key is not configured for this provider.",
                error_category="invalid_api_key",
            )
        clean_model = (model_id or "").strip()
        if not clean_model:
            return ChatCompletionResult(
                ok=False,
                content="",
                protocol=self.protocol_name,
                status_code=400,
                latency_ms=None,
                error_message="Select a valid Gemini model identifier.",
                error_category="unsupported_model",
            )

        started = time.perf_counter()
        try:
            client, types = self._prepare_gemini_client(
                base_url=base_url,
                api_key=api_key,
                custom_headers=custom_headers,
                timeout_seconds=DEFAULT_CHAT_TIMEOUT,
            )
            contents, system_instruction = self._build_gemini_contents(types, messages)
            cfg_kwargs: dict[str, Any] = {}
            if system_instruction:
                cfg_kwargs["system_instruction"] = system_instruction
            if temperature is not None:
                cfg_kwargs["temperature"] = float(temperature)
            if max_tokens is not None:
                cfg_kwargs["max_output_tokens"] = int(max_tokens)
            config = types.GenerateContentConfig(**cfg_kwargs) if cfg_kwargs else None

            response = client.models.generate_content(
                model=clean_model,
                contents=contents,
                config=config,
            )
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            text = self._extract_gemini_text(response)
            if not text:
                return ChatCompletionResult(
                    ok=False,
                    content="",
                    protocol=self.protocol_name,
                    status_code=502,
                    latency_ms=elapsed_ms,
                    error_message="Gemini returned an empty or malformed response.",
                    error_category="malformed_response",
                )
            return ChatCompletionResult(
                ok=True,
                content=text,
                protocol=self.protocol_name,
                status_code=200,
                latency_ms=elapsed_ms,
                usage=self._extract_gemini_usage(response),
            )
        except EndpointValidationError as exc:
            return ChatCompletionResult(
                ok=False,
                content="",
                protocol=self.protocol_name,
                status_code=400,
                latency_ms=None,
                error_message=str(exc),
                error_category="invalid_endpoint",
            )
        except ImportError:
            return ChatCompletionResult(
                ok=False,
                content="",
                protocol=self.protocol_name,
                status_code=500,
                latency_ms=None,
                error_message="Official google-genai SDK is not installed in the backend environment.",
                error_category="provider_error",
            )
        except Exception as exc:
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            status_code = getattr(exc, "code", None)
            if not isinstance(status_code, int):
                status_code = getattr(exc, "status_code", None)
            safe_detail = _redact_secret_from_message(str(exc), api_key)
            if isinstance(status_code, int):
                cat, msg = _classify_chat_http_error(status_code, safe_detail, clean_model)
            else:
                cat, msg = "provider_error", f"Gemini chat request failed: {safe_detail}"
            logger.warning("Gemini chat request failed (category=%s, status=%s).", cat, status_code)
            return ChatCompletionResult(
                ok=False,
                content="",
                protocol=self.protocol_name,
                status_code=status_code if isinstance(status_code, int) else 502,
                latency_ms=elapsed_ms,
                error_message=msg,
                error_category=cat,
            )

    def stream_chat(
        self,
        *,
        base_url: str,
        api_key: str,
        model_id: str,
        messages: list[dict[str, str]],
        temperature: float | None = None,
        max_tokens: int | None = None,
        organization_id: str | None = None,
        custom_headers: dict[str, str] | None = None,
        http_client: Any = None,
    ) -> Iterator[StreamChunk]:
        if not api_key or not api_key.strip():
            yield StreamChunk(
                kind="error",
                status_code=401,
                error_message="Google Gemini API key is not configured for this provider.",
                error_category="invalid_api_key",
            )
            return
        clean_model = (model_id or "").strip()
        if not clean_model:
            yield StreamChunk(
                kind="error",
                status_code=400,
                error_message="Select a valid Gemini model identifier.",
                error_category="unsupported_model",
            )
            return

        try:
            client, types = self._prepare_gemini_client(
                base_url=base_url,
                api_key=api_key,
                custom_headers=custom_headers,
                timeout_seconds=DEFAULT_CHAT_TIMEOUT,
            )
            contents, system_instruction = self._build_gemini_contents(types, messages)
            cfg_kwargs: dict[str, Any] = {}
            if system_instruction:
                cfg_kwargs["system_instruction"] = system_instruction
            if temperature is not None:
                cfg_kwargs["temperature"] = float(temperature)
            if max_tokens is not None:
                cfg_kwargs["max_output_tokens"] = int(max_tokens)
            config = types.GenerateContentConfig(**cfg_kwargs) if cfg_kwargs else None

            stream_iter = client.models.generate_content_stream(
                model=clean_model,
                contents=contents,
                config=config,
            )
            latest_usage: TokenUsage | None = None
            emitted_any = False
            for chunk in stream_iter:
                usage = self._extract_gemini_usage(chunk)
                if usage is not None:
                    latest_usage = usage
                delta_text = self._extract_gemini_text(chunk)
                if delta_text:
                    emitted_any = True
                    yield StreamChunk(kind="delta", text=delta_text)

            if not emitted_any:
                yield StreamChunk(
                    kind="error",
                    status_code=502,
                    error_message="Gemini stream completed without generating content.",
                    error_category="malformed_response",
                )
                return

            yield StreamChunk(kind="done", usage=latest_usage, status_code=200)
        except EndpointValidationError as exc:
            yield StreamChunk(
                kind="error",
                status_code=400,
                error_message=str(exc),
                error_category="invalid_endpoint",
            )
        except ImportError:
            yield StreamChunk(
                kind="error",
                status_code=500,
                error_message="Official google-genai SDK is not installed in the backend environment.",
                error_category="provider_error",
            )
        except Exception as exc:
            status_code = getattr(exc, "code", None)
            if not isinstance(status_code, int):
                status_code = getattr(exc, "status_code", None)
            safe_detail = _redact_secret_from_message(str(exc), api_key)
            if isinstance(status_code, int):
                cat, msg = _classify_chat_http_error(status_code, safe_detail, clean_model)
            else:
                cat, msg = "stream_interrupted", f"Gemini stream interrupted: {safe_detail}"
            logger.warning("Gemini stream failed (category=%s, status=%s).", cat, status_code)
            yield StreamChunk(
                kind="error",
                status_code=status_code if isinstance(status_code, int) else 502,
                error_message=msg,
                error_category=cat,
            )


class OpenAICompatibleAdapter(BaseProviderAdapter):
    """Adapter for OpenAI, Groq, OpenRouter, Together AI, and custom OpenAI-compatible APIs."""

    protocol_name = "openai-compatible"
    supports_streaming = True

    def __init__(self, provider_type: str = "custom-openai") -> None:
        self.provider_type = provider_type

    def _build_headers(
        self,
        *,
        api_key: str,
        organization_id: str | None,
        custom_headers: dict[str, str] | None,
    ) -> dict[str, str]:
        headers: dict[str, str] = {
            "Accept": "application/json",
            "Authorization": f"Bearer {api_key.strip()}",
        }
        if self.provider_type == "openrouter":
            headers.setdefault("HTTP-Referer", "https://bizmind.local")
            headers.setdefault("X-Title", "BizMind AI")
        if organization_id and organization_id.strip():
            headers["OpenAI-Organization"] = organization_id.strip()
        if custom_headers:
            for key, value in custom_headers.items():
                # Never allow custom headers to accidentally blank the primary auth header.
                if key.lower() == "authorization":
                    continue
                headers[key] = value
        return headers

    def _models_endpoint(self, base_url: str) -> str:
        clean = _normalize_base_url(base_url)
        if clean.endswith("/models"):
            return clean
        if clean.endswith("/chat/completions"):
            return clean[: -len("/chat/completions")] + "/models"
        return f"{clean}/models"

    def _chat_endpoint(self, base_url: str) -> str:
        clean = _normalize_base_url(base_url)
        if clean.endswith("/chat/completions"):
            return clean
        if clean.endswith("/models"):
            return clean[: -len("/models")] + "/chat/completions"
        return f"{clean}/chat/completions"

    def test_connection(
        self,
        *,
        base_url: str,
        api_key: str,
        model_id: str,
        organization_id: str | None = None,
        custom_headers: dict[str, str] | None = None,
        http_client: Any = None,
    ) -> ConnectionTestResult:
        import requests

        checked_at = _utcnow()
        clean_base = _normalize_base_url(
            base_url or PROVIDER_DEFAULT_BASE_URLS.get(self.provider_type, "")
        )
        ok, err = validate_external_endpoint(clean_base, resolve_dns=True)
        if not ok:
            return ConnectionTestResult(
                ok=False,
                status_code=400,
                latency_ms=None,
                message=err,
                model_found=None,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )

        if not api_key or not api_key.strip():
            return ConnectionTestResult(
                ok=False,
                status_code=401,
                latency_ms=None,
                message="An API key is required to verify this provider connection.",
                model_found=None,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )

        clean_model = (model_id or "").strip()
        if not clean_model:
            return ConnectionTestResult(
                ok=False,
                status_code=400,
                latency_ms=None,
                message="A model identifier is required to test this provider.",
                model_found=None,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )

        headers = self._build_headers(
            api_key=api_key,
            organization_id=organization_id,
            custom_headers=custom_headers,
        )
        models_url = self._models_endpoint(clean_base)
        started = time.perf_counter()

        try:
            response = safe_http_request(
                "GET",
                models_url,
                headers=headers,
                connect_timeout=DEFAULT_CONNECT_TIMEOUT,
                read_timeout=DEFAULT_READ_TIMEOUT,
                http_client=http_client,
            )
            status_code = response.status_code

            # Some custom OpenAI-compatible gateways only implement /chat/completions.
            if status_code in (404, 405) and self.provider_type == "custom-openai":
                chat_url = self._chat_endpoint(clean_base)
                chat_headers = dict(headers)
                chat_headers["Content-Type"] = "application/json"
                response = safe_http_request(
                    "POST",
                    chat_url,
                    headers=chat_headers,
                    json_body={
                        "model": clean_model,
                        "messages": [{"role": "user", "content": "ping"}],
                        "max_tokens": 1,
                    },
                    connect_timeout=DEFAULT_CONNECT_TIMEOUT,
                    read_timeout=DEFAULT_READ_TIMEOUT,
                    http_client=http_client,
                )
                elapsed_ms = int((time.perf_counter() - started) * 1000)
                if 200 <= response.status_code < 300:
                    return ConnectionTestResult(
                        ok=True,
                        status_code=response.status_code,
                        latency_ms=elapsed_ms,
                        message=f"Verified custom endpoint via chat completion probe for '{clean_model}'.",
                        model_found=True,
                        checked_at=checked_at,
                        protocol=self.protocol_name,
                    )
                detail = _redact_secret_from_message(_extract_provider_error(response), api_key)
                return ConnectionTestResult(
                    ok=False,
                    status_code=response.status_code,
                    latency_ms=elapsed_ms,
                    message=_classify_http_status(response.status_code, detail, clean_model),
                    model_found=False if response.status_code == 404 else None,
                    checked_at=checked_at,
                    protocol=self.protocol_name,
                )

            elapsed_ms = int((time.perf_counter() - started) * 1000)
            if not (200 <= status_code < 300):
                detail = _redact_secret_from_message(_extract_provider_error(response), api_key)
                return ConnectionTestResult(
                    ok=False,
                    status_code=status_code,
                    latency_ms=elapsed_ms,
                    message=_classify_http_status(status_code, detail, clean_model),
                    model_found=False if status_code == 404 else None,
                    checked_at=checked_at,
                    protocol=self.protocol_name,
                )

            # Inspect /models payload to confirm the configured model ID exists when list is returned.
            model_found: bool | None = None
            try:
                body = response.json()
            except Exception:
                body = None

            if isinstance(body, dict) and isinstance(body.get("data"), list):
                ids = {
                    str(item.get("id", "")).strip()
                    for item in body["data"]
                    if isinstance(item, dict) and item.get("id")
                }
                if ids:
                    model_found = clean_model in ids
                    if not model_found:
                        return ConnectionTestResult(
                            ok=False,
                            status_code=status_code,
                            latency_ms=elapsed_ms,
                            message=(
                                f"Credentials are valid, but model '{clean_model}' was not found "
                                f"in the provider's model catalog ({len(ids)} models available)."
                            ),
                            model_found=False,
                            checked_at=checked_at,
                            protocol=self.protocol_name,
                        )

            return ConnectionTestResult(
                ok=True,
                status_code=status_code,
                latency_ms=elapsed_ms,
                message=(
                    f"Connected to {self.provider_type} endpoint and verified model '{clean_model}'."
                    if model_found is True
                    else f"Connected to {self.provider_type} endpoint (HTTP {status_code})."
                ),
                model_found=model_found,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )
        except EndpointValidationError as exc:
            return ConnectionTestResult(
                ok=False,
                status_code=400,
                latency_ms=None,
                message=str(exc),
                model_found=None,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )
        except requests.Timeout:
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            return ConnectionTestResult(
                ok=False,
                status_code=504,
                latency_ms=elapsed_ms,
                message=f"Connection timed out after {int(DEFAULT_READ_TIMEOUT)}s waiting for provider response.",
                model_found=None,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )
        except requests.RequestException as exc:
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            safe_detail = _redact_secret_from_message(type(exc).__name__, api_key)
            logger.warning("Provider HTTP request failed (%s).", type(exc).__name__)
            return ConnectionTestResult(
                ok=False,
                status_code=502,
                latency_ms=elapsed_ms,
                message=f"Unable to reach provider endpoint ({safe_detail}).",
                model_found=None,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )


    def list_models(
        self,
        *,
        base_url: str,
        api_key: str,
        organization_id: str | None = None,
        custom_headers: dict[str, str] | None = None,
        http_client: Any = None,
    ) -> DiscoveryResult:
        import requests

        checked_at = _utcnow()
        clean_base = _normalize_base_url(
            base_url or PROVIDER_DEFAULT_BASE_URLS.get(self.provider_type, "")
        )
        if not api_key or not api_key.strip():
            return DiscoveryResult(
                ok=False,
                supported=True,
                models=[],
                status_code=401,
                message="An API key is required to discover models from this provider.",
                checked_at=checked_at,
            )

        headers = self._build_headers(
            api_key=api_key,
            organization_id=organization_id,
            custom_headers=custom_headers,
        )
        try:
            response = safe_http_request(
                "GET",
                self._models_endpoint(clean_base),
                headers=headers,
                connect_timeout=DEFAULT_CONNECT_TIMEOUT,
                read_timeout=DEFAULT_READ_TIMEOUT,
                http_client=http_client,
            )
            if response.status_code in (404, 405):
                return DiscoveryResult(
                    ok=False,
                    supported=False,
                    models=[],
                    status_code=response.status_code,
                    message="This provider endpoint does not expose a model listing API. Register models manually.",
                    checked_at=checked_at,
                )
            if not (200 <= response.status_code < 300):
                detail = _redact_secret_from_message(_extract_provider_error(response), api_key)
                return DiscoveryResult(
                    ok=False,
                    supported=True,
                    models=[],
                    status_code=response.status_code,
                    message=_classify_http_status(response.status_code, detail, ""),
                    checked_at=checked_at,
                )
            try:
                body = response.json()
            except Exception:
                return DiscoveryResult(
                    ok=False,
                    supported=True,
                    models=[],
                    status_code=502,
                    message="Provider returned invalid JSON from the model listing endpoint.",
                    checked_at=checked_at,
                )
            raw_items = body.get("data") if isinstance(body, dict) else (body if isinstance(body, list) else None)
            if not isinstance(raw_items, list):
                return DiscoveryResult(
                    ok=False,
                    supported=True,
                    models=[],
                    status_code=502,
                    message="Provider model listing response did not contain a model array.",
                    checked_at=checked_at,
                )
            discovered: list[DiscoveredModel] = []
            for item in raw_items:
                if not isinstance(item, dict):
                    continue
                model_id = str(item.get("id") or "").strip()
                if not model_id:
                    continue
                display_name = str(item.get("name") or item.get("display_name") or model_id).strip() or model_id
                desc = str(item.get("description") or "").strip()
                ctx = _int_or_none(
                    item.get("context_length")
                    or item.get("context_window")
                    or item.get("max_model_len")
                    or item.get("input_token_limit")
                )
                caps: list[str] = []
                raw_caps = item.get("capabilities")
                if isinstance(raw_caps, list):
                    for c in raw_caps:
                        cl = str(c).strip().lower()
                        if cl in (
                            "text_generation",
                            "streaming",
                            "vision",
                            "function_calling",
                            "embeddings",
                            "image_generation",
                        ) and cl not in caps:
                            caps.append(cl)
                elif isinstance(raw_caps, dict):
                    if raw_caps.get("vision") is True:
                        caps.append("vision")
                    if raw_caps.get("function_calling") is True or raw_caps.get("tools") is True:
                        caps.append("function_calling")
                    if raw_caps.get("streaming") is True:
                        caps.append("streaming")
                arch = item.get("architecture")
                if isinstance(arch, dict):
                    input_mods = arch.get("input_modalities") or []
                    output_mods = arch.get("output_modalities") or []
                    if isinstance(input_mods, list) and "image" in [str(m).lower() for m in input_mods]:
                        if "vision" not in caps:
                            caps.append("vision")
                    if isinstance(output_mods, list) and "text" in [str(m).lower() for m in output_mods]:
                        if "text_generation" not in caps:
                            caps.append("text_generation")
                    if isinstance(output_mods, list) and "image" in [str(m).lower() for m in output_mods]:
                        if "image_generation" not in caps:
                            caps.append("image_generation")

                # Extract pricing only when explicitly returned by upstream (e.g., OpenRouter per-token strings).
                pricing = item.get("pricing")
                inp_1m: float | None = None
                out_1m: float | None = None
                if isinstance(pricing, dict):
                    p_in = _float_or_none(pricing.get("prompt"))
                    p_out = _float_or_none(pricing.get("completion"))
                    if p_in is not None:
                        inp_1m = round(p_in * 1_000_000, 6)
                    if p_out is not None:
                        out_1m = round(p_out * 1_000_000, 6)

                discovered.append(
                    DiscoveredModel(
                        model_id=model_id,
                        display_name=display_name,
                        description=desc,
                        context_window_tokens=ctx,
                        capabilities=tuple(caps),
                        input_price_per_1m=inp_1m,
                        output_price_per_1m=out_1m,
                    )
                )
            return DiscoveryResult(
                ok=True,
                supported=True,
                models=discovered,
                status_code=response.status_code,
                message=f"Discovered {len(discovered)} model(s) from {self.provider_type}.",
                checked_at=checked_at,
            )
        except EndpointValidationError as exc:
            return DiscoveryResult(
                ok=False,
                supported=True,
                models=[],
                status_code=400,
                message=str(exc),
                checked_at=checked_at,
            )
        except requests.Timeout:
            return DiscoveryResult(
                ok=False,
                supported=True,
                models=[],
                status_code=504,
                message=f"Model discovery timed out after {int(DEFAULT_READ_TIMEOUT)}s.",
                checked_at=checked_at,
            )
        except requests.RequestException as exc:
            return DiscoveryResult(
                ok=False,
                supported=True,
                models=[],
                status_code=502,
                message=f"Unable to reach model listing endpoint ({type(exc).__name__}).",
                checked_at=checked_at,
            )

    def _extract_openai_usage(self, body: Any) -> TokenUsage | None:
        if not isinstance(body, dict):
            return None
        usage = body.get("usage")
        if not isinstance(usage, dict):
            return None
        inp = _int_or_none(usage.get("prompt_tokens"))
        out = _int_or_none(usage.get("completion_tokens"))
        tot = _int_or_none(usage.get("total_tokens"))
        if inp is None and out is None and tot is None:
            return None
        return TokenUsage(input_tokens=inp, output_tokens=out, total_tokens=tot)

    def _extract_openai_message_text(self, body: Any) -> str:
        if not isinstance(body, dict):
            return ""
        choices = body.get("choices")
        if not isinstance(choices, list) or not choices:
            return ""
        first = choices[0]
        if not isinstance(first, dict):
            return ""
        message = first.get("message")
        if not isinstance(message, dict):
            return ""
        content = message.get("content")
        if isinstance(content, str):
            return content
        if isinstance(content, list):
            chunks: list[str] = []
            for part in content:
                if isinstance(part, dict) and isinstance(part.get("text"), str):
                    chunks.append(part["text"])
            return "".join(chunks)
        return ""

    def _build_chat_payload(
        self,
        *,
        model_id: str,
        messages: list[dict[str, str]],
        temperature: float | None,
        max_tokens: int | None,
        stream: bool,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "model": model_id,
            "messages": messages,
            "stream": stream,
        }
        if temperature is not None:
            payload["temperature"] = float(temperature)
        if max_tokens is not None:
            payload["max_tokens"] = int(max_tokens)
        if stream and self.provider_type in ("openai", "groq", "openrouter", "together-ai"):
            payload["stream_options"] = {"include_usage": True}
        return payload

    def send_chat(
        self,
        *,
        base_url: str,
        api_key: str,
        model_id: str,
        messages: list[dict[str, str]],
        temperature: float | None = None,
        max_tokens: int | None = None,
        organization_id: str | None = None,
        custom_headers: dict[str, str] | None = None,
        http_client: Any = None,
    ) -> ChatCompletionResult:
        import requests

        clean_base = _normalize_base_url(
            base_url or PROVIDER_DEFAULT_BASE_URLS.get(self.provider_type, "")
        )
        if not api_key or not api_key.strip():
            return ChatCompletionResult(
                ok=False,
                content="",
                protocol=self.protocol_name,
                status_code=401,
                latency_ms=None,
                error_message="An API key is required to send requests to this provider.",
                error_category="invalid_api_key",
            )
        clean_model = (model_id or "").strip()
        if not clean_model:
            return ChatCompletionResult(
                ok=False,
                content="",
                protocol=self.protocol_name,
                status_code=400,
                latency_ms=None,
                error_message="A valid model identifier is required.",
                error_category="unsupported_model",
            )

        headers = self._build_headers(
            api_key=api_key,
            organization_id=organization_id,
            custom_headers=custom_headers,
        )
        headers["Content-Type"] = "application/json"
        payload = self._build_chat_payload(
            model_id=clean_model,
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens,
            stream=False,
        )
        started = time.perf_counter()
        try:
            response = safe_http_request(
                "POST",
                self._chat_endpoint(clean_base),
                headers=headers,
                json_body=payload,
                connect_timeout=DEFAULT_CONNECT_TIMEOUT,
                read_timeout=DEFAULT_CHAT_TIMEOUT,
                http_client=http_client,
            )
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            if not (200 <= response.status_code < 300):
                detail = _redact_secret_from_message(_extract_provider_error(response), api_key)
                cat, msg = _classify_chat_http_error(response.status_code, detail, clean_model)
                return ChatCompletionResult(
                    ok=False,
                    content="",
                    protocol=self.protocol_name,
                    status_code=response.status_code,
                    latency_ms=elapsed_ms,
                    error_message=msg,
                    error_category=cat,
                    retry_after=_parse_retry_after(response),
                )
            try:
                body = response.json()
            except Exception:
                return ChatCompletionResult(
                    ok=False,
                    content="",
                    protocol=self.protocol_name,
                    status_code=502,
                    latency_ms=elapsed_ms,
                    error_message="Provider returned invalid JSON instead of a chat completion response.",
                    error_category="malformed_response",
                )
            text = self._extract_openai_message_text(body)
            if not text:
                return ChatCompletionResult(
                    ok=False,
                    content="",
                    protocol=self.protocol_name,
                    status_code=502,
                    latency_ms=elapsed_ms,
                    error_message="Provider response did not include assistant message text.",
                    error_category="malformed_response",
                )
            return ChatCompletionResult(
                ok=True,
                content=text,
                protocol=self.protocol_name,
                status_code=response.status_code,
                latency_ms=elapsed_ms,
                usage=self._extract_openai_usage(body),
            )
        except EndpointValidationError as exc:
            return ChatCompletionResult(
                ok=False,
                content="",
                protocol=self.protocol_name,
                status_code=400,
                latency_ms=None,
                error_message=str(exc),
                error_category="invalid_endpoint",
            )
        except requests.Timeout:
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            return ChatCompletionResult(
                ok=False,
                content="",
                protocol=self.protocol_name,
                status_code=504,
                latency_ms=elapsed_ms,
                error_message=f"Request timed out after {int(DEFAULT_CHAT_TIMEOUT)}s waiting for provider response.",
                error_category="timeout",
            )
        except requests.RequestException as exc:
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            logger.warning("OpenAI-compatible chat request failed (%s).", type(exc).__name__)
            return ChatCompletionResult(
                ok=False,
                content="",
                protocol=self.protocol_name,
                status_code=502,
                latency_ms=elapsed_ms,
                error_message=f"Unable to reach provider endpoint ({type(exc).__name__}).",
                error_category="provider_outage",
            )

    def stream_chat(
        self,
        *,
        base_url: str,
        api_key: str,
        model_id: str,
        messages: list[dict[str, str]],
        temperature: float | None = None,
        max_tokens: int | None = None,
        organization_id: str | None = None,
        custom_headers: dict[str, str] | None = None,
        http_client: Any = None,
    ) -> Iterator[StreamChunk]:
        import requests

        clean_base = _normalize_base_url(
            base_url or PROVIDER_DEFAULT_BASE_URLS.get(self.provider_type, "")
        )
        if not api_key or not api_key.strip():
            yield StreamChunk(
                kind="error",
                status_code=401,
                error_message="An API key is required to send requests to this provider.",
                error_category="invalid_api_key",
            )
            return
        clean_model = (model_id or "").strip()
        if not clean_model:
            yield StreamChunk(
                kind="error",
                status_code=400,
                error_message="A valid model identifier is required.",
                error_category="unsupported_model",
            )
            return

        headers = self._build_headers(
            api_key=api_key,
            organization_id=organization_id,
            custom_headers=custom_headers,
        )
        headers["Content-Type"] = "application/json"
        headers["Accept"] = "text/event-stream, application/json"
        payload = self._build_chat_payload(
            model_id=clean_model,
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens,
            stream=True,
        )
        response = None
        try:
            response = safe_http_request(
                "POST",
                self._chat_endpoint(clean_base),
                headers=headers,
                json_body=payload,
                connect_timeout=DEFAULT_CONNECT_TIMEOUT,
                read_timeout=DEFAULT_CHAT_TIMEOUT,
                stream=True,
                http_client=http_client,
            )
            if not (200 <= response.status_code < 300):
                detail = _redact_secret_from_message(_extract_provider_error(response), api_key)
                cat, msg = _classify_chat_http_error(response.status_code, detail, clean_model)
                yield StreamChunk(
                    kind="error",
                    status_code=response.status_code,
                    error_message=msg,
                    error_category=cat,
                    retry_after=_parse_retry_after(response),
                )
                return

            content_type = str((response.headers or {}).get("Content-Type") or (response.headers or {}).get("content-type") or "").lower()
            # Graceful fallback if a custom gateway returns standard JSON instead of SSE.
            if "application/json" in content_type and "text/event-stream" not in content_type:
                try:
                    body = response.json()
                except Exception:
                    yield StreamChunk(
                        kind="error",
                        status_code=502,
                        error_message="Provider returned invalid JSON response.",
                        error_category="malformed_response",
                    )
                    return
                text = self._extract_openai_message_text(body)
                if not text:
                    yield StreamChunk(
                        kind="error",
                        status_code=502,
                        error_message="Provider response did not contain assistant text.",
                        error_category="malformed_response",
                    )
                    return
                yield StreamChunk(kind="delta", text=text)
                yield StreamChunk(
                    kind="done",
                    usage=self._extract_openai_usage(body),
                    status_code=response.status_code,
                )
                return

            latest_usage: TokenUsage | None = None
            emitted_any = False
            for raw_line in response.iter_lines(decode_unicode=True):
                if raw_line is None:
                    continue
                line = raw_line.strip() if isinstance(raw_line, str) else raw_line.decode("utf-8", errors="ignore").strip()
                if not line or line.startswith(":"):
                    continue
                if not line.startswith("data:"):
                    continue
                data_str = line[5:].strip()
                if data_str == "[DONE]":
                    break
                try:
                    event_obj = json.loads(data_str)
                except json.JSONDecodeError:
                    yield StreamChunk(
                        kind="error",
                        status_code=502,
                        error_message="Provider stream contained malformed JSON data.",
                        error_category="malformed_response",
                    )
                    return
                if isinstance(event_obj, dict) and event_obj.get("error"):
                    err_obj = event_obj["error"]
                    err_msg = err_obj.get("message") if isinstance(err_obj, dict) else str(err_obj)
                    yield StreamChunk(
                        kind="error",
                        status_code=502,
                        error_message=_redact_secret_from_message(str(err_msg), api_key),
                        error_category="stream_interrupted",
                    )
                    return
                usage = self._extract_openai_usage(event_obj)
                if usage is not None:
                    latest_usage = usage
                choices = event_obj.get("choices") if isinstance(event_obj, dict) else None
                if isinstance(choices, list) and choices:
                    delta = choices[0].get("delta") if isinstance(choices[0], dict) else None
                    content_piece = delta.get("content") if isinstance(delta, dict) else None
                    if isinstance(content_piece, str) and content_piece:
                        emitted_any = True
                        yield StreamChunk(kind="delta", text=content_piece)

            if not emitted_any:
                yield StreamChunk(
                    kind="error",
                    status_code=502,
                    error_message="Provider stream ended without returning any message text.",
                    error_category="stream_interrupted",
                )
                return

            yield StreamChunk(kind="done", usage=latest_usage, status_code=200)
        except EndpointValidationError as exc:
            yield StreamChunk(
                kind="error",
                status_code=400,
                error_message=str(exc),
                error_category="invalid_endpoint",
            )
        except requests.Timeout:
            yield StreamChunk(
                kind="error",
                status_code=504,
                error_message=f"Streaming request timed out after {int(DEFAULT_CHAT_TIMEOUT)}s.",
                error_category="timeout",
            )
        except requests.RequestException as exc:
            logger.warning("OpenAI-compatible stream interrupted (%s).", type(exc).__name__)
            yield StreamChunk(
                kind="error",
                status_code=502,
                error_message=f"Provider stream connection was interrupted ({type(exc).__name__}).",
                error_category="stream_interrupted",
            )
        finally:
            if response is not None and hasattr(response, "close"):
                try:
                    response.close()
                except Exception:
                    pass


class AnthropicCompatibleAdapter(BaseProviderAdapter):
    """Protocol-specific adapter using x-api-key + anthropic-version headers."""

    protocol_name = "anthropic-compatible"
    supports_streaming = False

    def test_connection(
        self,
        *,
        base_url: str,
        api_key: str,
        model_id: str,
        organization_id: str | None = None,
        custom_headers: dict[str, str] | None = None,
        http_client: Any = None,
    ) -> ConnectionTestResult:
        import requests

        checked_at = _utcnow()
        clean_base = _normalize_base_url(base_url)
        ok, err = validate_external_endpoint(clean_base, resolve_dns=True)
        if not ok:
            return ConnectionTestResult(
                ok=False,
                status_code=400,
                latency_ms=None,
                message=err,
                model_found=None,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )

        if not api_key or not api_key.strip():
            return ConnectionTestResult(
                ok=False,
                status_code=401,
                latency_ms=None,
                message="An API key is required to verify this Anthropic-compatible provider.",
                model_found=None,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )

        headers: dict[str, str] = {
            "Accept": "application/json",
            "x-api-key": api_key.strip(),
            "anthropic-version": "2023-06-01",
        }
        if custom_headers:
            for key, value in custom_headers.items():
                if key.lower() == "x-api-key":
                    continue
                headers[key] = value

        started = time.perf_counter()
        try:
            response = safe_http_request(
                "GET",
                f"{clean_base}/models",
                headers=headers,
                connect_timeout=DEFAULT_CONNECT_TIMEOUT,
                read_timeout=DEFAULT_READ_TIMEOUT,
                http_client=http_client,
            )
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            if 200 <= response.status_code < 300:
                return ConnectionTestResult(
                    ok=True,
                    status_code=response.status_code,
                    latency_ms=elapsed_ms,
                    message=f"Verified Anthropic-compatible endpoint (HTTP {response.status_code}).",
                    model_found=None,
                    checked_at=checked_at,
                    protocol=self.protocol_name,
                )
            detail = _redact_secret_from_message(_extract_provider_error(response), api_key)
            return ConnectionTestResult(
                ok=False,
                status_code=response.status_code,
                latency_ms=elapsed_ms,
                message=_classify_http_status(response.status_code, detail, model_id),
                model_found=False if response.status_code == 404 else None,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )
        except EndpointValidationError as exc:
            return ConnectionTestResult(
                ok=False,
                status_code=400,
                latency_ms=None,
                message=str(exc),
                model_found=None,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )
        except requests.Timeout:
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            return ConnectionTestResult(
                ok=False,
                status_code=504,
                latency_ms=elapsed_ms,
                message=f"Connection timed out after {int(DEFAULT_READ_TIMEOUT)}s.",
                model_found=None,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )
        except requests.RequestException as exc:
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            return ConnectionTestResult(
                ok=False,
                status_code=502,
                latency_ms=elapsed_ms,
                message=f"Unable to reach Anthropic-compatible endpoint ({type(exc).__name__}).",
                model_found=None,
                checked_at=checked_at,
                protocol=self.protocol_name,
            )

    def list_models(
        self,
        *,
        base_url: str,
        api_key: str,
        organization_id: str | None = None,
        custom_headers: dict[str, str] | None = None,
        http_client: Any = None,
    ) -> DiscoveryResult:
        import requests

        checked_at = _utcnow()
        clean_base = _normalize_base_url(base_url)
        if not api_key or not api_key.strip():
            return DiscoveryResult(
                ok=False,
                supported=True,
                models=[],
                status_code=401,
                message="An API key is required to discover models.",
                checked_at=checked_at,
            )
        headers: dict[str, str] = {
            "Accept": "application/json",
            "x-api-key": api_key.strip(),
            "anthropic-version": "2023-06-01",
        }
        if custom_headers:
            for key, value in custom_headers.items():
                if key.lower() == "x-api-key":
                    continue
                headers[key] = value
        try:
            response = safe_http_request(
                "GET",
                f"{clean_base}/models",
                headers=headers,
                connect_timeout=DEFAULT_CONNECT_TIMEOUT,
                read_timeout=DEFAULT_READ_TIMEOUT,
                http_client=http_client,
            )
            if response.status_code in (404, 405):
                return DiscoveryResult(
                    ok=False,
                    supported=False,
                    models=[],
                    status_code=response.status_code,
                    message="This Anthropic-compatible endpoint does not expose a model listing API. Register models manually.",
                    checked_at=checked_at,
                )
            if not (200 <= response.status_code < 300):
                detail = _redact_secret_from_message(_extract_provider_error(response), api_key)
                return DiscoveryResult(
                    ok=False,
                    supported=True,
                    models=[],
                    status_code=response.status_code,
                    message=_classify_http_status(response.status_code, detail, ""),
                    checked_at=checked_at,
                )
            body = response.json()
            raw_items = body.get("data") if isinstance(body, dict) else None
            if not isinstance(raw_items, list):
                return DiscoveryResult(
                    ok=False,
                    supported=True,
                    models=[],
                    status_code=502,
                    message="Provider did not return a valid model list.",
                    checked_at=checked_at,
                )
            discovered: list[DiscoveredModel] = []
            for item in raw_items:
                if not isinstance(item, dict):
                    continue
                model_id = str(item.get("id") or "").strip()
                if not model_id:
                    continue
                display_name = str(item.get("display_name") or item.get("name") or model_id).strip() or model_id
                desc = str(item.get("description") or "").strip()
                ctx = _int_or_none(item.get("context_window") or item.get("max_input_tokens"))
                discovered.append(
                    DiscoveredModel(
                        model_id=model_id,
                        display_name=display_name,
                        description=desc,
                        context_window_tokens=ctx,
                        capabilities=(),
                    )
                )
            return DiscoveryResult(
                ok=True,
                supported=True,
                models=discovered,
                status_code=response.status_code,
                message=f"Discovered {len(discovered)} model(s) from Anthropic-compatible endpoint.",
                checked_at=checked_at,
            )
        except EndpointValidationError as exc:
            return DiscoveryResult(
                ok=False,
                supported=True,
                models=[],
                status_code=400,
                message=str(exc),
                checked_at=checked_at,
            )
        except requests.Timeout:
            return DiscoveryResult(
                ok=False,
                supported=True,
                models=[],
                status_code=504,
                message=f"Model discovery timed out after {int(DEFAULT_READ_TIMEOUT)}s.",
                checked_at=checked_at,
            )
        except Exception as exc:
            return DiscoveryResult(
                ok=False,
                supported=True,
                models=[],
                status_code=502,
                message=f"Model discovery failed ({type(exc).__name__}).",
                checked_at=checked_at,
            )

    def send_chat(
        self,
        *,
        base_url: str,
        api_key: str,
        model_id: str,
        messages: list[dict[str, str]],
        temperature: float | None = None,
        max_tokens: int | None = None,
        organization_id: str | None = None,
        custom_headers: dict[str, str] | None = None,
        http_client: Any = None,
    ) -> ChatCompletionResult:
        import requests

        clean_base = _normalize_base_url(base_url)
        if not api_key or not api_key.strip():
            return ChatCompletionResult(
                ok=False,
                content="",
                protocol=self.protocol_name,
                status_code=401,
                latency_ms=None,
                error_message="An API key is required for this Anthropic-compatible provider.",
                error_category="invalid_api_key",
            )

        system_parts: list[str] = []
        anth_messages: list[dict[str, str]] = []
        for msg in messages:
            role = (msg.get("role") or "user").strip().lower()
            content = str(msg.get("content") or "")
            if not content.strip():
                continue
            if role == "system":
                system_parts.append(content.strip())
            else:
                anth_messages.append(
                    {"role": "assistant" if role == "assistant" else "user", "content": content}
                )

        headers: dict[str, str] = {
            "Accept": "application/json",
            "Content-Type": "application/json",
            "x-api-key": api_key.strip(),
            "anthropic-version": "2023-06-01",
        }
        if custom_headers:
            for key, value in custom_headers.items():
                if key.lower() == "x-api-key":
                    continue
                headers[key] = value

        payload: dict[str, Any] = {
            "model": model_id.strip(),
            "max_tokens": int(max_tokens or 1024),
            "messages": anth_messages,
        }
        if system_parts:
            payload["system"] = "\n\n".join(system_parts)
        if temperature is not None:
            payload["temperature"] = float(temperature)

        started = time.perf_counter()
        try:
            response = safe_http_request(
                "POST",
                f"{clean_base}/messages",
                headers=headers,
                json_body=payload,
                connect_timeout=DEFAULT_CONNECT_TIMEOUT,
                read_timeout=DEFAULT_CHAT_TIMEOUT,
                http_client=http_client,
            )
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            if not (200 <= response.status_code < 300):
                detail = _redact_secret_from_message(_extract_provider_error(response), api_key)
                cat, msg = _classify_chat_http_error(response.status_code, detail, model_id)
                return ChatCompletionResult(
                    ok=False,
                    content="",
                    protocol=self.protocol_name,
                    status_code=response.status_code,
                    latency_ms=elapsed_ms,
                    error_message=msg,
                    error_category=cat,
                )
            body = response.json()
            blocks = body.get("content") if isinstance(body, dict) else None
            text_parts = [
                str(b.get("text"))
                for b in (blocks or [])
                if isinstance(b, dict) and b.get("type") == "text" and isinstance(b.get("text"), str)
            ]
            text = "".join(text_parts)
            if not text:
                return ChatCompletionResult(
                    ok=False,
                    content="",
                    protocol=self.protocol_name,
                    status_code=502,
                    latency_ms=elapsed_ms,
                    error_message="Anthropic-compatible response did not contain assistant text.",
                    error_category="malformed_response",
                )
            usage_obj = body.get("usage") if isinstance(body, dict) else None
            usage: TokenUsage | None = None
            if isinstance(usage_obj, dict):
                inp = _int_or_none(usage_obj.get("input_tokens"))
                out = _int_or_none(usage_obj.get("output_tokens"))
                tot = (inp + out) if (inp is not None and out is not None) else None
                if inp is not None or out is not None:
                    usage = TokenUsage(input_tokens=inp, output_tokens=out, total_tokens=tot)
            return ChatCompletionResult(
                ok=True,
                content=text,
                protocol=self.protocol_name,
                status_code=response.status_code,
                latency_ms=elapsed_ms,
                usage=usage,
            )
        except EndpointValidationError as exc:
            return ChatCompletionResult(
                ok=False,
                content="",
                protocol=self.protocol_name,
                status_code=400,
                latency_ms=None,
                error_message=str(exc),
                error_category="invalid_endpoint",
            )
        except requests.Timeout:
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            return ChatCompletionResult(
                ok=False,
                content="",
                protocol=self.protocol_name,
                status_code=504,
                latency_ms=elapsed_ms,
                error_message=f"Request timed out after {int(DEFAULT_CHAT_TIMEOUT)}s.",
                error_category="timeout",
            )
        except Exception as exc:
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            return ChatCompletionResult(
                ok=False,
                content="",
                protocol=self.protocol_name,
                status_code=502,
                latency_ms=elapsed_ms,
                error_message=f"Anthropic-compatible request failed ({type(exc).__name__}).",
                error_category="provider_error",
            )


def get_provider_adapter(provider_type: str, api_format: str) -> BaseProviderAdapter:
    """Resolve the correct protocol adapter for a provider type and API format."""
    norm_type = (provider_type or "").strip().lower()
    norm_format = (api_format or "").strip().lower()

    if norm_type == "google-gemini" or norm_format == "gemini-native":
        return GoogleGeminiAdapter()

    if norm_format == "anthropic-compatible":
        return AnthropicCompatibleAdapter()

    if norm_format == "custom-rest":
        raise ValueError(
            "Custom REST Schema connections require a dedicated response mapping and cannot be "
            "verified using the OpenAI-compatible adapter. Choose OpenAI-Compatible, Gemini Native, "
            "or Anthropic-Compatible."
        )

    if norm_type in ("openai", "groq", "openrouter", "together-ai", "custom-openai"):
        return OpenAICompatibleAdapter(provider_type=norm_type)

    raise ValueError(f"Unsupported provider type '{provider_type}'.")
