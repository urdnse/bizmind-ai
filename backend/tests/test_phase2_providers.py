"""Phase 2 automated test suite for BizMind AI Provider Management.

No real API keys or live internet access are required. DNS resolution,
HTTP calls, and Google GenAI SDK calls are mocked cleanly.

Run locally with:
    pytest -v tests/test_phase2_providers.py
or:
    python -m unittest tests/test_phase2_providers.py
"""
from __future__ import annotations

import json
import sys
import types
import unittest
from unittest.mock import MagicMock, patch

import requests

from app import create_app
from app.config import TestingConfig
from app.extensions import db
from app.models import AIModel, AIProvider, UsageEvent, WorkspaceSettings
from app.security import (
    EndpointValidationError,
    decrypt_secret,
    encrypt_secret,
    is_masked_secret,
    mask_secret,
    redact_headers_for_display,
    safe_http_request,
    validate_custom_headers,
    validate_external_endpoint,
)


def _mock_public_dns(*_args, **_kwargs):
    """Simulate DNS resolving to a public global IP address."""
    return [(2, 1, 6, "", ("93.184.216.34", 443))]


def _mock_private_dns(*_args, **_kwargs):
    """Simulate DNS rebinding/resolving to a private RFC1918 address."""
    return [(2, 1, 6, "", ("10.0.0.15", 443))]


def _make_response(status_code: int, json_data: dict | None = None, headers: dict | None = None):
    resp = MagicMock()
    resp.status_code = status_code
    resp.headers = headers or {}
    if json_data is not None:
        resp.json.return_value = json_data
    else:
        resp.json.side_effect = ValueError("No JSON body")
    return resp


