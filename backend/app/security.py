from __future__ import annotations

import ipaddress
import json
import logging
import re
import socket
from typing import Any, Iterable
from urllib.parse import urljoin, urlparse

logger = logging.getLogger(__name__)

_HEADER_NAME_RE = re.compile(r"^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$")
_RESERVED_HEADERS = {
    "host",
    "content-length",
    "connection",
    "transfer-encoding",
    "keep-alive",
    "proxy-authorization",
    "proxy-authenticate",
    "te",
    "trailer",
    "upgrade",
    "cookie",
    "set-cookie",
}
_SENSITIVE_HEADER_TOKENS = ("authorization", "api-key", "apikey", "token", "secret", "password")
_BLOCKED_HOSTNAMES = {
    "localhost",
    "0.0.0.0",
    "127.0.0.1",
    "::1",
    "metadata.google.internal",
    "metadata.goog",
    "metadata",
}
_BLOCKED_SUFFIXES = (
    ".localhost",
    ".local",
    ".internal",
    ".home.arpa",
    ".lan",
)
_REDIRECT_STATUSES = {301, 302, 303, 307, 308}


class EndpointValidationError(ValueError):
    """Raised when a provider endpoint URL fails safety or format validation."""


def mask_secret(raw_value: str | None) -> str:
    """Return a masked representation of an API credential."""
    if not raw_value:
        return "Not configured"
    trimmed = raw_value.strip()
    if not trimmed:
        return "Not configured"
    if len(trimmed) <= 8:
        return "••••••••"
    return f"{trimmed[:6]}••••••••••••{trimmed[-4:]}"


def is_masked_secret(raw_value: str | None) -> bool:
    """Detect masked placeholder strings so they are never treated as real credentials."""
    if not raw_value:
        return False
    trimmed = raw_value.strip()
    return trimmed == "Not configured" or "••••" in trimmed


def redact_secrets(message: str, secrets: Iterable[str | None]) -> str:
    """Strip any accidental echo of API credentials or tokens from outbound strings."""
    cleaned = message or "Provider request failed."
    for secret in secrets:
        if secret:
            trimmed = secret.strip()
            if len(trimmed) >= 4:
                cleaned = cleaned.replace(trimmed, "[REDACTED]")
    # Also redact common Bearer tokens echoed in error messages.
    cleaned = re.sub(r"(?i)bearer\s+[A-Za-z0-9\-._~+/]+=*", "Bearer [REDACTED]", cleaned)
    return cleaned[:400]


def _is_public_global_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    """Allow only publicly routable global unicast addresses (unwrap IPv4-mapped IPv6)."""
    if isinstance(ip_obj, ipaddress.IPv6Address) and ip_obj.ipv4_mapped is not None:
        ip_obj = ip_obj.ipv4_mapped
    return (
        ip_obj.is_global
        and not ip_obj.is_private
        and not ip_obj.is_loopback
        and not ip_obj.is_link_local
        and not ip_obj.is_multicast
        and not ip_obj.is_reserved
        and not ip_obj.is_unspecified
    )


def _origin_tuple(url: str) -> tuple[str, str, int]:
    parsed = urlparse(url)
    scheme = parsed.scheme.lower()
    host = (parsed.hostname or "").lower()
    port = parsed.port or (443 if scheme == "https" else 80)
    return (scheme, host, port)


def validate_external_endpoint(url: str, *, resolve_dns: bool = True) -> tuple[bool, str]:
    """Validate user-supplied AI provider URLs and block internal/private/metadata targets."""
    cleaned = (url or "").strip()
    if not cleaned:
        return False, "Endpoint URL is required."
    if any(ch in cleaned for ch in ("\r", "\n", "\t", " ")):
        return False, "Endpoint URL contains invalid whitespace or control characters."

    parsed = urlparse(cleaned)
    if parsed.scheme.lower() not in ("http", "https"):
        return False, "Endpoint URL must start with https:// or http://."
    if parsed.username or parsed.password:
        return False, "Embedded credentials in endpoint URLs are not permitted."
    if not parsed.hostname:
        return False, "Endpoint URL must include a valid hostname."

    hostname = parsed.hostname.lower().rstrip(".")
    if hostname in _BLOCKED_HOSTNAMES or any(hostname.endswith(sfx) for sfx in _BLOCKED_SUFFIXES):
        return False, "Localhost, internal, and cloud metadata addresses are not permitted."

    try:
        ip_literal = ipaddress.ip_address(hostname)
    except ValueError:
        ip_literal = None

    if ip_literal is not None:
        if not _is_public_global_ip(ip_literal):
            return False, "Private, loopback, link-local, and reserved IP addresses are not permitted."
        return True, ""

    if resolve_dns:
        port = parsed.port or (443 if parsed.scheme.lower() == "https" else 80)
        try:
            resolved = socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
        except OSError:
            return False, "Endpoint hostname could not be resolved via DNS."

        if not resolved:
            return False, "Endpoint hostname did not resolve to any IP address."

        for info in resolved:
            ip_str = info[4][0].split("%", 1)[0]
            try:
                ip_obj = ipaddress.ip_address(ip_str)
            except ValueError:
                return False, "Endpoint hostname resolved to an invalid IP address."
            if not _is_public_global_ip(ip_obj):
                return False, "Resolved endpoint address is in a restricted non-public range."

    return True, ""


