from __future__ import annotations

import json

from flask import Blueprint, Response, jsonify, request, stream_with_context

from ..extensions import db
from ..services.chat_service import (
    ChatServiceError,
    execute_chat_completion,
    prepare_chat_request,
    stream_chat_events,
)

chat_bp = Blueprint("chat", __name__, url_prefix="/api/chat")


def _json_body() -> dict:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ChatServiceError("Request body must be valid JSON.", 400)
    return data


def _error_response(exc: ChatServiceError):
    return (
        jsonify(
            {
                "error": exc.message,
                "errorCategory": exc.error_category,
            }
        ),
        exc.status_code,
    )


def _wants_stream(payload: dict) -> bool:
    if bool(payload.get("stream", False)):
        return True
    accept = (request.headers.get("Accept") or "").lower()
    return "text/event-stream" in accept


def _format_sse_event(event_name: str, data: dict) -> str:
    return f"event: {event_name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _build_sse_response(prepared) -> Response:
    def generate():
        for event_name, event_data in stream_chat_events(prepared):
            yield _format_sse_event(event_name, event_data)

    return Response(
        stream_with_context(generate()),
        status=200,
        mimetype="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@chat_bp.post("/send")
def send_message():
    """Send a real chat message to the selected configured AI provider (JSON or SSE)."""
    try:
        payload = _json_body()
        use_stream = _wants_stream(payload)
        prepared = prepare_chat_request(payload, force_regenerate=False)
        if use_stream:
            return _build_sse_response(prepared)
        result = execute_chat_completion(prepared)
        return jsonify(result), 200
    except ChatServiceError as exc:
        db.session.rollback()
        return _error_response(exc)


@chat_bp.post("/stream")
def stream_message():
    """Stream a real chat response over Server-Sent Events (SSE)."""
    try:
        payload = _json_body()
        prepared = prepare_chat_request(payload, force_regenerate=bool(payload.get("regenerate", False)))
        return _build_sse_response(prepared)
    except ChatServiceError as exc:
        db.session.rollback()
        return _error_response(exc)


@chat_bp.post("/regenerate")
def regenerate_message():
    """Regenerate the last assistant reply while preserving the original user message."""
    try:
        payload = _json_body()
        use_stream = _wants_stream(payload)
        prepared = prepare_chat_request(payload, force_regenerate=True)
        if use_stream:
            return _build_sse_response(prepared)
        result = execute_chat_completion(prepared)
        return jsonify(result), 200
    except ChatServiceError as exc:
        db.session.rollback()
        return _error_response(exc)
