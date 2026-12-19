from __future__ import annotations

from flask import Blueprint, jsonify, request

from ..extensions import db
from ..services.chat_service import (
    ChatServiceError,
    create_conversation,
    delete_conversation,
    get_conversation,
    get_conversation_messages,
    query_conversations,
    rename_conversation,
)

conversations_bp = Blueprint("conversations", __name__, url_prefix="/api/conversations")


def _json_body() -> dict:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ChatServiceError("Request body must be valid JSON.", 400)
    return data


def _error_response(exc: ChatServiceError):
    return jsonify({"error": exc.message, "errorCategory": exc.error_category}), exc.status_code


@conversations_bp.get("")
def list_all_conversations():
    """List persisted conversations with isolated search, filtering, sorting, and pagination."""
    try:
        page = request.args.get("page", default=1, type=int)
        page_size = request.args.get("pageSize", default=20, type=int)
        result = query_conversations(
            query=request.args.get("q"),
            provider_id=request.args.get("providerId"),
            model_id=request.args.get("modelId"),
            date_from=request.args.get("dateFrom"),
            date_to=request.args.get("dateTo"),
            sort=request.args.get("sort", default="newest"),
            page=page,
            page_size=page_size,
        )
        return jsonify(result), 200
    except ChatServiceError as exc:
        return _error_response(exc)


@conversations_bp.post("")
def create_new_conversation():
    """Create a new persisted conversation."""
    try:
        payload = request.get_json(silent=True) or {}
        if not isinstance(payload, dict):
            raise ChatServiceError("Request body must be valid JSON.", 400)
        conversation = create_conversation(payload)
        return jsonify({"conversation": conversation.to_dict(include_messages=True)}), 201
    except ChatServiceError as exc:
        db.session.rollback()
        return _error_response(exc)


@conversations_bp.get("/<conversation_id>")
def get_single_conversation(conversation_id: str):
    """Retrieve a single conversation including its chronological messages."""
    try:
        conversation = get_conversation(conversation_id, include_messages=True)
        return jsonify({"conversation": conversation.to_dict(include_messages=True)}), 200
    except ChatServiceError as exc:
        return _error_response(exc)


@conversations_bp.get("/<conversation_id>/messages")
def list_single_conversation_messages(conversation_id: str):
    """Retrieve strictly isolated chronological messages for one conversation."""
    try:
        messages = get_conversation_messages(conversation_id)
        return jsonify({"conversationId": conversation_id, "messages": messages}), 200
    except ChatServiceError as exc:
        return _error_response(exc)


@conversations_bp.patch("/<conversation_id>")
def update_conversation_title(conversation_id: str):
    """Rename an existing conversation."""
    try:
        payload = _json_body()
        conversation = rename_conversation(conversation_id, payload.get("title"))
        return jsonify({"conversation": conversation.to_dict(include_messages=False)}), 200
    except ChatServiceError as exc:
        db.session.rollback()
        return _error_response(exc)


@conversations_bp.delete("/<conversation_id>")
def remove_conversation(conversation_id: str):
    """Delete a conversation and cascade all of its messages."""
    try:
        title = delete_conversation(conversation_id)
        return jsonify({"deleted": True, "id": conversation_id, "title": title}), 200
    except ChatServiceError as exc:
        db.session.rollback()
        return _error_response(exc)
