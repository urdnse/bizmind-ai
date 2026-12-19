from __future__ import annotations

import logging
import re
import threading
import time
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any

from flask import current_app

from ..extensions import db
from ..models import AIModel, AIProvider, ChatMessage, Conversation, UsageEvent, _utcnow
from ..security import decrypt_secret, validate_custom_headers
from .provider_adapters import (
    BaseProviderAdapter,
    ChatCompletionResult,
    StreamChunk,
    TokenUsage,
    get_provider_adapter,
)

logger = logging.getLogger(__name__)

DEFAULT_MAX_CONTEXT_CHARS = 24000
DEFAULT_MAX_CONTEXT_MESSAGES = 24
DEFAULT_CONVERSATION_TITLE = "New Conversation"

_GENERATION_LOCK = threading.Lock()
_ACTIVE_GENERATIONS: set[str] = set()


class ChatServiceError(Exception):
    """Domain error mapped cleanly to HTTP responses in chat and conversation routes."""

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
    conversation: Conversation | None
    provider: AIProvider
    adapter: BaseProviderAdapter
    api_key: str
    custom_headers: dict[str, str]
    model_id: str
    model_name: str
    user_message: str
    context_messages: list[dict[str, str]]
    temperature: float | None
    max_tokens: int | None
    regenerate: bool
    target_assistant_id: str | None
    lock_key: str | None


def _encryption_key() -> str:
    return current_app.config.get("ENCRYPTION_KEY", "")


def _redact_text(message: str, api_key: str) -> str:
    cleaned = message or "AI provider request failed."
    if api_key and len(api_key) >= 4:
        cleaned = cleaned.replace(api_key, "[REDACTED]")
    return cleaned[:400]


def acquire_generation_lock(conversation_id: str) -> bool:
    """Prevent accidental duplicate concurrent generations for the same conversation."""
    with _GENERATION_LOCK:
        if conversation_id in _ACTIVE_GENERATIONS:
            return False
        _ACTIVE_GENERATIONS.add(conversation_id)
        return True


def release_generation_lock(conversation_id: str | None) -> None:
    if not conversation_id:
        return
    with _GENERATION_LOCK:
        _ACTIVE_GENERATIONS.discard(conversation_id)


def generate_conversation_title(prompt: str, max_words: int = 6) -> str:
    """Derive a concise readable title from the first user prompt."""
    collapsed = re.sub(r"\s+", " ", (prompt or "").strip())
    if not collapsed:
        return DEFAULT_CONVERSATION_TITLE
    words = collapsed.split(" ")
    title = " ".join(words[:max_words]).rstrip(".,!?;:-")
    if len(words) > max_words:
        title = title[:64].rstrip()
    else:
        title = title[:72].rstrip()
    if not title:
        return DEFAULT_CONVERSATION_TITLE
    return title[0].upper() + title[1:]


def _make_preview(text: str, limit: int = 160) -> str:
    collapsed = re.sub(r"\s+", " ", (text or "").strip())
    if len(collapsed) <= limit:
        return collapsed
    return collapsed[: limit - 1].rstrip() + "…"


def _resolve_model_display_name(provider: AIProvider, model_id: str) -> str:
    for item in provider.models:
        if item.model_id == model_id and item.name:
            return item.name
    return model_id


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


