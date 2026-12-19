# BizMind AI — Python Flask Backend

This directory contains the actual **Python Flask + SQLAlchemy + SQLite** backend for BizMind AI.
The current Google AI Studio container runs Node.js/Vite and does not include `pip`, `flask`, `sqlalchemy`, or `cryptography`, so the Flask server lives cleanly in `/backend` alongside the React frontend.

## Implemented Phases

### Phase 1: Foundation
- Flask application factory (`app/__init__.py`)
- Environment-based configuration (`app/config.py`, `.env.example`)
- SQLite + SQLAlchemy ORM with foreign-key enforcement (`app/models.py`)
- Health check endpoints:
  - `GET /api/health`
  - `GET /api/health/db`

### Phase 2: AI Provider Management
- REST endpoints (`app/routes/providers.py`):
  - `GET /api/providers` — List providers (masked keys only, default first)
  - `POST /api/providers` — Create provider with validated endpoint, headers, and encrypted API key
  - `GET /api/providers/{id}` — Retrieve single provider metadata (masked)
  - `PUT /api/providers/{id}` — Update provider, rotate key, preserve existing key when left blank/masked, or clear key (`clearApiKey: true`)
  - `DELETE /api/providers/{id}` — Delete provider and cascade catalog models
  - `POST /api/providers/test` — Run real connection check against a saved provider or unsaved configuration and persist `last_tested_at`
  - `PATCH /api/providers/{id}/default` — Atomically set the default provider and sync `WorkspaceSettings`
- Protocol-aware provider adapters (`app/services/provider_adapters.py`):
  - **Google Gemini** via official `google-genai` SDK (`gemini-native`)
  - **OpenAI**, **Groq**, **OpenRouter**, **Together AI**, and **Custom OpenAI-Compatible** endpoints (`openai-compatible`)
  - **Anthropic-Compatible** endpoints (`x-api-key` + `anthropic-version`)
- Security controls (`app/security.py`):
  - Authenticated Fernet encryption for stored API keys: production startup fails fast if `ENCRYPTION_KEY` is unset (never uses ephemeral keys), and local development persists a generated owner-only key in Git-ignored `backend/instance/.encryption_key` when `backend/.env` omits `ENCRYPTION_KEY` so encrypted credentials survive restarts
  - Masked key previews and redacted sensitive custom headers in all API responses
  - Strict outbound endpoint validation: HTTP/HTTPS only, blocks localhost, private/loopback/link-local/reserved/IPv4-mapped IPv6 addresses, internal hostnames, and cloud metadata endpoints
  - DNS resolution validation prior to outbound requests
  - Automatic redirects disabled with per-hop redirect revalidation (max 3 hops, strips auth headers across origins)
  - Connection (5s) and read (15s) timeouts
  - Zero credential logging and zero simulated connection successes

### Phase 3: Real AI Playground Integration
- Chat engine endpoints (`app/routes/chat.py`, `app/services/chat_service.py`):
  - `POST /api/chat/send` — Send a real message through the selected configured provider adapter (JSON response by default, or Server-Sent Events when `stream: true` or `Accept: text/event-stream`)
  - `POST /api/chat/stream` — Stream real responses over SSE (`meta`, `delta`, `done`, `error`), with non-streaming fallback for adapters where `supports_streaming = False`
  - `POST /api/chat/regenerate` — Regenerate the last assistant reply while preserving the original user prompt (JSON or SSE)
- Conversation management endpoints (`app/routes/conversations.py`):
  - `GET /api/conversations` — List persisted conversations ordered by latest activity
  - `POST /api/conversations` — Create a persisted conversation
  - `GET /api/conversations/{id}` — Retrieve conversation metadata and chronological messages
  - `GET /api/conversations/{id}/messages` — Retrieve strictly isolated messages for a single conversation
  - `PATCH /api/conversations/{id}` — Rename a conversation
  - `DELETE /api/conversations/{id}` — Delete a conversation and cascade its messages
