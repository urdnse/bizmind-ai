from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone

from .extensions import db
from .security import mask_secret, redact_headers_for_display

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

ALLOWED_MODEL_CAPABILITIES = (
    "text_generation",
    "streaming",
    "vision",
    "function_calling",
    "embeddings",
    "image_generation",
)

ALLOWED_ACCESS_STATUSES = (
    "verified",
    "unverified",
    "denied",
    "not_found",
)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:12]}"


class AIProvider(db.Model):
    __tablename__ = "providers"

    id = db.Column(db.String(64), primary_key=True, default=lambda: _new_id("prov"))
    name = db.Column(db.String(120), nullable=False)
    type = db.Column(db.String(40), nullable=False, default="custom-openai")
    category = db.Column(db.String(80), nullable=False, default="Self-Hosted / Private Gateway")
    api_format = db.Column(db.String(40), nullable=False, default="openai-compatible")
    base_url = db.Column(db.String(500), nullable=False)
    api_key_encrypted = db.Column(db.Text, nullable=False, default="")
    api_key_preview = db.Column(db.String(64), nullable=False, default="Not configured")
    default_model_id = db.Column(db.String(160), nullable=False)
    configured_models_json = db.Column(db.Text, nullable=False, default="[]")
    organization_id = db.Column(db.String(160), nullable=True)
    custom_headers_json = db.Column(db.Text, nullable=True)
    status = db.Column(db.String(32), nullable=False, default="not_configured")
    last_tested_at = db.Column(db.DateTime(timezone=True), nullable=True)
    last_used_at = db.Column(db.DateTime(timezone=True), nullable=True)
    latency_ms = db.Column(db.Integer, nullable=True)
    monthly_requests = db.Column(db.Integer, nullable=False, default=0)
    is_custom = db.Column(db.Boolean, nullable=False, default=False)
    is_default = db.Column(db.Boolean, nullable=False, default=False)
    notes = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow)

    models = db.relationship(
        "AIModel",
        back_populates="provider",
        cascade="all, delete-orphan",
        lazy="selectin",
    )

    def get_configured_models(self) -> list[str]:
        try:
            data = json.loads(self.configured_models_json or "[]")
            return [str(m) for m in data] if isinstance(data, list) else []
        except json.JSONDecodeError:
            return []

    def set_configured_models(self, models: list[str]) -> None:
        self.configured_models_json = json.dumps(models)

    def to_dict(self) -> dict:
        """Serialize provider safely without ever exposing decrypted API keys."""
        return {
            "id": self.id,
            "name": self.name,
            "type": self.type,
            "category": self.category,
            "apiFormat": self.api_format,
            "baseUrl": self.base_url,
            "apiKey": self.api_key_preview or mask_secret(""),
            "hasApiKey": bool(self.api_key_encrypted),
            "defaultModelId": self.default_model_id,
            "configuredModels": self.get_configured_models(),
            "organizationId": self.organization_id,
            "customHeaders": redact_headers_for_display(self.custom_headers_json),
            "status": self.status,
            "lastTested": self.last_tested_at.isoformat() if self.last_tested_at else "Not tested",
            "lastUsed": self.last_used_at.isoformat() if self.last_used_at else "Never",
            "latencyLabel": f"{self.latency_ms} ms" if self.latency_ms is not None else "—",
            "monthlyRequests": self.monthly_requests,
            "isCustom": self.is_custom,
            "isDefault": bool(self.is_default),
            "notes": self.notes,
        }


