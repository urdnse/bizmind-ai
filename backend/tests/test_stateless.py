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

    def test_discover_models_success_multiple_models(self) -> None:
        from datetime import datetime, timezone
        from app.services.provider_adapters import DiscoveredModel, DiscoveryResult

        class _FakeDiscoveryAdapter:
            def list_models(self, **kwargs):
                return DiscoveryResult(
                    ok=True,
                    supported=True,
                    models=[
                        DiscoveredModel(model_id="gpt-4.1", display_name="GPT-4.1"),
                        DiscoveredModel(model_id="gpt-4.1-mini", display_name="GPT-4.1 Mini"),
                    ],
                    status_code=200,
                    message="Discovered 2 model(s).",
                    checked_at=datetime.now(timezone.utc),
                )

        with patch("app.services.provider_service.get_provider_adapter", return_value=_FakeDiscoveryAdapter()):
            resp = self.client.post(
                "/api/models/discover",
                json={
                    "provider": {
                        "type": "openai",
                        "apiFormat": "openai-compatible",
                        "baseUrl": "https://api.openai.com/v1",
                        "apiKey": "sk-synthetic-discover-1234",
                    }
                },
            )
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertTrue(data["ok"])
        self.assertEqual([m["modelId"] for m in data["models"]], ["gpt-4.1", "gpt-4.1-mini"])
        self.assertNotIn("sk-synthetic-discover-1234", resp.get_data(as_text=True))

    def test_discover_models_empty_list(self) -> None:
        from datetime import datetime, timezone
        from app.services.provider_adapters import DiscoveryResult

        class _EmptyAdapter:
            def list_models(self, **kwargs):
                return DiscoveryResult(
                    ok=True,
                    supported=True,
                    models=[],
                    status_code=200,
                    message="No models returned.",
                    checked_at=datetime.now(timezone.utc),
                )

        with patch("app.services.provider_service.get_provider_adapter", return_value=_EmptyAdapter()):
            resp = self.client.post(
                "/api/models/discover",
                json={
                    "provider": {
                        "type": "custom-openai",
                        "apiFormat": "openai-compatible",
                        "baseUrl": "https://api.example.com/v1",
                        "apiKey": "sk-synthetic-empty-1234",
                    }
                },
            )
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertTrue(data["ok"])
        self.assertEqual(data["models"], [])

    def test_discover_models_invalid_key_redacted_and_malformed_response(self) -> None:
        class _FakeResponse:
            def __init__(self, status_code: int, payload, headers=None):
                self.status_code = status_code
                self._payload = payload
                self.headers = headers or {}

            def json(self):
                if isinstance(self._payload, Exception):
                    raise self._payload
                return self._payload

        class _FakeHttpClient:
            def __init__(self, resp):
                self._resp = resp

            def request(self, **_kwargs):
                return self._resp

        from app.services.provider_adapters import OpenAICompatibleAdapter

        adapter = OpenAICompatibleAdapter(provider_type="custom-openai")
        self.assertEqual(adapter._models_endpoint("https://api.example.com/v1"), "https://api.example.com/v1/models")
        self.assertEqual(adapter._models_endpoint("https://api.example.com/v1/models"), "https://api.example.com/v1/models")

        with patch("app.security.socket.getaddrinfo", return_value=[(None, None, None, None, ("93.184.216.34", 443))]):
            # Invalid API key (401) with key echoed in body
            res_401 = adapter.list_models(
                base_url="https://api.example.com/v1",
                api_key="sk-synthetic-bad-key-9999",
                http_client=_FakeHttpClient(_FakeResponse(401, {"error": {"message": "Invalid sk-synthetic-bad-key-9999"}})),
            )
            self.assertFalse(res_401.ok)
            self.assertEqual(res_401.status_code, 401)
            self.assertNotIn("sk-synthetic-bad-key-9999", res_401.message)

            # Malformed JSON response
            res_bad = adapter.list_models(
                base_url="https://api.example.com/v1",
                api_key="sk-synthetic-good-key-1111",
                http_client=_FakeHttpClient(_FakeResponse(200, ValueError("bad json"))),
            )
            self.assertFalse(res_bad.ok)
            self.assertEqual(res_bad.status_code, 502)

            # Missing model array
            res_no_arr = adapter.list_models(
                base_url="https://api.example.com/v1",
                api_key="sk-synthetic-good-key-1111",
                http_client=_FakeHttpClient(_FakeResponse(200, {"not_data": 123})),
            )
            self.assertFalse(res_no_arr.ok)
            self.assertEqual(res_no_arr.status_code, 502)

    def test_discover_models_rejects_missing_key_and_ssrf_url(self) -> None:
        resp_no_key = self.client.post(
            "/api/models/discover",
            json={
                "provider": {
                    "type": "openai",
                    "apiFormat": "openai-compatible",
                    "baseUrl": "https://api.openai.com/v1",
                    "apiKey": "",
                }
            },
        )
        self.assertEqual(resp_no_key.status_code, 400)

        resp_ssrf = self.client.post(
            "/api/models/discover",
            json={
                "provider": {
                    "type": "custom-openai",
                    "apiFormat": "openai-compatible",
                    "baseUrl": "http://127.0.0.1:8080/v1",
                    "apiKey": "sk-synthetic-ssrf-1234",
                }
            },
        )
        self.assertEqual(resp_ssrf.status_code, 400)


if __name__ == "__main__":
    unittest.main()