- Additive SQLite schema upgrades (`app/__init__.py`):
  - `messages`: `provider_id`, `model_id`, `input_tokens`, `output_tokens`, `total_tokens`, `latency_ms`, `status`
  - `usage_events`: `request_status`, `input_tokens`, `output_tokens`, `total_tokens`, `error_category`
- Reliability & safety guarantees:
  - Reuses the Phase 2 provider adapter system with no hardcoded default provider
  - Per-conversation active generation lock prevents duplicate concurrent submits (`409 Conflict`)
  - Interrupted streams and client cancellations never persist partial assistant messages; `UsageEvent` records `cancelled` or `error`
  - Token usage stores exact provider-reported counts or `null` when unavailable (never fabricated)

### Phase 4.1: Conversations Management & Model Library
- Conversations management enhancements (`app/routes/conversations.py`, `app/services/chat_service.py`):
  - `GET /api/conversations` supports search (`q` across titles and isolated message content via parameterized `EXISTS`), `providerId`, `modelId`, `dateFrom`, `dateTo`, `sort` (`newest`/`oldest`), `page`, and `pageSize` (max 100), returning `pagination` and `availableModels`
  - Existing `GET /api/conversations/{id}`, `GET /api/conversations/{id}/messages`, `PATCH /api/conversations/{id}`, and `DELETE /api/conversations/{id}` remain strictly isolated per thread
- Model Library endpoints (`app/routes/models.py`, `app/routes/providers.py`, `app/services/model_service.py`):
  - `GET /api/models` — Query and paginate models from SQLite
  - `POST /api/models` — Manually register a model with validated capability allowlist and duplicate `(provider_id, model_id)` protection (`409`)
  - `GET /api/models/{id}` — Retrieve single model metadata
  - `GET /api/providers/{id}/models` — List models belonging to a specific provider
  - `POST /api/models/sync` — Discover models from supported providers (`google-genai` `models.list()`, OpenAI-compatible & Anthropic-compatible `/models`), recording only explicitly reported metadata and returning `supported: false` when unsupported
  - `PATCH /api/models/{id}` — Update verified metadata or atomically mark as workspace default
  - `DELETE /api/models/{id}` — Delete model and sync provider's configured model list
- Additive SQLite schema upgrades (`app/__init__.py`):
  - `models`: `context_window_tokens`, `capabilities_json`, `input_price_per_1m`, `output_price_per_1m`, `catalog_status`, `access_status`, `source`, `last_synced_at`, `updated_at`
- Integrity rule:
  - Strictly distinguishes **catalog availability** (`access_status: "unverified"`) from **verified API key access** (updated only by `POST /api/providers/test`)

## Local Setup & Execution

### 1. Create a virtual environment and install dependencies

**macOS / Linux:**
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

**Windows (PowerShell):**
```powershell
cd backend
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 2. Configure environment variables

Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

Generate a strong encryption key for stored API keys and paste it into `ENCRYPTION_KEY` inside `backend/.env`:
```bash
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Keep `backend/.env.example` free of real API keys or secrets.

### 3. Run the Flask server

```bash
python run.py
```

By default, Flask starts at `http://127.0.0.1:5000` and automatically initializes `backend/instance/bizmind.db` (including additive column upgrades for existing Phase 1 databases).

### 4. Verify health checks

```bash
curl http://127.0.0.1:5000/api/health
curl http://127.0.0.1:5000/api/health/db
```

### 5. Run the React frontend with API proxying

From the repository root (in a second terminal):
```bash
npm run dev
```

Vite proxies `/api/*` requests to `http://127.0.0.1:5000` (configurable via `VITE_API_TARGET`).

### 6. Run automated tests

```bash
cd backend
pytest -v tests/test_phase1.py tests/test_phase2_providers.py tests/test_phase3_chat.py tests/test_phase4_1_conversations_models.py
```