class AIModel(db.Model):
    __tablename__ = "models"

    id = db.Column(db.String(64), primary_key=True, default=lambda: _new_id("mod"))
    name = db.Column(db.String(160), nullable=False)
    model_id = db.Column(db.String(160), nullable=False, index=True)
    provider_id = db.Column(db.String(64), db.ForeignKey("providers.id", ondelete="CASCADE"), nullable=False, index=True)
    category = db.Column(db.String(60), nullable=False, default="General Purpose")
    context_window = db.Column(db.String(40), nullable=False, default="Unverified")
    context_window_tokens = db.Column(db.Integer, nullable=True)
    capabilities_json = db.Column(db.Text, nullable=False, default="[]")
    input_price_per_1m = db.Column(db.Float, nullable=True)
    output_price_per_1m = db.Column(db.Float, nullable=True)
    catalog_status = db.Column(db.String(32), nullable=False, default="manual")
    access_status = db.Column(db.String(32), nullable=False, default="unverified")
    source = db.Column(db.String(24), nullable=False, default="manual")
    availability = db.Column(db.String(32), nullable=False, default="Limited")
    description = db.Column(db.Text, nullable=False, default="")
    speed_tier = db.Column(db.String(24), nullable=False, default="Fast")
    is_default = db.Column(db.Boolean, nullable=False, default=False)
    last_synced_at = db.Column(db.DateTime(timezone=True), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow)

    provider = db.relationship("AIProvider", back_populates="models")

    def get_capabilities(self) -> list[str]:
        try:
            data = json.loads(self.capabilities_json or "[]")
            if isinstance(data, list):
                return [str(c) for c in data if str(c) in ALLOWED_MODEL_CAPABILITIES]
        except json.JSONDecodeError:
            pass
        return []

    def set_capabilities(self, capabilities: list[str]) -> None:
        cleaned: list[str] = []
        for item in capabilities:
            val = str(item).strip().lower()
            if val in ALLOWED_MODEL_CAPABILITIES and val not in cleaned:
                cleaned.append(val)
        self.capabilities_json = json.dumps(cleaned)

    def to_dict(self) -> dict:
        ctx_display = (
            f"{self.context_window_tokens:,} tokens"
            if isinstance(self.context_window_tokens, int) and self.context_window_tokens > 0
            else (self.context_window if self.context_window and self.context_window != "128K tokens" else "Unverified")
        )
        return {
            "id": self.id,
            "name": self.name,
            "modelId": self.model_id,
            "providerId": self.provider_id,
            "providerName": self.provider.name if self.provider else "Unknown",
            "category": self.category,
            "contextWindow": ctx_display,
            "contextWindowTokens": self.context_window_tokens,
            "capabilities": self.get_capabilities(),
            "inputPricePer1M": self.input_price_per_1m,
            "outputPricePer1M": self.output_price_per_1m,
            "catalogStatus": self.catalog_status or "manual",
            "accessStatus": self.access_status or "unverified",
            "source": self.source or "manual",
            "availability": self.availability,
            "description": self.description,
            "speedTier": self.speed_tier,
            "isDefault": bool(self.is_default),
            "lastSyncedAt": self.last_synced_at.isoformat() if self.last_synced_at else None,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }


class Conversation(db.Model):
    __tablename__ = "conversations"

    id = db.Column(db.String(64), primary_key=True, default=lambda: _new_id("conv"))
    title = db.Column(db.String(200), nullable=False, default="New Conversation")
    provider_id = db.Column(db.String(64), db.ForeignKey("providers.id", ondelete="SET NULL"), nullable=True)
    provider_name = db.Column(db.String(120), nullable=False, default="")
    model_id = db.Column(db.String(160), nullable=False, default="")
    model_name = db.Column(db.String(160), nullable=False, default="")
    preview = db.Column(db.String(300), nullable=False, default="")
    sentiment_label = db.Column(db.String(32), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow)

    messages = db.relationship(
        "ChatMessage",
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="ChatMessage.created_at.asc()",
        lazy="selectin",
    )

    def to_dict(self, include_messages: bool = False) -> dict:
        payload = {
            "id": self.id,
            "title": self.title,
            "providerId": self.provider_id or "",
            "providerName": self.provider_name,
            "modelId": self.model_id,
            "modelName": self.model_name,
            "createdAt": self.created_at.isoformat() if self.created_at else "",
            "updatedAt": self.updated_at.isoformat() if self.updated_at else "",
            "messageCount": len(self.messages),
            "preview": self.preview,
            "sentimentLabel": self.sentiment_label,
        }
        if include_messages:
            payload["messages"] = [m.to_dict() for m in self.messages]
        return payload


