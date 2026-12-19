from __future__ import annotations

import logging
import time
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any

from flask import current_app

from ..security import redact_secrets
from .provider_adapters import (
    BaseProviderAdapter,
    ChatCompletionResult,
    StreamChunk,
    get_provider_adapter,
)
from .provider_service import (
    ProviderServiceError,
    extract_provider_request_config,
    get_free_ai_config,
)

logger = logging.getLogger(__name__)


class ChatServiceError(Exception):
    """Domain error mapped cleanly to HTTP responses in stateless chat routes."""

    def __init__(
        self,
        message: str,
        status_code: int = 400,
        error_category: str = "validation_error",
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_category = error_category


@dataclass
class PreparedChatRequest:
    adapter: BaseProviderAdapter
    provider_type: str
    provider_name: str
    base_url: str
    api_key: str
    organization_id: str | None
    custom_headers: dict[str, str]
    model_id: str
    messages: list[dict[str, str]]
    temperature: float | None
    max_tokens: int | None
    use_built_in_free_ai: bool
    request_id: str | None


def _validate_optional_temperature(value: Any) -> float | None:
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        raise ChatServiceError("Temperature must be a number between 0 and 2.", 400)
    try:
        temp = float(value)
    except (TypeError, ValueError) as exc:
        raise ChatServiceError("Temperature must be a number between 0 and 2.", 400) from exc
    if temp < 0.0 or temp > 2.0:
        raise ChatServiceError("Temperature must be between 0 and 2.", 400)
    return temp


def _validate_optional_max_tokens(value: Any) -> int | None:
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        raise ChatServiceError("maxTokens must be a positive integer.", 400)
    try:
        tokens = int(value)
    except (TypeError, ValueError) as exc:
        raise ChatServiceError("maxTokens must be a positive integer.", 400) from exc
    if tokens < 1 or tokens > 32768:
        raise ChatServiceError("maxTokens must be between 1 and 32768.", 400)
    return tokens


def _normalize_messages(
    raw_messages: Any,
    incoming_message: str | None,
    *,
    system_instruction: str | None = None,
    knowledge_context: str | None = None,
    regenerate: bool = False,
) -> list[dict[str, str]]:
    max_msg_chars = int(current_app.config.get("MAX_MESSAGE_CHARS", 32000))
    max_ctx_chars = int(current_app.config.get("MAX_CONTEXT_CHARS", 24000))
    max_ctx_messages = int(current_app.config.get("MAX_CONTEXT_MESSAGES", 24))
    max_sys_chars = int(current_app.config.get("MAX_SYSTEM_INSTRUCTION_CHARS", 8000))
    max_kb_chars = int(current_app.config.get("MAX_KNOWLEDGE_CONTEXT_CHARS", 12000))

    history: list[dict[str, str]] = []
    if isinstance(raw_messages, list):
        for item in raw_messages:
            if not isinstance(item, dict):
                continue
            role = str(item.get("role") or "").strip().lower()
            if role not in ("user", "assistant", "system"):
                continue
            content = item.get("content")
            if not isinstance(content, str) or not content.strip():
                continue
            if len(content) > max_msg_chars:
                raise ChatServiceError(
                    f"Message exceeds the {max_msg_chars:,} character limit.",
                    400,
                )
            history.append({"role": role, "content": content})

    if regenerate:
        # Remove trailing assistant message(s) so regeneration re-runs from the last user prompt.
        while history and history[-1]["role"] == "assistant":
            history.pop()
        if not history or history[-1]["role"] != "user":
            raise ChatServiceError(
                "No user message found in conversation history to regenerate from.",
                400,
            )
    elif incoming_message is not None and incoming_message.strip():
        cleaned = incoming_message.strip()
        if len(cleaned) > max_msg_chars:
            raise ChatServiceError(
                f"Message exceeds the {max_msg_chars:,} character limit.",
                400,
            )
        history.append({"role": "user", "content": cleaned})

    if not history:
        raise ChatServiceError("At least one user message is required.", 400)

    # Separate system messages from conversational turns.
    system_parts: list[str] = []
    if system_instruction and system_instruction.strip():
        system_parts.append(system_instruction.strip()[:max_sys_chars])
    for m in history:
        if m["role"] == "system":
            system_parts.append(m["content"].strip()[:max_sys_chars])
    if knowledge_context and knowledge_context.strip():
        kb_text = knowledge_context.strip()[:max_kb_chars]
        system_parts.append(
            "Use the following temporary session Knowledge Base context when relevant. "
            "Do not invent facts outside this context when answering company-specific questions.\n\n"
            f"{kb_text}"
        )

    convo = [m for m in history if m["role"] != "system"]
    if not convo:
        raise ChatServiceError("At least one user message is required.", 400)

    # Trim oldest turns conservatively to stay within limits while preserving the latest prompt.
    latest = convo[-1]
    selected_tail: list[dict[str, str]] = [latest]
    total_chars = len(latest["content"]) + sum(len(s) for s in system_parts)
    remaining_slots = max(0, max_ctx_messages - 1)

    for msg in reversed(convo[:-1]):
        if remaining_slots <= 0:
            break
        msg_len = len(msg["content"])
        if total_chars + msg_len > max_ctx_chars:
            break
        selected_tail.append(msg)
        total_chars += msg_len
        remaining_slots -= 1

    selected_tail.reverse()

    final_messages: list[dict[str, str]] = []
    if system_parts:
        final_messages.append({"role": "system", "content": "\n\n".join(system_parts)})
    final_messages.extend(selected_tail)
    return final_messages


def prepare_chat_request(
    payload: dict[str, Any],
    *,
    force_regenerate: bool = False,
) -> PreparedChatRequest:
    """Validate a stateless chat request for either built-in Free AI or BYOK."""
    if not isinstance(payload, dict):
        raise ChatServiceError("Request body must be a valid JSON object.", 400)

    regenerate = bool(force_regenerate or payload.get("regenerate", False))
    use_built_in = bool(payload.get("useBuiltInFreeAI", False))
    temperature = _validate_optional_temperature(payload.get("temperature"))
    max_tokens = _validate_optional_max_tokens(payload.get("maxTokens"))
    request_id = str(payload.get("requestId") or "").strip()[:100] or None

    raw_system = payload.get("systemInstruction")
    system_instruction = raw_system if isinstance(raw_system, str) else None

    raw_kb = payload.get("knowledgeContext")
    if isinstance(raw_kb, list):
        knowledge_context = "\n\n".join(str(item) for item in raw_kb if item)
    elif isinstance(raw_kb, str):
        knowledge_context = raw_kb
    else:
        knowledge_context = None

    raw_incoming = payload.get("message")
    incoming_message = raw_incoming if isinstance(raw_incoming, str) else None

    messages = _normalize_messages(
        payload.get("messages"),
        incoming_message,
        system_instruction=system_instruction,
        knowledge_context=knowledge_context,
        regenerate=regenerate,
    )

    if use_built_in:
        free_cfg = get_free_ai_config()
        if not free_cfg["available"]:
            raise ChatServiceError(
                "Built-in Free AI is not configured on this server. Add your own provider API key to chat.",
                503,
                "free_ai_unavailable",
            )
        provider_type = str(free_cfg["provider"])
        api_format = str(free_cfg["apiFormat"])
        base_url = str(free_cfg["baseUrl"])
        api_key = str(free_cfg["_apiKey"])
        model_id = str(free_cfg["model"])
        provider_name = f"BizMind Free AI ({provider_type})"
        organization_id = None
        custom_headers: dict[str, str] = {}
    else:
        try:
            cfg = extract_provider_request_config(payload)
        except ProviderServiceError as exc:
            raise ChatServiceError(exc.message, exc.status_code, "invalid_config") from exc

        if not cfg["apiKey"]:
            raise ChatServiceError(
                "An API key is required for Bring Your Own Key requests.",
                401,
                "invalid_api_key",
            )
        if not cfg["modelId"]:
            raise ChatServiceError(
                "Select a model identifier before sending a message.",
                400,
                "unsupported_model",
            )
        if any(ch.isspace() for ch in cfg["modelId"]) or len(cfg["modelId"]) > 160:
            raise ChatServiceError(
                "Model identifier must be 1–160 characters without spaces.",
                400,
                "unsupported_model",
            )

        provider_type = cfg["type"]
        api_format = cfg["apiFormat"]
        base_url = cfg["baseUrl"]
        api_key = cfg["apiKey"]
        model_id = cfg["modelId"]
        provider_name = cfg["name"]
        organization_id = cfg["organizationId"]
        custom_headers = cfg["customHeaders"]

    try:
        adapter = get_provider_adapter(provider_type, api_format)
    except ValueError as exc:
        raise ChatServiceError(str(exc), 400, "unsupported_provider") from exc

    return PreparedChatRequest(
        adapter=adapter,
        provider_type=provider_type,
        provider_name=provider_name,
        base_url=base_url,
        api_key=api_key,
        organization_id=organization_id,
        custom_headers=custom_headers,
        model_id=model_id,
        messages=messages,
        temperature=temperature,
        max_tokens=max_tokens,
        use_built_in_free_ai=use_built_in,
        request_id=request_id,
    )


def execute_chat_completion(
    prepared: PreparedChatRequest,
    *,
    http_client: Any = None,
) -> dict[str, Any]:
    """Execute a stateless non-streaming chat completion request."""
    api_key = prepared.api_key
    try:
        result: ChatCompletionResult = prepared.adapter.send_chat(
            base_url=prepared.base_url,
            api_key=api_key,
            model_id=prepared.model_id,
            messages=prepared.messages,
            temperature=prepared.temperature,
            max_tokens=prepared.max_tokens,
            organization_id=prepared.organization_id,
            custom_headers=prepared.custom_headers,
            http_client=http_client,
        )
        if not result.ok:
            safe_msg = redact_secrets(
                result.error_message or "Provider request failed.",
                [api_key],
            )
            status = (
                result.status_code
                if isinstance(result.status_code, int) and 400 <= result.status_code <= 599
                else 502
            )
            raise ChatServiceError(safe_msg, status, result.error_category or "provider_error")

        return {
            "content": result.content,
            "role": "assistant",
            "providerName": prepared.provider_name,
            "providerType": prepared.provider_type,
            "modelId": prepared.model_id,
            "usage": result.usage.to_dict() if result.usage else None,
            "latencyMs": result.latency_ms,
            "usedBuiltInFreeAI": prepared.use_built_in_free_ai,
            "requestId": prepared.request_id,
        }
    finally:
        # Clear request-scoped credential reference as soon as practical.
        prepared.api_key = ""
        api_key = ""


def stream_chat_events(
    prepared: PreparedChatRequest,
    *,
    http_client: Any = None,
) -> Iterator[tuple[str, dict[str, Any]]]:
    """Yield Server-Sent Event tuples ('meta' | 'delta' | 'done' | 'error', payload)."""
    started = time.perf_counter()
    api_key = prepared.api_key
    try:
        yield (
            "meta",
            {
                "providerName": prepared.provider_name,
                "providerType": prepared.provider_type,
                "modelId": prepared.model_id,
                "supportsStreaming": bool(prepared.adapter.supports_streaming),
                "usedBuiltInFreeAI": prepared.use_built_in_free_ai,
                "requestId": prepared.request_id,
            },
        )
        accumulated: list[str] = []
        for chunk in prepared.adapter.stream_chat(
            base_url=prepared.base_url,
            api_key=api_key,
            model_id=prepared.model_id,
            messages=prepared.messages,
            temperature=prepared.temperature,
            max_tokens=prepared.max_tokens,
            organization_id=prepared.organization_id,
            custom_headers=prepared.custom_headers,
            http_client=http_client,
        ):
            if chunk.kind == "delta" and chunk.text:
                accumulated.append(chunk.text)
                yield ("delta", {"text": chunk.text})
            elif chunk.kind == "error":
                safe_msg = redact_secrets(
                    chunk.error_message or "Provider stream was interrupted.",
                    [api_key],
                )
                status = (
                    chunk.status_code
                    if isinstance(chunk.status_code, int) and 400 <= chunk.status_code <= 599
                    else 502
                )
                yield (
                    "error",
                    {
                        "error": safe_msg,
                        "errorCategory": chunk.error_category or "provider_error",
                        "statusCode": status,
                    },
                )
                return
            elif chunk.kind == "done":
                elapsed_ms = int((time.perf_counter() - started) * 1000)
                yield (
                    "done",
                    {
                        "content": "".join(accumulated),
                        "role": "assistant",
                        "providerName": prepared.provider_name,
                        "providerType": prepared.provider_type,
                        "modelId": prepared.model_id,
                        "usage": chunk.usage.to_dict() if chunk.usage else None,
                        "latencyMs": elapsed_ms,
                        "usedBuiltInFreeAI": prepared.use_built_in_free_ai,
                        "requestId": prepared.request_id,
                    },
                )
                return
    except GeneratorExit:
        logger.debug("Client disconnected during SSE stream.")
        return
    except Exception:
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        yield (
            "error",
            {
                "error": "Streaming failed unexpectedly while communicating with the provider.",
                "errorCategory": "provider_error",
                "statusCode": 502,
                "latencyMs": elapsed_ms,
            },
        )
    finally:
        prepared.api_key = ""
        api_key = ""
