from flask import Flask, jsonify
from flask_cors import CORS

from .config import Config
from .routes import (
    chat_bp,
    config_bp,
    health_bp,
    knowledge_bp,
    models_bp,
    providers_bp,
)
from .security import apply_security_headers


def create_app(config_class: type[Config] = Config) -> Flask:
    """Create a strictly stateless, database-free Flask application."""
    app = Flask(__name__)
    app.config.from_object(config_class)

    # Allow only explicitly configured frontend origins for cross-origin dev calls.
    # In production on Vercel, requests are same-origin under /api/*.
    CORS(
        app,
        resources={
            r"/api/*": {
                "origins": app.config["FRONTEND_ORIGINS"],
                "methods": ["GET", "POST", "OPTIONS"],
                "allow_headers": ["Content-Type", "Authorization", "X-Requested-With"],
            }
        },
        supports_credentials=False,
    )

    # Register stateless API blueprints.
    app.register_blueprint(health_bp)
    app.register_blueprint(config_bp)
    app.register_blueprint(providers_bp)
    app.register_blueprint(chat_bp)
    app.register_blueprint(models_bp)
    app.register_blueprint(knowledge_bp)

    @app.after_request
    def _security_headers(response):
        return apply_security_headers(response)

    @app.errorhandler(400)
    def handle_bad_request(_error):
        return jsonify({"error": "Invalid request payload."}), 400

    @app.errorhandler(404)
    def handle_not_found(_error):
        return jsonify({"error": "Endpoint or resource not found."}), 404

    @app.errorhandler(405)
    def handle_method_not_allowed(_error):
        return jsonify({"error": "HTTP method not allowed for this route."}), 405

    @app.errorhandler(413)
    def handle_payload_too_large(_error):
        return jsonify({"error": "Request payload exceeds the 2 MB size limit."}), 413

    @app.errorhandler(500)
    def handle_internal_error(_error):
        return jsonify({"error": "An internal server error occurred."}), 500

    return app
