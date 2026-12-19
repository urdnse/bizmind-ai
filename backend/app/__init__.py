import logging

from flask import Flask, jsonify
from flask_cors import CORS
from sqlalchemy import event, inspect, text
from sqlalchemy.engine import Engine

from .config import Config, INSTANCE_DIR
from .extensions import db
from .routes import chat_bp, conversations_bp, health_bp, models_bp, providers_bp
from .security import load_or_create_dev_encryption_key

logger = logging.getLogger(__name__)


def _configure_encryption_key(app: Flask) -> None:
    """Ensure a stable encryption key is configured; never use ephemeral keys in production."""
    configured = str(app.config.get("ENCRYPTION_KEY") or "").strip()
    if configured:
        app.config["ENCRYPTION_KEY"] = configured
        return

    if app.config.get("TESTING"):
        # Isolated test runs receive a per-app Fernet key without touching disk.
        from cryptography.fernet import Fernet

        app.config["ENCRYPTION_KEY"] = Fernet.generate_key().decode("utf-8")
        return

    env_name = str(app.config.get("FLASK_ENV") or "development").strip().lower()
    if env_name == "production":
        raise RuntimeError(
            "ENCRYPTION_KEY must be set in the environment when running in production. "
            "Generate one with: python -c \"from cryptography.fernet import Fernet; "
            "print(Fernet.generate_key().decode())\""
        )

    dev_key_dir = app.config.get("DEV_KEY_DIR") or INSTANCE_DIR
    app.config["ENCRYPTION_KEY"] = load_or_create_dev_encryption_key(dev_key_dir)
    logger.warning(
        "ENCRYPTION_KEY is not set in backend/.env; using persistent local-dev key file "
        "inside backend/instance/. Set ENCRYPTION_KEY explicitly for production deployments."
    )


@event.listens_for(Engine, "connect")
def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record):
    """Enforce SQLite foreign-key constraints and cascades."""
    module_name = type(dbapi_connection).__module__
    if "sqlite" in module_name:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


def _ensure_sqlite_schema_upgrades() -> None:
    """Apply lightweight additive column upgrades for existing SQLite databases."""
    engine = db.engine
    if engine.dialect.name != "sqlite":
        return
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    changed = False

    def _ensure_columns(table_name: str, column_defs: dict[str, str]) -> None:
        nonlocal changed
        if table_name not in tables:
            return
        existing = {col["name"] for col in inspector.get_columns(table_name)}
        for col_name, ddl in column_defs.items():
            if col_name not in existing:
                db.session.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {ddl}"))
                changed = True

    _ensure_columns(
        "providers",
        {"is_default": "BOOLEAN NOT NULL DEFAULT 0"},
    )
    _ensure_columns(
        "messages",
        {
            "provider_id": "VARCHAR(64)",
            "model_id": "VARCHAR(160)",
            "input_tokens": "INTEGER",
            "output_tokens": "INTEGER",
            "total_tokens": "INTEGER",
            "latency_ms": "INTEGER",
            "status": "VARCHAR(24) NOT NULL DEFAULT 'completed'",
        },
    )
    _ensure_columns(
        "usage_events",
        {
            "request_status": "VARCHAR(24) NOT NULL DEFAULT 'success'",
            "input_tokens": "INTEGER",
            "output_tokens": "INTEGER",
            "total_tokens": "INTEGER",
            "error_category": "VARCHAR(64)",
        },
    )

    _ensure_columns(
        "models",
        {
            "context_window_tokens": "INTEGER",
            "capabilities_json": "TEXT NOT NULL DEFAULT '[]'",
            "input_price_per_1m": "REAL",
            "output_price_per_1m": "REAL",
            "catalog_status": "VARCHAR(32) NOT NULL DEFAULT 'manual'",
            "access_status": "VARCHAR(32) NOT NULL DEFAULT 'unverified'",
            "source": "VARCHAR(24) NOT NULL DEFAULT 'manual'",
            "last_synced_at": "DATETIME",
            "updated_at": "DATETIME",
        },
    )

    if changed:
        db.session.commit()


def create_app(config_class: type[Config] = Config) -> Flask:
    app = Flask(__name__)
    app.config.from_object(config_class)
    _configure_encryption_key(app)

    # Allow only explicitly configured frontend origins.
    CORS(
        app,
        resources={
            r"/api/*": {
                "origins": app.config["FRONTEND_ORIGINS"],
                "methods": ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
                "allow_headers": ["Content-Type", "Authorization", "X-Requested-With"],
            }
        },
        supports_credentials=False,
    )

    db.init_app(app)

    # Register blueprints.
    app.register_blueprint(health_bp)
    app.register_blueprint(providers_bp)
    app.register_blueprint(chat_bp)
    app.register_blueprint(conversations_bp)
    app.register_blueprint(models_bp)

    # Create database tables cleanly and ensure additive Phase 2 columns exist.
    with app.app_context():
        from . import models  # noqa: F401
        db.create_all()
        _ensure_sqlite_schema_upgrades()

    @app.errorhandler(400)
    def handle_bad_request(_error):
        return jsonify({"error": "Invalid request payload."}), 400

    @app.errorhandler(404)
    def handle_not_found(_error):
        return jsonify({"error": "Endpoint or resource not found."}), 404

    @app.errorhandler(405)
    def handle_method_not_allowed(_error):
        return jsonify({"error": "HTTP method not allowed for this route."}), 405

    @app.errorhandler(500)
    def handle_internal_error(_error):
        db.session.rollback()
        return jsonify({"error": "An internal server error occurred."}), 500

    return app