def validate_custom_headers(raw_headers: str | dict[str, Any] | None) -> tuple[bool, dict[str, str], str]:
    """Validate optional custom headers JSON and block unsafe transport headers."""
    if raw_headers is None or (isinstance(raw_headers, str) and not raw_headers.strip()):
        return True, {}, ""

    if isinstance(raw_headers, str):
        if len(raw_headers) > 8192:
            return False, {}, "Custom headers JSON exceeds the 8 KB limit."
        try:
            parsed = json.loads(raw_headers)
        except json.JSONDecodeError:
            return False, {}, 'Custom headers must be valid JSON (e.g. {"X-Workspace": "prod"}).'
    elif isinstance(raw_headers, dict):
        parsed = raw_headers
    else:
        return False, {}, "Custom headers must be a JSON object of string key-value pairs."

    if not isinstance(parsed, dict):
        return False, {}, "Custom headers must be a JSON object of string key-value pairs."
    if len(parsed) > 20:
        return False, {}, "A maximum of 20 custom headers is supported."

    normalized: dict[str, str] = {}
    for raw_key, raw_value in parsed.items():
        if not isinstance(raw_key, str) or not isinstance(raw_value, str):
            return False, {}, "Every custom header must map a string name to a string value."
        key = raw_key.strip()
        value = raw_value.strip()
        if not key or len(key) > 128 or not _HEADER_NAME_RE.match(key):
            return False, {}, f"Invalid HTTP header name: {key or '(empty)'}."
        if key.lower() in _RESERVED_HEADERS:
            return False, {}, f"Header '{key}' is reserved and cannot be overridden."
        if len(value) > 2048 or any(c in value for c in ("\r", "\n", "\x00")):
            return False, {}, f"Invalid value for header '{key}'."
        normalized[key] = value

    return True, normalized, ""


def is_sensitive_header_name(header_name: str) -> bool:
    lower = header_name.lower()
    return any(token in lower for token in _SENSITIVE_HEADER_TOKENS)


def redact_headers_for_display(raw_headers_json: str | None) -> str | None:
    """Mask sensitive header values before returning provider metadata to clients."""
    if not raw_headers_json or not raw_headers_json.strip():
        return None
    try:
        parsed = json.loads(raw_headers_json)
    except json.JSONDecodeError:
        return None
    if not isinstance(parsed, dict):
        return None
    redacted: dict[str, str] = {}
    for key, value in parsed.items():
        if is_sensitive_header_name(str(key)):
            redacted[str(key)] = mask_secret(str(value))
        else:
            redacted[str(key)] = str(value)
    return json.dumps(redacted)


def safe_http_request(
    method: str,
    url: str,
    *,
    headers: dict[str, str] | None = None,
    json_body: dict[str, Any] | None = None,
    connect_timeout: float = 5.0,
    read_timeout: float = 15.0,
    max_redirects: int = 3,
    stream: bool = False,
    http_client: Any = None,
):
    """Execute an outbound HTTP request with strict endpoint checks and manual redirect validation."""
    import requests

    requester = http_client or requests
    current_method = method.upper()
    current_url = url.strip()
    current_headers = dict(headers or {})
    current_json = json_body

    for hop in range(max_redirects + 1):
        ok, err = validate_external_endpoint(current_url, resolve_dns=True)
        if not ok:
            raise EndpointValidationError(err)

        response = requester.request(
            method=current_method,
            url=current_url,
            headers=current_headers,
            json=current_json if current_method not in ("GET", "HEAD") else None,
            allow_redirects=False,
            timeout=(connect_timeout, read_timeout),
            stream=stream,
        )

        status = getattr(response, "status_code", 0)
        location = (response.headers or {}).get("Location") or (response.headers or {}).get("location")
        if status in _REDIRECT_STATUSES and location:
            if hop >= max_redirects:
                raise EndpointValidationError("Endpoint exceeded the maximum number of permitted redirects.")

            next_url = urljoin(current_url, location)
            ok_next, err_next = validate_external_endpoint(next_url, resolve_dns=True)
            if not ok_next:
                raise EndpointValidationError(f"Blocked redirect target: {err_next}")

            # Drop auth/org headers whenever crossing origins.
            if _origin_tuple(next_url) != _origin_tuple(current_url):
                current_headers = {
                    k: v
                    for k, v in current_headers.items()
                    if not is_sensitive_header_name(k) and k.lower() != "openai-organization"
                }

            if status == 303 or (status in (301, 302) and current_method not in ("GET", "HEAD")):
                current_method = "GET"
                current_json = None
            current_url = next_url
            continue

        return response

    raise EndpointValidationError("Endpoint redirect limit reached.")


def apply_security_headers(response):
    """Attach baseline defensive HTTP security headers to API responses."""
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    if "Cache-Control" not in response.headers:
        response.headers["Cache-Control"] = "no-store"
    return response
