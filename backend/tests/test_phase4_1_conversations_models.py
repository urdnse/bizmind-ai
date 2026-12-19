"""Phase 4.1 tests for Conversations Management and Model Library.

All upstream provider SDK/HTTP calls are mocked — no real paid API calls are made.

Run locally with:
    pytest -v tests/test_phase4_1_conversations_models.py
"""
from __future__ import annotations

import json
import sys
import types
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from app import create_app
from app.config import TestingConfig
from app.extensions import db
from app.models import AIModel, AIProvider, ChatMessage, Conversation
from app.security import encrypt_secret


class _FakeHttpResponse:
    def __init__(self, status_code: int, body=None):
        self.status_code = status_code
        self._body = body

    def json(self):
        return self._body


class Phase41ConversationsModelsTestCase(unittest.TestCase):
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
        name: str = "OpenAI",
        provider_type: str = "openai",
        api_format: str = "openai-compatible",
        base_url: str = "https://api.openai.com/v1",
        api_key: str = "sk-phase41-secret-9999",
        default_model: str = "gpt-4.1-mini",
        models: list[str] | None = None,
    ) -> AIProvider:
        prov = AIProvider(
            name=name,
            type=provider_type,
            api_format=api_format,
            base_url=base_url,
            api_key_encrypted=encrypt_secret(api_key, self.enc_key) if api_key else "",
            api_key_preview="sk-p••••9999" if api_key else "Not configured",
            default_model_id=default_model,
            status="connected",
            is_custom=(provider_type == "custom-openai"),
        )
        prov.set_configured_models(models or [default_model])
        db.session.add(prov)
        db.session.commit()
        return prov

    # --- Module 1: Conversations Management ---

    def test_conversations_search_message_content_filters_sort_and_pagination(self) -> None:
        p1 = self._create_provider(name="Provider One", default_model="model-a")
        p2 = self._create_provider(name="Provider Two", default_model="model-b", base_url="https://api.groq.com/openai/v1")

        now = datetime.now(timezone.utc)
        c1 = Conversation(
            title="Board Prep",
            provider_id=p1.id,
            provider_name=p1.name,
            model_id="model-a",
            model_name="model-a",
            preview="Summary",
            created_at=now - timedelta(days=5),
            updated_at=now - timedelta(days=5),
        )
        c2 = Conversation(
            title="Sales Playbook",
            provider_id=p2.id,
            provider_name=p2.name,
            model_id="model-b",
            model_name="model-b",
            preview="Pipeline",
            created_at=now - timedelta(days=2),
            updated_at=now - timedelta(days=2),
        )
        c3 = Conversation(
            title="Pricing Review",
            provider_id=p1.id,
            provider_name=p1.name,
            model_id="model-a",
            model_name="model-a",
            preview="Tiers",
            created_at=now - timedelta(hours=1),
            updated_at=now - timedelta(hours=1),
        )
        db.session.add_all([c1, c2, c3])
        db.session.flush()

        db.session.add_all(
            [
                ChatMessage(conversation_id=c1.id, role="user", content="Confidential revenue forecast 100%"),
                ChatMessage(conversation_id=c2.id, role="user", content="Outbound enterprise cadence"),
                ChatMessage(conversation_id=c3.id, role="user", content="Annual discount approval"),
            ]
        )
        db.session.commit()

        # Search inside message content without returning other conversations.
        search_res = self.client.get("/api/conversations?q=forecast")
        self.assertEqual(search_res.status_code, 200)
        data = search_res.get_json()
        self.assertEqual([c["id"] for c in data["conversations"]], [c1.id])
        self.assertNotIn("messages", data["conversations"][0])

        # SQL LIKE wildcard safety ('%' treated literally, not wildcard match-all).
        pct_res = self.client.get("/api/conversations?q=100%25")
        self.assertEqual(len(pct_res.get_json()["conversations"]), 1)

        # Provider + model filters.
        p2_res = self.client.get(f"/api/conversations?providerId={p2.id}&modelId=model-b")
        self.assertEqual([c["id"] for c in p2_res.get_json()["conversations"]], [c2.id])

        # Date range filter (last 3 days).
        date_from = (now - timedelta(days=3)).strftime("%Y-%m-%d")
        date_res = self.client.get(f"/api/conversations?dateFrom={date_from}")
        self.assertEqual([c["id"] for c in date_res.get_json()["conversations"]], [c3.id, c2.id])

        # Sort oldest.
        old_res = self.client.get("/api/conversations?sort=oldest")
        self.assertEqual([c["id"] for c in old_res.get_json()["conversations"]], [c1.id, c2.id, c3.id])

        # Pagination.
        page_res = self.client.get("/api/conversations?page=1&pageSize=2")
        page_data = page_res.get_json()
        self.assertEqual(len(page_data["conversations"]), 2)
        self.assertEqual(page_data["pagination"]["total"], 3)
        self.assertEqual(page_data["pagination"]["totalPages"], 2)

        # Invalid date returns 400 cleanly.
        bad_date = self.client.get("/api/conversations?dateFrom=not-a-date")
        self.assertEqual(bad_date.status_code, 400)

    def test_conversation_rename_delete_and_isolation(self) -> None:
        prov = self._create_provider()
        c1 = self.client.post("/api/conversations", json={"title": "Thread A", "providerId": prov.id}).get_json()["conversation"]
        c2 = self.client.post("/api/conversations", json={"title": "Thread B", "providerId": prov.id}).get_json()["conversation"]

        db.session.add_all(
            [
                ChatMessage(conversation_id=c1["id"], role="user", content="Secret A"),
                ChatMessage(conversation_id=c2["id"], role="user", content="Secret B"),
            ]
        )
        db.session.commit()

        msgs_a = self.client.get(f"/api/conversations/{c1['id']}/messages").get_json()["messages"]
        self.assertEqual([m["content"] for m in msgs_a], ["Secret A"])

        renamed = self.client.patch(f"/api/conversations/{c1['id']}", json={"title": "Renamed A"})
        self.assertEqual(renamed.status_code, 200)
        self.assertEqual(renamed.get_json()["conversation"]["title"], "Renamed A")

        deleted = self.client.delete(f"/api/conversations/{c1['id']}")
        self.assertEqual(deleted.status_code, 200)
        self.assertEqual(db.session.query(ChatMessage).filter_by(conversation_id=c1["id"]).count(), 0)
        self.assertEqual(db.session.query(ChatMessage).filter_by(conversation_id=c2["id"]).count(), 1)

    # --- Module 2: Model Library ---

    def test_model_discovery_sync_openai_and_gemini(self) -> None:
        openai_prov = self._create_provider(
            name="OpenRouter Mock",
            provider_type="openrouter",
            base_url="https://openrouter.ai/api/v1",
            default_model="gpt-4.1-mini",
        )
        fake_models_resp = _FakeHttpResponse(
            200,
            body={
                "data": [
                    {
                        "id": "openai/gpt-4.1-mini",
                        "name": "GPT-4.1 Mini",
                        "description": "Fast model",
                        "context_length": 128000,
                        "architecture": {"input_modalities": ["text", "image"], "output_modalities": ["text"]},
                        "pricing": {"prompt": "0.0000004", "completion": "0.0000016"},
                    }
                ]
            },
        )
        with patch("app.services.provider_adapters.safe_http_request", return_value=fake_models_resp):
            sync_res = self.client.post("/api/models/sync", json={"providerId": openai_prov.id})

        self.assertEqual(sync_res.status_code, 200)
        payload = sync_res.get_json()
        self.assertEqual(payload["summary"]["totalAdded"], 1)

        listed = self.client.get(f"/api/providers/{openai_prov.id}/models").get_json()["models"]
        self.assertEqual(len(listed), 1)
        m = listed[0]
        self.assertEqual(m["modelId"], "openai/gpt-4.1-mini")
        self.assertEqual(m["contextWindowTokens"], 128000)
        self.assertEqual(m["inputPricePer1M"], 0.4)
        self.assertEqual(m["outputPricePer1M"], 1.6)
        self.assertIn("vision", m["capabilities"])
        self.assertIn("text_generation", m["capabilities"])
        # Catalog listing must NOT falsely claim verified API key access.
        self.assertEqual(m["catalogStatus"], "discovered")
        self.assertEqual(m["accessStatus"], "unverified")

        # Gemini discovery via mocked google-genai SDK.
        gem_prov = self._create_provider(
            name="Gemini Mock",
            provider_type="google-gemini",
            api_format="gemini-native",
            base_url="https://generativelanguage.googleapis.com",
            default_model="gemini-2.5-flash",
        )

        class _FakeGemModel:
            name = "models/gemini-2.5-flash"
            display_name = "Gemini 2.5 Flash"
            description = "Multimodal model"
            input_token_limit = 1048576
            supported_actions = ["generateContent", "streamGenerateContent"]

        class _FakeGemModels:
            def list(self):
                return [_FakeGemModel()]

        class _FakeGemClient:
            def __init__(self, api_key, http_options=None):
                self.models = _FakeGemModels()

        fake_genai = types.ModuleType("google.genai")
        fake_genai.Client = _FakeGemClient
        fake_types = types.ModuleType("google.genai.types")
        fake_types.HttpOptions = lambda **kw: kw
        fake_genai.types = fake_types
        fake_google = types.ModuleType("google")
        fake_google.genai = fake_genai

        with (
            patch.dict(sys.modules, {"google": fake_google, "google.genai": fake_genai, "google.genai.types": fake_types}),
            patch("app.services.provider_adapters.validate_external_endpoint", return_value=(True, "")),
        ):
            gem_sync = self.client.post("/api/models/sync", json={"providerId": gem_prov.id})
        self.assertEqual(gem_sync.status_code, 200)
        self.assertEqual(gem_sync.get_json()["summary"]["totalAdded"], 1)

    def test_unsupported_discovery_graceful_and_manual_model_crud(self) -> None:
        custom_prov = self._create_provider(
            name="Private Gateway",
            provider_type="custom-openai",
            base_url="https://gateway.example.com/v1",
            default_model="my-internal-llm",
        )

        # Endpoint returns 404 on /models -> supported=False cleanly.
        with patch(
            "app.services.provider_adapters.safe_http_request",
            return_value=_FakeHttpResponse(404, body={"error": {"message": "not found"}}),
        ):
            sync_res = self.client.post("/api/models/sync", json={"providerId": custom_prov.id}).get_json()
        self.assertFalse(sync_res["results"][0]["ok"])
        self.assertFalse(sync_res["results"][0]["supported"])

        # Manual model registration.
        create_res = self.client.post(
            "/api/models",
            json={
                "providerId": custom_prov.id,
                "modelId": "custom-reasoner-v1",
                "name": "Custom Reasoner V1",
                "category": "Reasoning",
                "contextWindowTokens": 65536,
                "capabilities": ["text_generation", "streaming"],
                "description": "Manually registered internal reasoning endpoint.",
            },
        )
        self.assertEqual(create_res.status_code, 201)
        created = create_res.get_json()["model"]
        self.assertEqual(created["source"], "manual")
        self.assertEqual(created["accessStatus"], "unverified")
        self.assertNotIn("sk-phase41-secret-9999", json.dumps(created))

        # Duplicate registration rejected (409).
        dup = self.client.post(
            "/api/models",
            json={"providerId": custom_prov.id, "modelId": "custom-reasoner-v1"},
        )
        self.assertEqual(dup.status_code, 409)

        # Invalid capability rejected (400).
        bad_cap = self.client.patch(
            f"/api/models/{created['id']}",
            json={"capabilities": ["telepathy"]},
        )
        self.assertEqual(bad_cap.status_code, 400)

        # Update metadata and default status.
        patched = self.client.patch(
            f"/api/models/{created['id']}",
            json={"name": "Custom Reasoner Pro", "inputPricePer1M": 1.25, "isDefault": True},
        )
        self.assertEqual(patched.status_code, 200)
        self.assertTrue(patched.get_json()["model"]["isDefault"])
        self.assertEqual(patched.get_json()["model"]["inputPricePer1M"], 1.25)

        # Delete removes model and updates provider configuredModels.
        del_res = self.client.delete(f"/api/models/{created['id']}")
        self.assertEqual(del_res.status_code, 200)
        self.assertEqual(self.client.get(f"/api/models/{created['id']}").status_code, 404)
        db.session.refresh(custom_prov)
        self.assertNotIn("custom-reasoner-v1", custom_prov.get_configured_models())

    def test_provider_test_marks_verified_access_distinct_from_catalog(self) -> None:
        prov = self._create_provider(default_model="gpt-4.1-mini")
        model = AIModel(
            name="GPT-4.1 Mini",
            model_id="gpt-4.1-mini",
            provider_id=prov.id,
            catalog_status="discovered",
            access_status="unverified",
            availability="Limited",
        )
        db.session.add(model)
        db.session.commit()

        # Successful /models check containing model ID marks verified access.
        with patch(
            "app.services.provider_adapters.safe_http_request",
            return_value=_FakeHttpResponse(200, body={"data": [{"id": "gpt-4.1-mini"}]}),
        ):
            res = self.client.post("/api/providers/test", json={"providerId": prov.id})
        self.assertEqual(res.status_code, 200)
        db.session.refresh(model)
        self.assertEqual(model.access_status, "verified")
        self.assertEqual(model.availability, "Available")

        # 403 marks access denied.
        with patch(
            "app.services.provider_adapters.safe_http_request",
            return_value=_FakeHttpResponse(403, body={"error": {"message": "forbidden"}}),
        ):
            self.client.post("/api/providers/test", json={"providerId": prov.id})
        db.session.refresh(model)
        self.assertEqual(model.access_status, "denied")


if __name__ == "__main__":
    unittest.main()