def _resolve_provider_and_model(
    provider_id: str | None,
    model_id: str | None,
    conversation: Conversation | None,
) -> tuple[AIProvider, BaseProviderAdapter, str, dict[str, str], str, str]:
    resolved_provider_id = (provider_id or "").strip() or (
        (conversation.provider_id or "").strip() if conversation else ""
    )
    if not resolved_provider_id:
        raise ChatServiceError(
            "Select a configured AI provider before sending a message.",
            400,
            "missing_provider",
        )

    provider = db.session.get(AIProvider, resolved_provider_id)
    if provider is None:
        raise ChatServiceError(
            "Selected AI provider was not found. Configure a provider and try again.",
            404,
            "provider_not_found",
        )

    if not provider.api_key_encrypted:
        raise ChatServiceError(
            f"Provider '{provider.name}' does not have an API key configured.",
            400,
            "invalid_api_key",
        )

    try:
        api_key = decrypt_secret(provider.api_key_encrypted, _encryption_key())
    except ValueError as exc:
        logger.error("Failed to decrypt provider credential for provider_id=%s.", provider.id)
        raise ChatServiceError(
            "Unable to decrypt stored provider credentials. Check backend ENCRYPTION_KEY.",
            500,
            "credential_error",
        ) from exc

    if not api_key or not api_key.strip():
        raise ChatServiceError(
            f"Provider '{provider.name}' does not have a valid API key configured.",
            400,
            "invalid_api_key",
        )

    custom_headers: dict[str, str] = {}
    if provider.custom_headers_json:
        ok_hdr, parsed_hdr, hdr_err = validate_custom_headers(provider.custom_headers_json)
        if not ok_hdr:
            raise ChatServiceError(hdr_err or "Invalid stored custom headers.", 400, "invalid_config")
        custom_headers = parsed_hdr

    try:
        adapter = get_provider_adapter(provider.type, provider.api_format)
    except ValueError as exc:
        raise ChatServiceError(str(exc), 400, "unsupported_provider") from exc

    requested_model = (model_id or "").strip()
    if not requested_model and conversation and conversation.provider_id == provider.id:
        requested_model = (conversation.model_id or "").strip()
    if not requested_model:
        requested_model = (provider.default_model_id or "").strip()

    if not requested_model:
        raise ChatServiceError(
            f"Select a model configured for '{provider.name}'.",
            400,
            "unsupported_model",
        )
    if any(ch.isspace() for ch in requested_model) or len(requested_model) > 160:
        raise ChatServiceError(
            "Model identifier must be 1–160 characters without spaces.",
            400,
            "unsupported_model",
        )

    allowed_models = {m.strip() for m in provider.get_configured_models() if m and m.strip()}
    if provider.default_model_id and provider.default_model_id.strip():
        allowed_models.add(provider.default_model_id.strip())
    for row in db.session.query(AIModel).filter_by(provider_id=provider.id).all():
        if row.model_id and row.model_id.strip():
            allowed_models.add(row.model_id.strip())

    if allowed_models and requested_model not in allowed_models:
        raise ChatServiceError(
            f"Model '{requested_model}' is not configured under provider '{provider.name}'.",
            400,
            "unsupported_model",
        )

    model_name = _resolve_model_display_name(provider, requested_model)
    return provider, adapter, api_key, custom_headers, requested_model, model_name


def build_context_messages(
    conversation: Conversation | None,
    incoming_message: str | None = None,
    *,
    exclude_message_ids: set[str] | None = None,
    max_chars: int = DEFAULT_MAX_CONTEXT_CHARS,
    max_messages: int = DEFAULT_MAX_CONTEXT_MESSAGES,
) -> list[dict[str, str]]:
    """Build strictly isolated, chronological context trimmed conservatively to limits."""
    excluded = exclude_message_ids or set()
    history: list[dict[str, str]] = []

    if conversation is not None:
        rows = (
            db.session.query(ChatMessage)
            .filter(ChatMessage.conversation_id == conversation.id)
            .order_by(ChatMessage.created_at.asc(), ChatMessage.id.asc())
            .all()
        )
        for row in rows:
            if row.id in excluded:
                continue
            if (row.status or "completed") != "completed":
                continue
            if row.role not in ("user", "assistant", "system"):
                continue
            content = (row.content or "").strip()
            if not content:
                continue
            history.append({"role": row.role, "content": row.content})

    if incoming_message is not None and incoming_message.strip():
        history.append({"role": "user", "content": incoming_message})

    if not history:
        return []

    # Preserve system messages if any, and always preserve the newest message.
    system_msgs = [m for m in history[:-1] if m["role"] == "system"]
    convo_msgs = [m for m in history[:-1] if m["role"] != "system"]
    latest = history[-1]

    selected_tail: list[dict[str, str]] = [latest]
    total_chars = len(latest["content"]) + sum(len(m["content"]) for m in system_msgs)
    remaining_slots = max(0, max_messages - len(system_msgs) - 1)

    for msg in reversed(convo_msgs):
        if remaining_slots <= 0:
            break
        msg_len = len(msg["content"])
        if total_chars + msg_len > max_chars:
            break
        selected_tail.append(msg)
        total_chars += msg_len
        remaining_slots -= 1

    selected_tail.reverse()
    return system_msgs + selected_tail


