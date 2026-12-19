"""Phase 3 tests for BizMind AI real AI Playground, conversations, streaming, usage, and security.

All upstream provider SDK/HTTP calls are mocked — no real paid API calls are made.

Run locally with:
    pytest -v tests/test_phase3_chat.py
or:
    python -m unittest tests/test_phase3_chat.py
"""
from __future__ import annotations

import json
import sys
import types
import unittest
from unittest.mock import patch

from app import create_app
from app.config import TestingConfig
from app.extensions import db
from app.models import AIProvider, ChatMessage, Conversation, UsageEvent
from app.security import encrypt_secret
from app.services.chat_service import (
    acquire_generation_lock,
    build_context_messages,
    generate_conversation_title,
    release_generation_lock,
)
from app.services.provider_adapters import ChatCompletionResult, StreamChunk, TokenUsage


def _parse_sse(raw_bytes: bytes) -> list[tuple[str, dict]]:
    text = raw_bytes.decode("utf-8")
    events: list[tuple[str, dict]] = []
    for block in text.strip().split("\n\n"):
        if not block.strip():
            continue
        event_name = "message"
        data_raw = ""
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line[len("event:") :].strip()
            elif line.startswith("data:"):
                data_raw = line[len("data:") :].strip()
        if data_raw:
            events.append((event_name, json.loads(data_raw)))
    return events


class _FakeHttpResponse:
    def __init__(self, status_code: int, body=None, headers=None, lines=None, bad_json: bool = False):
        self.status_code = status_code
        self._body = body
        self.headers = headers or {"Content-Type": "application/json"}
        self._lines = lines or []
        self._bad_json = bad_json
        self.closed = False

    def json(self):
        if self._bad_json:
            raise ValueError("Invalid JSON")
        return self._body

    def iter_lines(self, decode_unicode: bool = True):
        for line in self._lines:
            yield line

    def close(self):
        self.closed = True


