from __future__ import annotations

from flask import Blueprint, jsonify, request

from ..services.knowledge_service import search_temporary_chunks

knowledge_bp = Blueprint("knowledge", __name__, url_prefix="/api/knowledge")


@knowledge_bp.post("/search")
def search_knowledge():
    """Stateless relevance search over client-supplied temporary knowledge chunks."""
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Request body must be valid JSON."}), 400

    query = data.get("query")
    chunks = data.get("chunks")
    if not isinstance(query, str) or not query.strip():
        return jsonify({"error": "Search query is required."}), 400
    if not isinstance(chunks, list):
        return jsonify({"error": "chunks must be an array."}), 400

    top_k = data.get("topK", 5)
    try:
        top_k_int = int(top_k)
    except (TypeError, ValueError):
        top_k_int = 5

    matches = search_temporary_chunks(query, chunks, top_k=top_k_int)
    return jsonify({"query": query.strip(), "matches": matches}), 200
