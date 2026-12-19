from __future__ import annotations

import re
from typing import Any

from flask import current_app

_TOKEN_RE = re.compile(r"[a-z0-9]{2,}")


def _tokenize(text: str) -> list[str]:
    return _TOKEN_RE.findall((text or "").lower())


def search_temporary_chunks(
    query: str,
    chunks: list[dict[str, Any]],
    *,
    top_k: int = 5,
) -> list[dict[str, Any]]:
    """Stateless keyword/term-frequency relevance search over client-supplied chunks.

    Nothing is saved to disk or memory across requests.
    """
    max_chunks = int(current_app.config.get("MAX_KNOWLEDGE_CHUNKS", 200))
    safe_query = (query or "").strip()
    if not safe_query or not isinstance(chunks, list):
        return []

    query_terms = set(_tokenize(safe_query))
    if not query_terms:
        return []

    scored: list[tuple[float, dict[str, Any]]] = []
    for raw in chunks[:max_chunks]:
        if not isinstance(raw, dict):
            continue
        text = str(raw.get("text") or raw.get("content") or "").strip()
        if not text:
            continue
        title = str(raw.get("title") or "").strip()
        title_tokens = _tokenize(title)
        text_tokens = _tokenize(text)
        if not text_tokens and not title_tokens:
            continue

        score = 0.0
        for term in query_terms:
            score += text_tokens.count(term) * 1.0
            score += title_tokens.count(term) * 2.5

        if score > 0:
            # Normalize lightly for readability.
            normalized = round(score / max(1.0, len(query_terms)), 3)
            scored.append(
                (
                    normalized,
                    {
                        "id": str(raw.get("id") or ""),
                        "entryId": str(raw.get("entryId") or ""),
                        "title": title,
                        "category": str(raw.get("category") or ""),
                        "text": text[:2000],
                        "score": normalized,
                    },
                )
            )

    scored.sort(key=lambda pair: pair[0], reverse=True)
    limit = max(1, min(20, int(top_k or 5)))
    return [item for _, item in scored[:limit]]