def _escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _parse_filter_date(raw: str | None, *, end_of_day: bool = False):
    from datetime import datetime, timezone

    if not raw or not raw.strip():
        return None
    val = raw.strip()
    try:
        if len(val) == 10:
            dt = datetime.strptime(val, "%Y-%m-%d").replace(tzinfo=timezone.utc)
            if end_of_day:
                dt = dt.replace(hour=23, minute=59, second=59, microsecond=999999)
            return dt
        parsed = datetime.fromisoformat(val.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc)
    except ValueError:
        raise ChatServiceError(f"Invalid date filter '{val}'. Use YYYY-MM-DD or ISO-8601 format.", 400)


def query_conversations(
    *,
    query: str | None = None,
    provider_id: str | None = None,
    model_id: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    sort: str = "newest",
    page: int = 1,
    page_size: int = 20,
) -> dict[str, Any]:
    """Query persisted conversations with isolated message-content search, filters, sorting, and pagination."""
    from sqlalchemy import exists, or_

    safe_page = max(1, int(page or 1))
    safe_page_size = min(100, max(1, int(page_size or 20)))
    stmt = db.session.query(Conversation)

    clean_provider = (provider_id or "").strip()
    if clean_provider and clean_provider.lower() != "all":
        stmt = stmt.filter(Conversation.provider_id == clean_provider)

    clean_model = (model_id or "").strip()
    if clean_model and clean_model.lower() != "all":
        stmt = stmt.filter(Conversation.model_id == clean_model)

    dt_from = _parse_filter_date(date_from, end_of_day=False)
    if dt_from is not None:
        stmt = stmt.filter(Conversation.updated_at >= dt_from)

    dt_to = _parse_filter_date(date_to, end_of_day=True)
    if dt_to is not None:
        stmt = stmt.filter(Conversation.updated_at <= dt_to)

    clean_q = (query or "").strip()
    if clean_q:
        pattern = f"%{_escape_like(clean_q)}%"
        # EXISTS keeps search strictly scoped per conversation without leaking other threads' content.
        msg_match = exists().where(
            ChatMessage.conversation_id == Conversation.id,
            ChatMessage.content.ilike(pattern, escape="\\"),
        )
        stmt = stmt.filter(
            or_(
                Conversation.title.ilike(pattern, escape="\\"),
                Conversation.preview.ilike(pattern, escape="\\"),
                Conversation.model_name.ilike(pattern, escape="\\"),
                Conversation.provider_name.ilike(pattern, escape="\\"),
                msg_match,
            )
        )

    sort_key = (sort or "newest").strip().lower()
    if sort_key == "oldest":
        stmt = stmt.order_by(Conversation.updated_at.asc(), Conversation.created_at.asc())
    else:
        sort_key = "newest"
        stmt = stmt.order_by(Conversation.updated_at.desc(), Conversation.created_at.desc())

    total = stmt.count()
    total_pages = max(1, (total + safe_page_size - 1) // safe_page_size)
    offset = (safe_page - 1) * safe_page_size
    rows = stmt.offset(offset).limit(safe_page_size).all()

    distinct_models = sorted(
        {
            str(mid).strip()
            for (mid,) in db.session.query(Conversation.model_id).distinct().all()
            if mid and str(mid).strip()
        }
    )

    return {
        "conversations": [row.to_dict(include_messages=False) for row in rows],
        "pagination": {
            "page": safe_page,
            "pageSize": safe_page_size,
            "total": total,
            "totalPages": total_pages,
        },
        "sort": sort_key,
        "availableModels": distinct_models,
    }


def list_conversations() -> list[dict[str, Any]]:
    return query_conversations(page=1, page_size=100)["conversations"]


def create_conversation(payload: dict[str, Any] | None = None) -> Conversation:
    data = payload if isinstance(payload, dict) else {}
    raw_title = str(data.get("title") or DEFAULT_CONVERSATION_TITLE).strip()
    title = raw_title[:200] if raw_title else DEFAULT_CONVERSATION_TITLE

    provider_id = str(data.get("providerId") or "").strip() or None
    provider_name = ""
    model_id = str(data.get("modelId") or "").strip()
    model_name = ""

    if provider_id:
        provider = db.session.get(AIProvider, provider_id)
        if provider is None:
            raise ChatServiceError("Selected provider not found.", 404, "provider_not_found")
        provider_name = provider.name
        if not model_id:
            model_id = provider.default_model_id
        model_name = _resolve_model_display_name(provider, model_id) if model_id else ""
    else:
        model_name = model_id

    conversation = Conversation(
        title=title,
        provider_id=provider_id,
        provider_name=provider_name,
        model_id=model_id,
        model_name=model_name,
        preview="",
    )
    db.session.add(conversation)
    db.session.commit()
    return conversation


def get_conversation(conversation_id: str, include_messages: bool = True) -> Conversation:
    conversation = db.session.get(Conversation, conversation_id)
    if conversation is None:
        raise ChatServiceError("Conversation not found.", 404, "conversation_not_found")
    return conversation


def get_conversation_messages(conversation_id: str) -> list[dict[str, Any]]:
    conversation = get_conversation(conversation_id, include_messages=False)
    rows = (
        db.session.query(ChatMessage)
        .filter(ChatMessage.conversation_id == conversation.id)
        .order_by(ChatMessage.created_at.asc(), ChatMessage.id.asc())
        .all()
    )
    return [row.to_dict() for row in rows]


def rename_conversation(conversation_id: str, title: Any) -> Conversation:
    conversation = get_conversation(conversation_id, include_messages=False)
    clean_title = str(title or "").strip()
    if not clean_title:
        raise ChatServiceError("Conversation title cannot be empty.", 400, "validation_error")
    if len(clean_title) > 200:
        raise ChatServiceError("Conversation title must be 200 characters or fewer.", 400, "validation_error")
    conversation.title = clean_title
    conversation.updated_at = _utcnow()
    db.session.commit()
    return conversation


def delete_conversation(conversation_id: str) -> str:
    conversation = get_conversation(conversation_id, include_messages=False)
    if not acquire_generation_lock(conversation.id):
        raise ChatServiceError(
            "Cannot delete this conversation while a response is being generated.",
            409,
            "generation_in_progress",
        )
    try:
        title = conversation.title
        db.session.delete(conversation)
        db.session.commit()
        return title
    finally:
        release_generation_lock(conversation.id)


def _record_usage_event(
    *,
    provider_id: str | None,
    model_id: str,
    conversation_id: str | None,
    request_status: str,
    status_code: int,
    latency_ms: int | None,
    usage: TokenUsage | None = None,
    error_category: str | None = None,
) -> None:
    try:
        db.session.add(
            UsageEvent(
                provider_id=provider_id,
                model_identifier=model_id,
                conversation_id=conversation_id,
                request_type="chat",
                request_status=request_status,
                status_code=status_code,
                latency_ms=latency_ms,
                input_tokens=usage.input_tokens if usage else None,
                output_tokens=usage.output_tokens if usage else None,
                total_tokens=usage.total_tokens if usage else None,
                error_category=error_category,
            )
        )
        db.session.commit()
    except Exception:
        db.session.rollback()
        logger.warning("Failed to persist usage event for chat request.")


def prepare_chat_request(payload: dict[str, Any], *, force_regenerate: bool = False) -> PreparedChatRequest:
    if not isinstance(payload, dict):
        raise ChatServiceError("Request body must be a valid JSON object.", 400)

    regenerate = bool(force_regenerate or payload.get("regenerate", False))
    conversation_id = str(payload.get("conversationId") or "").strip() or None
    provider_id = str(payload.get("providerId") or "").strip() or None
    model_id = str(payload.get("modelId") or "").strip() or None
    temperature = _validate_optional_temperature(payload.get("temperature"))
    max_tokens = _validate_optional_max_tokens(payload.get("maxTokens"))

    conversation: Conversation | None = None
    if conversation_id:
        conversation = db.session.get(Conversation, conversation_id)
        if conversation is None:
            raise ChatServiceError("Conversation not found.", 404, "conversation_not_found")

    if regenerate and conversation is None:
        raise ChatServiceError(
            "An existing conversationId is required to regenerate a response.",
            400,
            "validation_error",
        )

    lock_key: str | None = None
    if conversation is not None:
        if not acquire_generation_lock(conversation.id):
            raise ChatServiceError(
                "A response is already being generated for this conversation.",
                409,
                "generation_in_progress",
            )
        lock_key = conversation.id

    try:
        provider, adapter, api_key, custom_headers, resolved_model_id, resolved_model_name = (
            _resolve_provider_and_model(provider_id, model_id, conversation)
        )

        target_assistant_id: str | None = None
        if regenerate:
            assert conversation is not None
            rows = (
                db.session.query(ChatMessage)
                .filter(ChatMessage.conversation_id == conversation.id)
                .order_by(ChatMessage.created_at.asc(), ChatMessage.id.asc())
                .all()
            )
            if not rows:
                raise ChatServiceError("No messages found to regenerate.", 400, "validation_error")

            exclude_ids: set[str] = set()
            if rows[-1].role == "assistant":
                target_assistant_id = rows[-1].id
                exclude_ids.add(target_assistant_id)
                remaining = rows[:-1]
            else:
                remaining = rows

            if not remaining or remaining[-1].role != "user":
                raise ChatServiceError(
                    "No user prompt found to regenerate from.",
                    400,
                    "validation_error",
                )

            user_message = remaining[-1].content
            context_messages = build_context_messages(
                conversation,
                incoming_message=None,
                exclude_message_ids=exclude_ids,
            )
        else:
            raw_message = payload.get("message")
            if not isinstance(raw_message, str) or not raw_message.strip():
                raise ChatServiceError("Message cannot be empty.", 400, "validation_error")
            user_message = raw_message.strip()
            if len(user_message) > 32000:
                raise ChatServiceError(
                    "Message exceeds the 32,000 character limit.",
                    400,
                    "validation_error",
                )
            context_messages = build_context_messages(
                conversation,
                incoming_message=user_message,
            )

        return PreparedChatRequest(
            conversation=conversation,
            provider=provider,
            adapter=adapter,
            api_key=api_key,
            custom_headers=custom_headers,
            model_id=resolved_model_id,
            model_name=resolved_model_name,
            user_message=user_message,
            context_messages=context_messages,
            temperature=temperature,
            max_tokens=max_tokens,
            regenerate=regenerate,
            target_assistant_id=target_assistant_id,
            lock_key=lock_key,
        )
    except Exception:
        release_generation_lock(lock_key)
        raise


def _persist_completed_exchange(
    prepared: PreparedChatRequest,
    assistant_text: str,
    *,
    latency_ms: int | None,
    usage: TokenUsage | None,
    status_code: int,
) -> tuple[Conversation, ChatMessage | None, ChatMessage]:
    now = _utcnow()
    conversation = prepared.conversation
    if conversation is None:
        conversation = Conversation(
            title=generate_conversation_title(prepared.user_message),
            provider_id=prepared.provider.id,
            provider_name=prepared.provider.name,
            model_id=prepared.model_id,
            model_name=prepared.model_name,
            preview=_make_preview(assistant_text),
            created_at=now,
            updated_at=now,
        )
        db.session.add(conversation)
        db.session.flush()
    else:
        conversation.provider_id = prepared.provider.id
        conversation.provider_name = prepared.provider.name
        conversation.model_id = prepared.model_id
        conversation.model_name = prepared.model_name
        conversation.preview = _make_preview(assistant_text)
        conversation.updated_at = now
        if conversation.title == DEFAULT_CONVERSATION_TITLE and not prepared.regenerate:
            conversation.title = generate_conversation_title(prepared.user_message)

    user_msg: ChatMessage | None = None
    if prepared.regenerate:
        if prepared.target_assistant_id:
            old_assistant = db.session.get(ChatMessage, prepared.target_assistant_id)
            if old_assistant and old_assistant.conversation_id == conversation.id:
                db.session.delete(old_assistant)
                db.session.flush()
    else:
        user_msg = ChatMessage(
            conversation_id=conversation.id,
            role="user",
            content=prepared.user_message,
            provider_id=prepared.provider.id,
            provider_name=prepared.provider.name,
            model_id=prepared.model_id,
            model_name=prepared.model_name,
            status="completed",
            created_at=now,
        )
        db.session.add(user_msg)
        db.session.flush()

    assistant_msg = ChatMessage(
        conversation_id=conversation.id,
        role="assistant",
        content=assistant_text,
        provider_id=prepared.provider.id,
        provider_name=prepared.provider.name,
        model_id=prepared.model_id,
        model_name=prepared.model_name,
        input_tokens=usage.input_tokens if usage else None,
        output_tokens=usage.output_tokens if usage else None,
        total_tokens=usage.total_tokens if usage else None,
        latency_ms=latency_ms,
        status="completed",
        created_at=_utcnow(),
    )
    db.session.add(assistant_msg)

    prepared.provider.last_used_at = now
    prepared.provider.monthly_requests = int(prepared.provider.monthly_requests or 0) + 1
    if latency_ms is not None:
        prepared.provider.latency_ms = latency_ms

    db.session.add(
        UsageEvent(
            provider_id=prepared.provider.id,
            model_identifier=prepared.model_id,
            conversation_id=conversation.id,
            request_type="chat",
            request_status="success",
            status_code=status_code,
            latency_ms=latency_ms,
            input_tokens=usage.input_tokens if usage else None,
            output_tokens=usage.output_tokens if usage else None,
            total_tokens=usage.total_tokens if usage else None,
        )
    )
    db.session.commit()
    return conversation, user_msg, assistant_msg


def execute_chat_completion(
    prepared: PreparedChatRequest,
    *,
    http_client: Any = None,
) -> dict[str, Any]:
    """Execute a non-streaming real chat request using the prepared adapter context."""
    try:
        result: ChatCompletionResult = prepared.adapter.send_chat(
            base_url=prepared.provider.base_url,
            api_key=prepared.api_key,
            model_id=prepared.model_id,
            messages=prepared.context_messages,
            temperature=prepared.temperature,
            max_tokens=prepared.max_tokens,
            organization_id=prepared.provider.organization_id,
            custom_headers=prepared.custom_headers,
            http_client=http_client,
        )
        if not result.ok:
            safe_msg = _redact_text(result.error_message or "Provider request failed.", prepared.api_key)
            status = result.status_code if isinstance(result.status_code, int) and 400 <= result.status_code <= 599 else 502
            _record_usage_event(
                provider_id=prepared.provider.id,
                model_id=prepared.model_id,
                conversation_id=prepared.conversation.id if prepared.conversation else None,
                request_status="error",
                status_code=status,
                latency_ms=result.latency_ms,
                error_category=result.error_category or "provider_error",
            )
            raise ChatServiceError(safe_msg, status, result.error_category or "provider_error")

        conversation, user_msg, assistant_msg = _persist_completed_exchange(
            prepared,
            result.content,
            latency_ms=result.latency_ms,
            usage=result.usage,
            status_code=result.status_code or 200,
        )
        return {
            "conversation": conversation.to_dict(include_messages=True),
            "userMessage": user_msg.to_dict() if user_msg else None,
            "assistantMessage": assistant_msg.to_dict(),
            "usage": result.usage.to_dict() if result.usage else None,
            "latencyMs": result.latency_ms,
            "providerId": prepared.provider.id,
            "providerName": prepared.provider.name,
            "modelId": prepared.model_id,
            "modelName": prepared.model_name,
        }
    finally:
        release_generation_lock(prepared.lock_key)


def send_chat_message(
    payload: dict[str, Any],
    *,
    force_regenerate: bool = False,
    http_client: Any = None,
) -> dict[str, Any]:
    prepared = prepare_chat_request(payload, force_regenerate=force_regenerate)
    return execute_chat_completion(prepared, http_client=http_client)


def stream_chat_events(
    prepared: PreparedChatRequest,
    *,
    http_client: Any = None,
) -> Iterator[tuple[str, dict[str, Any]]]:
    """Yield SSE (event_name, data_dict) tuples; persist ONLY fully completed responses."""
    started = time.perf_counter()
    completed = False
    errored = False
    parts: list[str] = []

    try:
        yield (
            "meta",
            {
                "conversationId": prepared.conversation.id if prepared.conversation else None,
                "providerId": prepared.provider.id,
                "providerName": prepared.provider.name,
                "modelId": prepared.model_id,
                "modelName": prepared.model_name,
                "supportsStreaming": bool(prepared.adapter.supports_streaming),
                "isRegenerate": prepared.regenerate,
            },
        )

        stream_iter: Iterator[StreamChunk] = prepared.adapter.stream_chat(
            base_url=prepared.provider.base_url,
            api_key=prepared.api_key,
            model_id=prepared.model_id,
            messages=prepared.context_messages,
            temperature=prepared.temperature,
            max_tokens=prepared.max_tokens,
            organization_id=prepared.provider.organization_id,
            custom_headers=prepared.custom_headers,
            http_client=http_client,
        )

        final_usage: TokenUsage | None = None
        final_status = 200
        for chunk in stream_iter:
            if chunk.kind == "delta":
                if chunk.text:
                    parts.append(chunk.text)
                    yield ("delta", {"text": chunk.text})
            elif chunk.kind == "error":
                errored = True
                elapsed_ms = int((time.perf_counter() - started) * 1000)
                status = (
                    chunk.status_code
                    if isinstance(chunk.status_code, int) and 400 <= chunk.status_code <= 599
                    else 502
                )
                safe_msg = _redact_text(
                    chunk.error_message or "Provider stream interrupted.",
                    prepared.api_key,
                )
                _record_usage_event(
                    provider_id=prepared.provider.id,
                    model_id=prepared.model_id,
                    conversation_id=prepared.conversation.id if prepared.conversation else None,
                    request_status="error",
                    status_code=status,
                    latency_ms=elapsed_ms,
                    error_category=chunk.error_category or "stream_interrupted",
                )
                yield (
                    "error",
                    {
                        "error": safe_msg,
                        "errorCategory": chunk.error_category or "stream_interrupted",
                        "statusCode": status,
                    },
                )
                return
            elif chunk.kind == "done":
                completed = True
                final_usage = chunk.usage
                final_status = chunk.status_code or 200
                break

        if not completed:
            errored = True
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            _record_usage_event(
                provider_id=prepared.provider.id,
                model_id=prepared.model_id,
                conversation_id=prepared.conversation.id if prepared.conversation else None,
                request_status="error",
                status_code=502,
                latency_ms=elapsed_ms,
                error_category="stream_interrupted",
            )
            yield (
                "error",
                {
                    "error": "Stream ended before completion. Partial response was discarded.",
                    "errorCategory": "stream_interrupted",
                    "statusCode": 502,
                },
            )
            return

        full_text = "".join(parts)
        if not full_text:
            errored = True
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            _record_usage_event(
                provider_id=prepared.provider.id,
                model_id=prepared.model_id,
                conversation_id=prepared.conversation.id if prepared.conversation else None,
                request_status="error",
                status_code=502,
                latency_ms=elapsed_ms,
                error_category="malformed_response",
            )
            yield (
                "error",
                {
                    "error": "Provider completed without returning assistant text.",
                    "errorCategory": "malformed_response",
                    "statusCode": 502,
                },
            )
            return

        elapsed_ms = int((time.perf_counter() - started) * 1000)
        conversation, user_msg, assistant_msg = _persist_completed_exchange(
            prepared,
            full_text,
            latency_ms=elapsed_ms,
            usage=final_usage,
            status_code=final_status,
        )
        yield (
            "done",
            {
                "conversation": conversation.to_dict(include_messages=True),
                "userMessage": user_msg.to_dict() if user_msg else None,
                "assistantMessage": assistant_msg.to_dict(),
                "usage": final_usage.to_dict() if final_usage else None,
                "latencyMs": elapsed_ms,
            },
        )
    except GeneratorExit:
        if not completed and not errored:
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            _record_usage_event(
                provider_id=prepared.provider.id,
                model_id=prepared.model_id,
                conversation_id=prepared.conversation.id if prepared.conversation else None,
                request_status="cancelled",
                status_code=499,
                latency_ms=elapsed_ms,
                error_category="client_cancelled",
            )
        raise
    except Exception:
        errored = True
        db.session.rollback()
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        logger.warning("Unexpected error while streaming chat response.")
        _record_usage_event(
            provider_id=prepared.provider.id,
            model_id=prepared.model_id,
            conversation_id=prepared.conversation.id if prepared.conversation else None,
            request_status="error",
            status_code=500,
            latency_ms=elapsed_ms,
            error_category="internal_error",
        )
        yield (
            "error",
            {
                "error": "Unexpected error while streaming response. Partial output was discarded.",
                "errorCategory": "internal_error",
                "statusCode": 500,
            },
        )
    finally:
        release_generation_lock(prepared.lock_key)
