"""Phase 1 tests for BizMind AI Flask foundation.

Run locally with:
    pytest -v tests/test_phase1.py
or:
    python -m unittest tests/test_phase1.py
"""
from __future__ import annotations

import unittest

from app import create_app
from app.config import TestingConfig
from app.extensions import db
from app.models import AIModel, AIProvider, ChatMessage, Conversation, KnowledgeEntry, WorkspaceSettings
from app.security import decrypt_secret, encrypt_secret, mask_secret, validate_external_endpoint


class Phase1FoundationTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.app = create_app(TestingConfig)
        self.ctx = self.app.app_context()
        self.ctx.push()
        self.client = self.app.test_client()

    def tearDown(self) -> None:
        db.session.remove()
        db.drop_all()
        self.ctx.pop()

    def test_health_endpoint(self) -> None:
        resp = self.client.get("/api/health")
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data["status"], "ok")
        self.assertEqual(data["phase"], "phase-4.1-conversations-models")
        self.assertEqual(data["service"], "BizMind AI Backend")

    def test_database_health_and_counts(self) -> None:
        resp = self.client.get("/api/health/db")
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data["status"], "ok")
        self.assertEqual(data["database"], "sqlite")
        self.assertEqual(data["counts"]["providers"], 0)

    def test_models_crud_and_cascade(self) -> None:
        raw_key = "sk-test-secret-9988776655"
        provider = AIProvider(
            name="Test Gateway",
            type="custom-openai",
            base_url="https://api.openai.com/v1",
            api_key_encrypted=encrypt_secret(raw_key),
            api_key_preview=mask_secret(raw_key),
            default_model_id="gpt-4.1-mini",
            status="connected",
        )
        provider.set_configured_models(["gpt-4.1-mini"])
        db.session.add(provider)
        db.session.flush()

        model = AIModel(
            name="GPT-4.1 Mini",
            model_id="gpt-4.1-mini",
            provider_id=provider.id,
            category="Fast Response",
        )
        conv = Conversation(
            title="Launch Strategy",
            provider_id=provider.id,
            provider_name=provider.name,
            model_id=model.model_id,
            model_name=model.name,
        )
        db.session.add_all([model, conv])
        db.session.flush()

        msg = ChatMessage(conversation_id=conv.id, role="user", content="Draft a Q2 strategy.")
        entry = KnowledgeEntry(title="Company Profile", category="Company Profile", content="Demo profile.")
        settings = WorkspaceSettings(id=1, workspace_name="Acme Ops")
        db.session.add_all([msg, entry, settings])
        db.session.commit()

        # Serialized provider never leaks plaintext or ciphertext.
        serialized = provider.to_dict()
        self.assertNotIn("9988776655", serialized["apiKey"])
        self.assertTrue(serialized["hasApiKey"])
        self.assertEqual(decrypt_secret(provider.api_key_encrypted), raw_key)

        db_health = self.client.get("/api/health/db").get_json()
        self.assertEqual(db_health["counts"]["providers"], 1)
        self.assertEqual(db_health["counts"]["models"], 1)
        self.assertEqual(db_health["counts"]["conversations"], 1)
        self.assertEqual(db_health["counts"]["messages"], 1)
        self.assertEqual(db_health["counts"]["knowledgeEntries"], 1)

        # Deleting provider cascades its models.
        db.session.delete(provider)
        db.session.commit()
        self.assertEqual(db.session.query(AIModel).count(), 0)

    def test_endpoint_validation_blocks_local_addresses(self) -> None:
        ok_public, _ = validate_external_endpoint("https://api.openai.com/v1")
        self.assertTrue(ok_public)
        ok_local, _ = validate_external_endpoint("http://127.0.0.1:8080/v1")
        self.assertFalse(ok_local)
        ok_meta, _ = validate_external_endpoint("http://169.254.169.254/latest/meta-data/")
        self.assertFalse(ok_meta)
        ok_ftp, _ = validate_external_endpoint("ftp://example.com/api")
        self.assertFalse(ok_ftp)

    def test_unknown_api_route_returns_json_404(self) -> None:
        resp = self.client.get("/api/does-not-exist")
        self.assertEqual(resp.status_code, 404)
        self.assertIn("error", resp.get_json())


if __name__ == "__main__":
    unittest.main()
