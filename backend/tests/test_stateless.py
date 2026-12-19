"""Unit tests for the stateless, database-free BizMind AI Flask backend."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import create_app
from app.config import TestingConfig
from app.security import redact_secrets, validate_external_endpoint
from app.services.provider_adapters import ChatCompletionResult, StreamChunk, TokenUsage


class _FakeAdapter:
    protocol_name = "openai-compatible"
    supports_streaming = True

    def __init__(self, *, reply: str = "Hello from fake adapter", error: str | None = None):
        self.reply = reply
        self.error = error
        self.last_api_key = ""
        self.last_messages = []

    def send_chat(self, **kwargs):
        self.last_api_key = kwargs.get("api_key", "")
        self.last_messages = kwargs.get("messages", [])
        if self.error:
            return ChatCompletionResult(
                ok=False,
                content="",
                protocol=self.protocol_name,
                status_code=401,
                latency_ms=10,
                error_message=self.error,
                error_category="invalid_api_key",
            )
        return ChatCompletionResult(
            ok=True,
            content=self.reply,
            protocol=self.protocol_name,
            status_code=200,
            latency_ms=15,
            usage=TokenUsage(input_tokens=10, output_tokens=5, total_tokens=15),
        )

    def stream_chat(self, **kwargs):
        self.last_api_key = kwargs.get("api_key", "")
        self.last_messages = kwargs.get("messages", [])
        if self.error:
            yield StreamChunk(
                kind="error",
                status_code=401,
                error_message=self.error,
                error_category="invalid_api_key",
            )
            return
        yield StreamChunk(kind="delta", text="Hello ")
        yield StreamChunk(kind="delta", text="stream!")
        yield StreamChunk(
            kind="done",
            usage=TokenUsage(input_tokens=8, output_tokens=2, total_tokens=10),
            status_code=200,
        )


class StatelessBackendTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.app = create_app(TestingConfig)
        self.client = self.app.test_client()

    def test_no_sqlalchemy_or_sqlite_imports(self) -> None:
        self.assertNotIn("sqlalchemy", sys.modules)
        self.assertNotIn("flask_sqlalchemy", sys.modules)

    def test_health_endpoint_stateless(self) -> None:
        resp = self.client.get("/api/health")
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data["status"], "ok")
        self.assertEqual(data["architecture"], "stateless-vercel-flask")
        self.assertIsNone(data["database"])
        self.assertEqual(data["storage"], "browser-sessionStorage")
        self.assertFalse(data["builtInFreeAI"]["available"])
        self.assertEqual(resp.headers.get("X-Content-Type-Options"), "nosniff")
        self.assertEqual(resp.headers.get("Cache-Control"), "no-store")

    def test_old_db_health_route_removed(self) -> None:
        resp = self.client.get("/api/health/db")
        self.assertEqual(resp.status_code, 404)

    def test_public_config_never_exposes_api_key(self) -> None:
        self.app.config["BIZMIND_FREE_AI_PROVIDER"] = "openai"
        self.app.config["BIZMIND_FREE_AI_MODEL"] = "gpt-4.1-mini"
        self.app.config["BIZMIND_FREE_AI_API_KEY"] = "sk-synthetic-platform-key-9999"
        resp = self.client.get("/api/config/public")
        self.assertEqual(resp.status_code, 200)
        text = resp.get_data(as_text=True)
        self.assertNotIn("sk-synthetic-platform-key-9999", text)
        data = resp.get_json()
        self.assertTrue(data["builtInFreeAI"]["available"])
        self.assertEqual(data["builtInFreeAI"]["provider"], "openai")
        self.assertEqual(data["builtInFreeAI"]["model"], "gpt-4.1-mini")

    def test_builtin_free_ai_unavailable_when_unconfigured(self) -> None:
        resp = self.client.post(
            "/api/chat/send",
            json={"useBuiltInFreeAI": True, "message": "Hello"},
        )
        self.assertEqual(resp.status_code, 503)
        data = resp.get_json()
        self.assertEqual(data["errorCategory"], "free_ai_unavailable")

    def test_byok_stateless_chat_and_secret_redaction(self) -> None:
        fake = _FakeAdapter(error="Bad key sk-synthetic-user-key-123456 rejected")
        with patch("app.services.chat_service.get_provider_adapter", return_value=fake):
            resp = self.client.post(
                "/api/chat/send",
                json={
                    "provider": {
                        "name": "Test OpenAI",
                        "type": "openai",
                        "apiFormat": "openai-compatible",
                        "baseUrl": "https://api.openai.com/v1",
                        "apiKey": "sk-synthetic-user-key-123456",
                    },
                    "modelId": "gpt-4.1-mini",
                    "message": "Hello world",
                },
            )
        self.assertEqual(resp.status_code, 401)
        body_text = resp.get_data(as_text=True)
        self.assertNotIn("sk-synthetic-user-key-123456", body_text)
        self.assertIn("[REDACTED]", body_text)

    def test_byok_stateless_conversation_and_regenerate(self) -> None:
        fake = _FakeAdapter(reply="Fresh answer")
        with patch("app.services.chat_service.get_provider_adapter", return_value=fake):
            resp = self.client.post(
                "/api/chat/regenerate",
                json={
                    "provider": {
                        "name": "Test OpenAI",
                        "type": "openai",
                        "apiFormat": "openai-compatible",
                        "baseUrl": "https://api.openai.com/v1",
                        "apiKey": "sk-synthetic-user-key-654321",
                    },
                    "modelId": "gpt-4.1-mini",
                    "messages": [
                        {"role": "user", "content": "Give me a business plan"},
                        {"role": "assistant", "content": "Old reply"},
                    ],
                },
            )
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data["content"], "Fresh answer")
        self.assertEqual(len(fake.last_messages), 1)
        self.assertEqual(fake.last_messages[0]["content"], "Give me a business plan")

    def test_sse_streaming_endpoint(self) -> None:
        fake = _FakeAdapter()
        with patch("app.services.chat_service.get_provider_adapter", return_value=fake):
            resp = self.client.post(
                "/api/chat/stream",
                json={
                    "provider": {
                        "name": "Test OpenAI",
                        "type": "openai",
                        "apiFormat": "openai-compatible",
                        "baseUrl": "https://api.openai.com/v1",
                        "apiKey": "sk-synthetic-stream-key-1234",
                    },
                    "modelId": "gpt-4.1-mini",
                    "message": "Stream test",
                },
            )
        self.assertEqual(resp.status_code, 200)
        self.assertIn("text/event-stream", resp.content_type)
        raw = resp.get_data(as_text=True)
        self.assertIn("event: meta", raw)
        self.assertIn("event: delta", raw)
        self.assertIn("event: done", raw)
        self.assertIn("Hello stream!", raw)

    def test_ssrf_protection_blocks_internal_urls(self) -> None:
        for bad_url in (
            "http://127.0.0.1:8000/v1",
            "http://localhost:11434/v1",
            "http://169.254.169.254/latest/meta-data",
            "https://metadata.google.internal/computeMetadata/v1/",
            "ftp://api.openai.com/v1",
        ):
            ok, _err = validate_external_endpoint(bad_url, resolve_dns=False)
            self.assertFalse(ok, f"Expected SSRF check to block {bad_url}")

    def test_knowledge_search_stateless(self) -> None:
        resp = self.client.post(
            "/api/knowledge/search",
            json={
                "query": "rotation policy",
                "chunks": [
                    {"id": "c1", "entryId": "e1", "title": "API Key Policy", "category": "Policies", "text": "Rotate keys every 90 days."},
                    {"id": "c2", "entryId": "e2", "title": "Pricing", "category": "Services", "text": "Annual plan includes 15% discount."},
                ],
                "topK": 2,
            },
        )
        self.assertEqual(resp.status_code, 200)
        matches = resp.get_json()["matches"]
        self.assertEqual(len(matches), 1)
        self.assertEqual(matches[0]["id"], "c1")

    def test_redact_secrets_strips_bearer_and_keys(self) -> None:
        redacted = redact_secrets(
            "Error using Authorization: Bearer mySecretToken999 and key sk-synth-1234",
            ["sk-synth-1234"],
        )
        self.assertNotIn("mySecretToken999", redacted)
        self.assertNotIn("sk-synth-1234", redacted)


if __name__ == "__main__":
    unittest.main()