class Phase2ProvidersTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.app = create_app(TestingConfig)
        self.app.config["ENCRYPTION_KEY"] = "test-phase2-encryption-secret-key"
        self.ctx = self.app.app_context()
        self.ctx.push()
        self.client = self.app.test_client()

    def tearDown(self) -> None:
        db.session.remove()
        db.drop_all()
        self.ctx.pop()

    # ── Credential encryption & masking ──────────────────────────

    def test_encryption_at_rest_and_masking_in_responses(self) -> None:
        raw_key = "sk-live-secret-abcdef123456"
        with patch("app.security.socket.getaddrinfo", side_effect=_mock_public_dns):
            resp = self.client.post(
                "/api/providers",
                json={
                    "name": "OpenAI Primary",
                    "type": "openai",
                    "apiFormat": "openai-compatible",
                    "baseUrl": "https://api.openai.com/v1",
                    "apiKey": raw_key,
                    "defaultModelId": "gpt-4.1-mini",
                    "customHeaders": '{"X-Workspace": "ops", "X-Api-Key": "nested-secret-9999"}',
                },
            )

        self.assertEqual(resp.status_code, 201)
        body = resp.get_json()
        provider_dto = body["provider"]
        provider_id = provider_dto["id"]

        # Plaintext key and sensitive custom header never appear in API responses.
        serialized_json = json.dumps(body)
        self.assertNotIn(raw_key, serialized_json)
        self.assertNotIn("nested-secret-9999", serialized_json)
        self.assertTrue(provider_dto["hasApiKey"])
        self.assertIn("••••", provider_dto["apiKey"])

        # Database stores ciphertext only, decryptable with server ENCRYPTION_KEY.
        record = db.session.get(AIProvider, provider_id)
        self.assertIsNotNone(record)
        self.assertNotEqual(record.api_key_encrypted, raw_key)
        self.assertNotIn(raw_key, record.api_key_encrypted)
        self.assertEqual(
            decrypt_secret(record.api_key_encrypted, self.app.config["ENCRYPTION_KEY"]),
            raw_key,
        )

        # GET single and list also keep credentials masked.
        single = self.client.get(f"/api/providers/{provider_id}").get_json()
        self.assertNotIn(raw_key, json.dumps(single))
        listing = self.client.get("/api/providers").get_json()
        self.assertNotIn(raw_key, json.dumps(listing))

    def test_helper_masking_and_header_redaction(self) -> None:
        masked = mask_secret("sk-1234567890abcdef")
        self.assertTrue(is_masked_secret(masked))
        self.assertFalse(is_masked_secret("sk-1234567890abcdef"))
        redacted = json.loads(
            redact_headers_for_display(
                json.dumps({"X-Tenant": "acme", "Authorization": "Bearer supersecret1234"})
            )
            or "{}"
        )
        self.assertEqual(redacted["X-Tenant"], "acme")
        self.assertNotIn("supersecret1234", redacted["Authorization"])

    # ── Provider CRUD ────────────────────────────────────────────

    def test_provider_crud_update_preserve_rotate_and_clear_key(self) -> None:
        original_key = "gsk_original_key_11112222"
        rotated_key = "gsk_rotated_key_33334444"

        with patch("app.security.socket.getaddrinfo", side_effect=_mock_public_dns):
            create_resp = self.client.post(
                "/api/providers",
                json={
                    "name": "Groq Speed",
                    "type": "groq",
                    "apiFormat": "openai-compatible",
                    "baseUrl": "https://api.groq.com/openai/v1",
                    "apiKey": original_key,
                    "defaultModelId": "llama-3.3-70b-versatile",
                },
            )
            self.assertEqual(create_resp.status_code, 201)
            provider_id = create_resp.get_json()["provider"]["id"]

            # Update name while sending masked preview -> preserves original encrypted key.
            masked_preview = create_resp.get_json()["provider"]["apiKey"]
            edit_resp = self.client.put(
                f"/api/providers/{provider_id}",
                json={
                    "name": "Groq Fast Tier",
                    "apiKey": masked_preview,
                    "defaultModelId": "llama-3.1-8b-instant",
                },
            )
            self.assertEqual(edit_resp.status_code, 200)
            self.assertEqual(edit_resp.get_json()["provider"]["name"], "Groq Fast Tier")
            record = db.session.get(AIProvider, provider_id)
            self.assertEqual(
                decrypt_secret(record.api_key_encrypted, self.app.config["ENCRYPTION_KEY"]),
                original_key,
            )

            # Rotate encrypted API key.
            rotate_resp = self.client.put(
                f"/api/providers/{provider_id}",
                json={"apiKey": rotated_key},
            )
            self.assertEqual(rotate_resp.status_code, 200)
            record = db.session.get(AIProvider, provider_id)
            self.assertEqual(
                decrypt_secret(record.api_key_encrypted, self.app.config["ENCRYPTION_KEY"]),
                rotated_key,
            )

            # Clear API key explicitly.
            clear_resp = self.client.put(
                f"/api/providers/{provider_id}",
                json={"clearApiKey": True},
            )
            self.assertEqual(clear_resp.status_code, 200)
            self.assertFalse(clear_resp.get_json()["provider"]["hasApiKey"])
            self.assertEqual(clear_resp.get_json()["provider"]["apiKey"], "Not configured")

            # Delete provider cascades catalog models.
            self.assertGreaterEqual(db.session.query(AIModel).count(), 1)
            del_resp = self.client.delete(f"/api/providers/{provider_id}")
            self.assertEqual(del_resp.status_code, 200)
            self.assertTrue(del_resp.get_json()["deleted"])
            self.assertEqual(db.session.query(AIProvider).count(), 0)
            self.assertEqual(db.session.query(AIModel).count(), 0)

    def test_invalid_inputs_and_reserved_headers_rejected(self) -> None:
        with patch("app.security.socket.getaddrinfo", side_effect=_mock_public_dns):
            bad_key = self.client.post(
                "/api/providers",
                json={
                    "name": "Short Key",
                    "type": "openai",
                    "baseUrl": "https://api.openai.com/v1",
                    "apiKey": "123",
                    "defaultModelId": "gpt-4.1-mini",
                },
            )
            self.assertEqual(bad_key.status_code, 400)
            self.assertIn("apiKey", bad_key.get_json()["fieldErrors"])

            bad_hdr = self.client.post(
                "/api/providers",
                json={
                    "name": "Reserved Header",
                    "type": "custom-openai",
                    "baseUrl": "https://gateway.example.com/v1",
                    "apiKey": "sk-valid-length-key",
                    "defaultModelId": "custom-llm",
                    "customHeaders": '{"Host": "evil.internal"}',
                },
            )
            self.assertEqual(bad_hdr.status_code, 400)
            self.assertIn("customHeaders", bad_hdr.get_json()["fieldErrors"])

        ok_crlf, _, _ = validate_custom_headers('{"X-Test": "bad\\r\\nInjected: 1"}')
        self.assertFalse(ok_crlf)

    # ── Endpoint validation & SSRF protection ────────────────────

    def test_endpoint_validation_blocks_private_loopback_metadata_and_dns(self) -> None:
        blocked_urls = [
            "ftp://api.openai.com/v1",
            "file:///etc/passwd",
            "https://user:pass@api.openai.com/v1",
            "http://localhost:8080/v1",
            "http://127.0.0.1:5000/api",
            "http://0.0.0.0:8000/v1",
            "http://[::1]:8000/v1",
            "http://[::ffff:127.0.0.1]/v1",
            "http://10.0.0.1/v1",
            "http://172.16.0.5/v1",
            "http://192.168.1.10/v1",
            "http://169.254.169.254/latest/meta-data/",
            "http://metadata.google.internal/computeMetadata/v1/",
            "https://service.internal/v1",
            "https://printer.local/v1",
        ]
        for url in blocked_urls:
            ok, reason = validate_external_endpoint(url, resolve_dns=False)
            self.assertFalse(ok, f"Expected blocked URL: {url}")
            self.assertTrue(reason)

        # Private DNS resolution is blocked.
        with patch("app.security.socket.getaddrinfo", side_effect=_mock_private_dns):
            ok_dns, err_dns = validate_external_endpoint("https://rebind.example.com/v1", resolve_dns=True)
            self.assertFalse(ok_dns)
            self.assertIn("restricted", err_dns.lower())

        # Unresolvable DNS fails closed.
        with patch("app.security.socket.getaddrinfo", side_effect=OSError("NXDOMAIN")):
            ok_nx, _ = validate_external_endpoint("https://missing.example.invalid/v1", resolve_dns=True)
            self.assertFalse(ok_nx)

        # Reject private endpoint at API layer.
        resp = self.client.post(
            "/api/providers",
            json={
                "name": "Local Exploit",
                "type": "custom-openai",
                "baseUrl": "http://169.254.169.254/latest/meta-data/",
                "apiKey": "sk-secret-123456",
                "defaultModelId": "test-model",
            },
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("baseUrl", resp.get_json()["fieldErrors"])

    def test_redirect_to_private_target_blocked_and_no_auto_redirects(self) -> None:
        mock_http = MagicMock()
        mock_http.request.return_value = _make_response(
            302,
            headers={"Location": "http://169.254.169.254/latest/meta-data/"},
        )

        with patch("app.security.socket.getaddrinfo", side_effect=_mock_public_dns):
            with self.assertRaises(EndpointValidationError) as ctx:
                safe_http_request(
                    "GET",
                    "https://api.example.com/v1/models",
                    headers={"Authorization": "Bearer sk-test"},
                    http_client=mock_http,
                )

        self.assertIn("redirect", str(ctx.exception).lower())
        call_kwargs = mock_http.request.call_args.kwargs
        self.assertFalse(call_kwargs["allow_redirects"])
        self.assertEqual(call_kwargs["timeout"], (5.0, 15.0))

    # ── Default provider selection ───────────────────────────────

    def test_default_provider_selection_updates_workspace_settings(self) -> None:
        with patch("app.security.socket.getaddrinfo", side_effect=_mock_public_dns):
            p1 = self.client.post(
                "/api/providers",
                json={
                    "name": "OpenAI",
                    "type": "openai",
                    "baseUrl": "https://api.openai.com/v1",
                    "apiKey": "sk-openai-111111",
                    "defaultModelId": "gpt-4.1-mini",
                    "isDefault": True,
                },
            ).get_json()["provider"]

            p2 = self.client.post(
                "/api/providers",
                json={
                    "name": "OpenRouter",
                    "type": "openrouter",
                    "baseUrl": "https://openrouter.ai/api/v1",
                    "apiKey": "sk-or-222222",
                    "defaultModelId": "openai/gpt-4.1-mini",
                },
            ).get_json()["provider"]

        patch_resp = self.client.patch(f"/api/providers/{p2['id']}/default")
        self.assertEqual(patch_resp.status_code, 200)
        self.assertTrue(patch_resp.get_json()["provider"]["isDefault"])

        p1_after = self.client.get(f"/api/providers/{p1['id']}").get_json()["provider"]
        self.assertFalse(p1_after["isDefault"])

        settings = db.session.get(WorkspaceSettings, 1)
        self.assertEqual(settings.default_provider_id, p2["id"])
        self.assertEqual(settings.default_model_id, "openai/gpt-4.1-mini")

    # ── Connection testing (mocked, no real API keys) ────────────

    def test_openai_compatible_connection_success_and_persists_timestamp(self) -> None:
        raw_key = "sk-valid-openai-mock-9876"
        with patch("app.security.socket.getaddrinfo", side_effect=_mock_public_dns):
            prov = self.client.post(
                "/api/providers",
                json={
                    "name": "Together AI",
                    "type": "together-ai",
                    "apiFormat": "openai-compatible",
                    "baseUrl": "https://api.together.xyz/v1",
                    "apiKey": raw_key,
                    "defaultModelId": "meta-llama/Llama-3.3-70B-Instruct-Turbo",
                },
            ).get_json()["provider"]

            fake_resp = _make_response(
                200,
                json_data={"data": [{"id": "meta-llama/Llama-3.3-70B-Instruct-Turbo"}]},
            )
            with patch("requests.request", return_value=fake_resp) as mock_req:
                test_resp = self.client.post(
                    "/api/providers/test",
                    json={"providerId": prov["id"]},
                )

        self.assertEqual(test_resp.status_code, 200)
        data = test_resp.get_json()
        self.assertTrue(data["connected"])
        self.assertTrue(data["modelFound"])
        self.assertEqual(data["provider"]["status"], "connected")
        self.assertNotEqual(data["provider"]["lastTested"], "Not tested")
        self.assertNotIn(raw_key, json.dumps(data))

        sent_headers = mock_req.call_args.kwargs["headers"]
        self.assertEqual(sent_headers["Authorization"], f"Bearer {raw_key}")
        self.assertFalse(mock_req.call_args.kwargs["allow_redirects"])
        self.assertEqual(db.session.query(UsageEvent).filter_by(request_type="test").count(), 1)

    def test_invalid_api_key_and_timeout_failures(self) -> None:
        with patch("app.security.socket.getaddrinfo", side_effect=_mock_public_dns):
            unauthorized = _make_response(
                401,
                json_data={"error": {"message": "Incorrect API key sk-bad-key-12345"}},
            )
            with patch("requests.request", return_value=unauthorized):
                resp = self.client.post(
                    "/api/providers/test",
                    json={
                        "type": "openai",
                        "apiFormat": "openai-compatible",
                        "baseUrl": "https://api.openai.com/v1",
                        "apiKey": "sk-bad-key-12345",
                        "modelId": "gpt-4.1-mini",
                    },
                )
            self.assertEqual(resp.status_code, 200)
            body = resp.get_json()
            self.assertFalse(body["connected"])
            self.assertEqual(body["statusCode"], 401)
            # Credential must be redacted even if echoed by upstream error body.
            self.assertNotIn("sk-bad-key-12345", body["message"])

            with patch("requests.request", side_effect=requests.Timeout("timed out")):
                timeout_resp = self.client.post(
                    "/api/providers/test",
                    json={
                        "type": "groq",
                        "apiFormat": "openai-compatible",
                        "baseUrl": "https://api.groq.com/openai/v1",
                        "apiKey": "gsk-timeout-test-key",
                        "modelId": "llama-3.3-70b-versatile",
                    },
                )
            self.assertEqual(timeout_resp.status_code, 200)
            self.assertFalse(timeout_resp.get_json()["connected"])
            self.assertEqual(timeout_resp.get_json()["statusCode"], 504)

    def test_gemini_sdk_adapter_connection_success(self) -> None:
        fake_google = types.ModuleType("google")
        fake_genai = types.ModuleType("google.genai")
        fake_types = types.ModuleType("google.genai.types")

        mock_model_info = MagicMock()
        mock_model_info.name = "models/gemini-2.5-flash"
        mock_client = MagicMock()
        mock_client.models.get.return_value = mock_model_info

        fake_genai.Client = MagicMock(return_value=mock_client)
        fake_types.HttpOptions = MagicMock(side_effect=lambda **kwargs: kwargs)
        fake_genai.types = fake_types
        fake_google.genai = fake_genai

        with patch("app.security.socket.getaddrinfo", side_effect=_mock_public_dns):
            with patch.dict(
                sys.modules,
                {
                    "google": fake_google,
                    "google.genai": fake_genai,
                    "google.genai.types": fake_types,
                },
            ):
                resp = self.client.post(
                    "/api/providers/test",
                    json={
                        "type": "google-gemini",
                        "apiFormat": "gemini-native",
                        "baseUrl": "https://generativelanguage.googleapis.com",
                        "apiKey": "AIzaMockGeminiKey12345",
                        "modelId": "gemini-2.5-flash",
                    },
                )

        self.assertEqual(resp.status_code, 200)
        body = resp.get_json()
        self.assertTrue(body["connected"])
        self.assertEqual(body["protocol"], "gemini-native")
        self.assertTrue(body["modelFound"])
        mock_client.models.get.assert_called_once_with(model="models/gemini-2.5-flash")

    def test_encryption_helper_rejects_wrong_key(self) -> None:
        ciphertext = encrypt_secret("sk-sensitive-token-999", "correct-key-material")
        with self.assertRaises(ValueError):
            decrypt_secret(ciphertext, "different-key-material")

    def test_production_refuses_missing_encryption_key(self) -> None:
        from app.config import Config

        class ProdNoKeyConfig(Config):
            TESTING = False
            DEBUG = False
            FLASK_ENV = "production"
            ENCRYPTION_KEY = ""
            SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"

        with self.assertRaises(RuntimeError) as ctx:
            create_app(ProdNoKeyConfig)
        self.assertIn("ENCRYPTION_KEY", str(ctx.exception))

    def test_encrypted_credentials_survive_backend_restart(self) -> None:
        import os
        import tempfile
        from pathlib import Path
        from app.config import Config

        raw_key = "sk-restart-persistence-445566"
        with tempfile.TemporaryDirectory() as tmpdir:
            db_file = Path(tmpdir) / "restart_check.db"
            db_uri = f"sqlite:///{db_file.as_posix()}"

            class RestartConfig(Config):
                TESTING = False
                DEBUG = False
                FLASK_ENV = "development"
                ENCRYPTION_KEY = ""
                DEV_KEY_DIR = Path(tmpdir)
                SQLALCHEMY_DATABASE_URI = db_uri

            # First backend boot creates persistent dev key file and stores encrypted key.
            app_one = create_app(RestartConfig)
            with app_one.app_context():
                with patch("app.security.socket.getaddrinfo", side_effect=_mock_public_dns):
                    create_resp = app_one.test_client().post(
                        "/api/providers",
                        json={
                            "name": "Restart Safe Provider",
                            "type": "openai",
                            "apiFormat": "openai-compatible",
                            "baseUrl": "https://api.openai.com/v1",
                            "apiKey": raw_key,
                            "defaultModelId": "gpt-4.1-mini",
                        },
                    )
                self.assertEqual(create_resp.status_code, 201)
                provider_id = create_resp.get_json()["provider"]["id"]
                db.session.remove()
                db.engine.dispose()

            key_file = Path(tmpdir) / ".encryption_key"
            self.assertTrue(key_file.exists())
            first_key = key_file.read_text(encoding="utf-8").strip()

            # Second backend boot reloads same SQLite DB and same persistent key.
            app_two = create_app(RestartConfig)
            with app_two.app_context():
                self.assertEqual(app_two.config["ENCRYPTION_KEY"], first_key)
                record = db.session.get(AIProvider, provider_id)
                self.assertIsNotNone(record)
                self.assertEqual(decrypt_secret(record.api_key_encrypted), raw_key)
                get_resp = app_two.test_client().get(f"/api/providers/{provider_id}")
                self.assertEqual(get_resp.status_code, 200)
                self.assertNotIn(raw_key, json.dumps(get_resp.get_json()))
                db.session.remove()
                db.engine.dispose()

            # File permissions on Unix restrict key file to owner read/write.
            if os.name == "posix":
                self.assertEqual(oct(key_file.stat().st_mode & 0o777), "0o600")


if __name__ == "__main__":
    unittest.main()