class ChatMessage(db.Model):
    __tablename__ = "messages"

    id = db.Column(db.String(64), primary_key=True, default=lambda: _new_id("msg"))
    conversation_id = db.Column(
        db.String(64),
        db.ForeignKey("conversations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role = db.Column(db.String(16), nullable=False)  # 'user' | 'assistant' | 'system'
    content = db.Column(db.Text, nullable=False)
    provider_id = db.Column(db.String(64), db.ForeignKey("providers.id", ondelete="SET NULL"), nullable=True)
    provider_name = db.Column(db.String(120), nullable=True)
    model_id = db.Column(db.String(160), nullable=True)
    model_name = db.Column(db.String(160), nullable=True)
    attachments_json = db.Column(db.Text, nullable=True)
    input_tokens = db.Column(db.Integer, nullable=True)
    output_tokens = db.Column(db.Integer, nullable=True)
    total_tokens = db.Column(db.Integer, nullable=True)
    latency_ms = db.Column(db.Integer, nullable=True)
    status = db.Column(db.String(24), nullable=False, default="completed")
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_utcnow)

    conversation = db.relationship("Conversation", back_populates="messages")

    def to_dict(self) -> dict:
        attachments: list[str] = []
        if self.attachments_json:
            try:
                parsed = json.loads(self.attachments_json)
                if isinstance(parsed, list):
                    attachments = [str(item) for item in parsed]
            except json.JSONDecodeError:
                attachments = []
        has_usage = any(
            val is not None for val in (self.input_tokens, self.output_tokens, self.total_tokens)
        )
        return {
            "id": self.id,
            "role": self.role,
            "content": self.content,
            "timestamp": self.created_at.strftime("%I:%M %p") if self.created_at else "",
            "providerId": self.provider_id,
            "providerName": self.provider_name,
            "modelId": self.model_id,
            "modelName": self.model_name,
            "attachments": attachments or None,
            "usage": (
                {
                    "inputTokens": self.input_tokens,
                    "outputTokens": self.output_tokens,
                    "totalTokens": self.total_tokens,
                }
                if has_usage
                else None
            ),
            "latencyMs": self.latency_ms,
            "status": self.status or "completed",
        }


class KnowledgeEntry(db.Model):
    __tablename__ = "knowledge_entries"

    id = db.Column(db.String(64), primary_key=True, default=lambda: _new_id("kb"))
    title = db.Column(db.String(200), nullable=False)
    category = db.Column(db.String(60), nullable=False, index=True)
    summary = db.Column(db.String(320), nullable=False, default="")
    content = db.Column(db.Text, nullable=False)
    source_type = db.Column(db.String(40), nullable=False, default="Structured Note")
    file_size = db.Column(db.String(32), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "title": self.title,
            "category": self.category,
            "summary": self.summary,
            "content": self.content,
            "updatedAt": self.updated_at.strftime("%b %d, %Y") if self.updated_at else "",
            "sourceType": self.source_type,
            "fileSize": self.file_size,
        }


class WorkspaceSettings(db.Model):
    __tablename__ = "workspace_settings"

    id = db.Column(db.Integer, primary_key=True, default=1)
    theme = db.Column(db.String(16), nullable=False, default="dark")
    workspace_name = db.Column(db.String(160), nullable=False, default="Northstar Advisory Group")
    user_name = db.Column(db.String(120), nullable=False, default="Elena Vance")
    user_role = db.Column(db.String(120), nullable=False, default="VP of Operations")
    user_email = db.Column(db.String(180), nullable=False, default="elena.vance@northstar-demo.com")
    default_provider_id = db.Column(db.String(64), nullable=True)
    default_model_id = db.Column(db.String(160), nullable=True)
    stream_responses = db.Column(db.Boolean, nullable=False, default=True)
    include_knowledge_context = db.Column(db.Boolean, nullable=False, default=True)
    show_code_line_numbers = db.Column(db.Boolean, nullable=False, default=False)
    temperature = db.Column(db.Float, nullable=False, default=0.4)
    response_length = db.Column(db.String(24), nullable=False, default="Balanced")
    save_chat_history = db.Column(db.Boolean, nullable=False, default=True)
    mask_keys_in_exports = db.Column(db.Boolean, nullable=False, default=True)
    auto_test_on_save = db.Column(db.Boolean, nullable=False, default=True)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow)

    def to_dict(self) -> dict:
        return {
            "theme": self.theme,
            "workspaceName": self.workspace_name,
            "userName": self.user_name,
            "userRole": self.user_role,
            "userEmail": self.user_email,
            "defaultProviderId": self.default_provider_id or "",
            "defaultModelId": self.default_model_id or "",
            "streamResponses": self.stream_responses,
            "includeKnowledgeContext": self.include_knowledge_context,
            "showCodeLineNumbers": self.show_code_line_numbers,
            "temperature": self.temperature,
            "responseLength": self.response_length,
            "saveChatHistory": self.save_chat_history,
            "maskKeysInExports": self.mask_keys_in_exports,
            "autoTestOnSave": self.auto_test_on_save,
        }


class UsageEvent(db.Model):
    __tablename__ = "usage_events"

    id = db.Column(db.String(64), primary_key=True, default=lambda: _new_id("evt"))
    provider_id = db.Column(db.String(64), db.ForeignKey("providers.id", ondelete="SET NULL"), nullable=True)
    model_identifier = db.Column(db.String(160), nullable=False, default="")
    conversation_id = db.Column(db.String(64), db.ForeignKey("conversations.id", ondelete="SET NULL"), nullable=True)
    request_type = db.Column(db.String(32), nullable=False, default="chat")  # 'chat' | 'test' | 'sentiment'
    request_status = db.Column(db.String(24), nullable=False, default="success")  # 'success' | 'error' | 'cancelled'
    status_code = db.Column(db.Integer, nullable=False, default=200)
    latency_ms = db.Column(db.Integer, nullable=True)
    input_tokens = db.Column(db.Integer, nullable=True)
    output_tokens = db.Column(db.Integer, nullable=True)
    total_tokens = db.Column(db.Integer, nullable=True)
    error_category = db.Column(db.String(64), nullable=True)
    sentiment = db.Column(db.String(32), nullable=True)  # 'Positive' | 'Neutral' | 'Needs Review'
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=_utcnow, index=True)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "providerId": self.provider_id,
            "modelId": self.model_identifier,
            "conversationId": self.conversation_id,
            "requestType": self.request_type,
            "requestStatus": self.request_status,
            "statusCode": self.status_code,
            "latencyMs": self.latency_ms,
            "inputTokens": self.input_tokens,
            "outputTokens": self.output_tokens,
            "totalTokens": self.total_tokens,
            "errorCategory": self.error_category,
            "createdAt": self.created_at.isoformat() if self.created_at else "",
        }