class Phase3ChatTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.app = create_app(TestingConfig)
        self.ctx = self.app.app_context()
        self.ctx.push()
        self.client = self.app.test_client()
        self.enc_key = self.app.config["ENCRYPTION_KEY"]

    def tearDown(self) -> None:
        db.session.remove()
        db.drop_all()
        self.ctx.pop()

    def _create_provider(
        self,
        *,
        name: str = "OpenAI Prod",
        provider_type: str = "openai",
        api_format: str = "openai-compatible",
        base_url: str = "https://api.openai.com/v1",
        api_key: str = "sk-phase3-secret-key-9999",
        default_model: str = "gpt-4.1-mini",
        models: list[str] | None = None,
        status: str = "connected",
    ) -> AIProvider:
        enc = encrypt_secret(api_key, self.enc_key) if api_key else ""
        prov = AIProvider(
            name=name,
            type=provider_type,
            api_format=api_format,
            base_url=base_url,
            api_key_encrypted=enc,
            api_key_preview="sk-p••••9999" if api_key else "Not configured",
            default_model_id=default_model,
            status=status,
            is_custom=(provider_type == "custom-openai"),
        )
        prov.set_configured_models(models or [default_model])
        db.session.add(prov)
        db.session.commit()
        return prov

    # --- Group A: Chat API ---

    def test_gemini_chat_send_via_mocked_sdk(self) -> None:
        prov = self._create_provider(
            name="Gemini Native",
            provider_type="google-gemini",
            api_format="gemini-native",
            base_url="https://generativelanguage.googleapis.com",
            api_key="AIzaSyMockedKey12345678",
            default_model="gemini-2.5-flash",
            models=["gemini-2.5-flash"],
        )

        class _FakeUsage:
            prompt_token_count = 14
            candidates_token_count = 26
            total_token_count = 40

        class _FakeResponse:
            text = "Quarterly EBITDA increased by 8.2%."
            usage_metadata = _FakeUsage()

        class _FakeModels:
            def generate_content(self, **kwargs):
                return _FakeResponse()

        class _FakeClient:
            def __init__(self, api_key, http_options=None):
                self.models = _FakeModels()

        fake_genai = types.ModuleType("google.genai")
        fake_genai.Client = _FakeClient
        fake_types = types.ModuleType("google.genai.types")
        fake_types.HttpOptions = lambda **kw: kw
        fake_types.GenerateContentConfig = lambda **kw: kw
        fake_types.Part = types.SimpleNamespace(from_text=lambda text: {"text": text})
        fake_types.Content = lambda role, parts: {"role": role, "parts": parts}
        fake_genai.types = fake_types
        fake_google = types.ModuleType("google")
        fake_google.genai = fake_genai

        with (
            patch.dict(
                sys.modules,
                {"google": fake_google, "google.genai": fake_genai, "google.genai.types": fake_types},
            ),
            patch("app.services.provider_adapters.validate_external_endpoint", return_value=(True, "")),
        ):
            resp = self.client.post(
                "/api/chat/send",
                json={
                    "providerId": prov.id,
                    "modelId": "gemini-2.5-flash",
                    "message": "Summarize Q2 EBITDA performance.",
                },
            )

        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data["assistantMessage"]["content"], "Quarterly EBITDA increased by 8.2%.")
        self.assertEqual(data["usage"], {"inputTokens": 14, "outputTokens": 26, "totalTokens": 40})
        self.assertEqual(data["providerId"], prov.id)
        self.assertEqual(data["modelId"], "gemini-2.5-flash")
        self.assertNotIn("AIzaSyMockedKey12345678", json.dumps(data))
        self.assertEqual(db.session.query(Conversation).count(), 1)
        self.assertEqual(db.session.query(ChatMessage).count(), 2)

    def test_openai_compatible_chat_and_custom_endpoint(self) -> None:
        prov = self._create_provider(
            name="Private Gateway",
            provider_type="custom-openai",
            base_url="https://gateway.example.com/v1",
            api_key="gw-secret-key-887766",
            default_model="llama-3.3-70b",
            models=["llama-3.3-70b"],
        )
        fake_resp = _FakeHttpResponse(
            200,
            body={
                "choices": [{"message": {"content": "Custom gateway online."}}],
                "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15},
            },
        )
        with patch("app.services.provider_adapters.safe_http_request", return_value=fake_resp) as mock_req:
            resp = self.client.post(
                "/api/chat/send",
                json={
                    "providerId": prov.id,
                    "modelId": "llama-3.3-70b",
                    "message": "Confirm readiness.",
                },
            )

        self.assertEqual(resp.status_code, 200)
        called_url = mock_req.call_args[0][1]
        self.assertEqual(called_url, "https://gateway.example.com/v1/chat/completions")
        data = resp.get_json()
        self.assertEqual(data["assistantMessage"]["content"], "Custom gateway online.")
        self.assertEqual(data["usage"]["totalTokens"], 15)
        self.assertNotIn("gw-secret-key-887766", json.dumps(data))

    def test_upstream_error_classifications(self) -> None:
        prov = self._create_provider(api_key="sk-err-test-secret-1111")
        cases = [
            (401, {"error": {"message": "bad key sk-err-test-secret-1111"}}, 401, "invalid_api_key"),
            (402, {"error": {"message": "insufficient credits"}}, 402, "insufficient_credits"),
            (429, {"error": {"message": "rate limit exceeded"}}, 429, "rate_limit"),
            (404, {"error": {"message": "model not found"}}, 404, "unsupported_model"),
            (503, {"error": {"message": "service unavailable"}}, 503, "provider_outage"),
        ]
        for status, body, expected_status, expected_cat in cases:
            with patch(
                "app.services.provider_adapters.safe_http_request",
                return_value=_FakeHttpResponse(status, body=body),
            ):
                resp = self.client.post(
                    "/api/chat/send",
                    json={"providerId": prov.id, "modelId": prov.default_model_id, "message": "Hi"},
                )
            self.assertEqual(resp.status_code, expected_status)
            data = resp.get_json()
            self.assertEqual(data["errorCategory"], expected_cat)
            self.assertNotIn("sk-err-test-secret-1111", json.dumps(data))

        # No phantom conversations created on failed first turns.
        self.assertEqual(db.session.query(Conversation).count(), 0)
        self.assertEqual(db.session.query(UsageEvent).filter_by(request_status="error").count(), len(cases))

    def test_malformed_json_and_timeout_errors(self) -> None:
        import requests

        prov = self._create_provider()
        with patch(
            "app.services.provider_adapters.safe_http_request",
            return_value=_FakeHttpResponse(200, bad_json=True),
        ):
            resp = self.client.post(
                "/api/chat/send",
                json={"providerId": prov.id, "modelId": prov.default_model_id, "message": "Hello"},
            )
        self.assertEqual(resp.status_code, 502)
        self.assertEqual(resp.get_json()["errorCategory"], "malformed_response")

        with patch(
            "app.services.provider_adapters.safe_http_request",
            side_effect=requests.Timeout("timed out"),
        ):
            resp = self.client.post(
                "/api/chat/send",
                json={"providerId": prov.id, "modelId": prov.default_model_id, "message": "Hello"},
            )
        self.assertEqual(resp.status_code, 504)
        self.assertEqual(resp.get_json()["errorCategory"], "timeout")

    # --- Group B: Conversations, Context & Isolation ---

    def test_conversation_crud_context_and_isolation(self) -> None:
        prov = self._create_provider(models=["gpt-4.1-mini", "gpt-4.1"])
        c1 = self.client.post(
            "/api/conversations",
            json={"title": "Alpha Thread", "providerId": prov.id, "modelId": "gpt-4.1-mini"},
        ).get_json()["conversation"]
        c2 = self.client.post(
            "/api/conversations",
            json={"title": "Beta Thread", "providerId": prov.id, "modelId": "gpt-4.1"},
        ).get_json()["conversation"]

        captured_contexts: list[list[dict[str, str]]] = []

        def _fake_send(self_adapter, **kwargs):
            captured_contexts.append(list(kwargs["messages"]))
            return ChatCompletionResult(
                ok=True,
                content=f"Reply #{len(captured_contexts)}",
                protocol="openai-compatible",
                status_code=200,
                latency_ms=42,
                usage=TokenUsage(input_tokens=5, output_tokens=3, total_tokens=8),
            )

        with patch("app.services.provider_adapters.OpenAICompatibleAdapter.send_chat", _fake_send):
            r1 = self.client.post(
                "/api/chat/send",
                json={"conversationId": c1["id"], "providerId": prov.id, "modelId": "gpt-4.1-mini", "message": "Alpha secret note"},
            )
            self.assertEqual(r1.status_code, 200)
            r2 = self.client.post(
                "/api/chat/send",
                json={"conversationId": c2["id"], "providerId": prov.id, "modelId": "gpt-4.1", "message": "Beta question"},
            )
            self.assertEqual(r2.status_code, 200)
            # Second message in Alpha sees prior Alpha turn, NEVER Beta.
            r3 = self.client.post(
                "/api/chat/send",
                json={"conversationId": c1["id"], "providerId": prov.id, "modelId": "gpt-4.1", "message": "Follow up"},
            )
            self.assertEqual(r3.status_code, 200)

        self.assertNotIn("Alpha secret note", json.dumps(captured_contexts[1]))
        self.assertEqual(len(captured_contexts[2]), 3)
        self.assertEqual(captured_contexts[2][0]["content"], "Alpha secret note")
        self.assertEqual(captured_contexts[2][1]["content"], "Reply #1")
        self.assertEqual(captured_contexts[2][2]["content"], "Follow up")

        # Rename conversation.
        renamed = self.client.patch(f"/api/conversations/{c1['id']}", json={"title": "Renamed Alpha"})
        self.assertEqual(renamed.status_code, 200)
        self.assertEqual(renamed.get_json()["conversation"]["title"], "Renamed Alpha")

        # Regenerate preserves original user message and replaces trailing assistant reply.
        with patch("app.services.provider_adapters.OpenAICompatibleAdapter.send_chat", _fake_send):
            regen = self.client.post(
                "/api/chat/regenerate",
                json={"conversationId": c1["id"], "providerId": prov.id, "modelId": "gpt-4.1"},
            )
        self.assertEqual(regen.status_code, 200)
        alpha_msgs = self.client.get(f"/api/conversations/{c1['id']}/messages").get_json()["messages"]
        self.assertEqual(len(alpha_msgs), 4)
        self.assertEqual(alpha_msgs[2]["content"], "Follow up")
        self.assertEqual(alpha_msgs[3]["content"], "Reply #4")

        # Delete cascades messages.
        deleted = self.client.delete(f"/api/conversations/{c1['id']}")
        self.assertEqual(deleted.status_code, 200)
        self.assertEqual(self.client.get(f"/api/conversations/{c1['id']}").status_code, 404)
        self.assertEqual(db.session.query(ChatMessage).filter_by(conversation_id=c1["id"]).count(), 0)
        self.assertEqual(db.session.query(ChatMessage).filter_by(conversation_id=c2["id"]).count(), 2)

    def test_context_trimming_and_title_generation(self) -> None:
        self.assertEqual(
            generate_conversation_title("  draft an executive summary for q4 board meeting please  "),
            "Draft an executive summary for q4",
        )
        conv = Conversation(title="Long Thread", provider_name="Test", model_id="m", model_name="m")
        db.session.add(conv)
        db.session.flush()
        for idx in range(10):
            db.session.add(ChatMessage(conversation_id=conv.id, role="user", content=f"msg-{idx} " + ("x" * 100)))
        db.session.commit()

        trimmed = build_context_messages(conv, incoming_message="latest prompt", max_chars=260, max_messages=5)
        self.assertEqual(trimmed[-1]["content"], "latest prompt")
        self.assertLess(len(trimmed), 11)

    # --- Group C: Streaming, Interruption, Cancel & Duplicate Prevention ---

    def test_sse_streaming_success_and_persistence(self) -> None:
        prov = self._create_provider()

        def _fake_stream(self_adapter, **kwargs):
            yield StreamChunk(kind="delta", text="Hello ")
            yield StreamChunk(kind="delta", text="world!")
            yield StreamChunk(kind="done", usage=TokenUsage(input_tokens=6, output_tokens=2, total_tokens=8), status_code=200)

        with patch("app.services.provider_adapters.OpenAICompatibleAdapter.stream_chat", _fake_stream):
            resp = self.client.post(
                "/api/chat/send",
                json={
                    "providerId": prov.id,
                    "modelId": prov.default_model_id,
                    "message": "Say hello",
                    "stream": True,
                },
            )
        self.assertEqual(resp.status_code, 200)
        self.assertIn("text/event-stream", resp.content_type)
        events = _parse_sse(resp.data)
        names = [e[0] for e in events]
        self.assertEqual(names, ["meta", "delta", "delta", "done"])
        done_payload = events[-1][1]
        self.assertEqual(done_payload["assistantMessage"]["content"], "Hello world!")
        self.assertEqual(db.session.query(ChatMessage).count(), 2)

    def test_interrupted_stream_discards_partial_message(self) -> None:
        prov = self._create_provider()

        def _broken_stream(self_adapter, **kwargs):
            yield StreamChunk(kind="delta", text="Partial incomplete...")
            yield StreamChunk(
                kind="error",
                status_code=502,
                error_message="Upstream connection dropped.",
                error_category="stream_interrupted",
            )

        with patch("app.services.provider_adapters.OpenAICompatibleAdapter.stream_chat", _broken_stream):
            resp = self.client.post(
                "/api/chat/stream",
                json={"providerId": prov.id, "modelId": prov.default_model_id, "message": "Stream test"},
            )
        events = _parse_sse(resp.data)
        self.assertEqual(events[-1][0], "error")
        self.assertEqual(events[-1][1]["errorCategory"], "stream_interrupted")
        self.assertEqual(db.session.query(ChatMessage).count(), 0)
        self.assertEqual(db.session.query(Conversation).count(), 0)

    def test_duplicate_concurrent_submission_returns_409(self) -> None:
        prov = self._create_provider()
        conv = Conversation(
            title="Active",
            provider_id=prov.id,
            provider_name=prov.name,
            model_id=prov.default_model_id,
            model_name=prov.default_model_id,
        )
        db.session.add(conv)
        db.session.commit()

        self.assertTrue(acquire_generation_lock(conv.id))
        try:
            resp = self.client.post(
                "/api/chat/send",
                json={"conversationId": conv.id, "providerId": prov.id, "modelId": prov.default_model_id, "message": "Double click"},
            )
            self.assertEqual(resp.status_code, 409)
            self.assertEqual(resp.get_json()["errorCategory"], "generation_in_progress")
        finally:
            release_generation_lock(conv.id)

    def test_non_streaming_adapter_fallback_streams_cleanly(self) -> None:
        prov = self._create_provider(
            name="Anthropic Gateway",
            provider_type="custom-openai",
            api_format="anthropic-compatible",
            base_url="https://api.anthropic.example.com/v1",
            default_model="claude-sonnet-4",
            models=["claude-sonnet-4"],
        )
        fake_resp = _FakeHttpResponse(
            200,
            body={
                "content": [{"type": "text", "text": "Non-streaming fallback works."}],
                "usage": {"input_tokens": 9, "output_tokens": 4},
            },
        )
        with patch("app.services.provider_adapters.safe_http_request", return_value=fake_resp):
            resp = self.client.post(
                "/api/chat/stream",
                json={"providerId": prov.id, "modelId": "claude-sonnet-4", "message": "Test fallback"},
            )
        events = _parse_sse(resp.data)
        self.assertEqual([e[0] for e in events], ["meta", "delta", "done"])
        self.assertFalse(events[0][1]["supportsStreaming"])
        self.assertEqual(events[-1][1]["assistantMessage"]["content"], "Non-streaming fallback works.")
        self.assertEqual(events[-1][1]["usage"], {"inputTokens": 9, "outputTokens": 4, "totalTokens": 13})

    # --- Group D: Usage Tracking ---

    def test_missing_provider_usage_stored_as_null(self) -> None:
        prov = self._create_provider()
        fake_resp = _FakeHttpResponse(
            200,
            body={"choices": [{"message": {"content": "No usage block returned."}}]},
        )
        with patch("app.services.provider_adapters.safe_http_request", return_value=fake_resp):
            resp = self.client.post(
                "/api/chat/send",
                json={"providerId": prov.id, "modelId": prov.default_model_id, "message": "Hello"},
            )
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertIsNone(data["usage"])
        self.assertIsNone(data["assistantMessage"]["usage"])
        evt = db.session.query(UsageEvent).order_by(UsageEvent.created_at.desc()).first()
        self.assertIsNotNone(evt)
        self.assertIsNone(evt.input_tokens)
        self.assertIsNone(evt.output_tokens)
        self.assertIsNone(evt.total_tokens)
        self.assertIsNotNone(evt.latency_ms)

    # --- Group E: Security & Validation ---

    def test_rejects_unconfigured_provider_and_mismatched_model(self) -> None:
        no_key = self._create_provider(name="Empty Key", api_key="")
        resp = self.client.post(
            "/api/chat/send",
            json={"providerId": no_key.id, "modelId": no_key.default_model_id, "message": "Test"},
        )
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(resp.get_json()["errorCategory"], "invalid_api_key")

        prov = self._create_provider(models=["gpt-4.1-mini"])
        bad_model = self.client.post(
            "/api/chat/send",
            json={"providerId": prov.id, "modelId": "unconfigured-model-xyz", "message": "Test"},
        )
        self.assertEqual(bad_model.status_code, 400)
        self.assertEqual(bad_model.get_json()["errorCategory"], "unsupported_model")

        no_provider = self.client.post("/api/chat/send", json={"message": "No provider"})
        self.assertEqual(no_provider.status_code, 400)
        self.assertEqual(no_provider.get_json()["errorCategory"], "missing_provider")


if __name__ == "__main__":
    unittest.main()
