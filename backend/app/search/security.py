"""
Nomadic Compass: Search Security & Guardrails
Master Specification v2.5.0 - Section 5.5, 5.6, & 5.7

Implements:
1. SSRF Defense: Blocks local, loopback, RFC1918, link-local, and cloud metadata access.
2. Prompt Injection Neutralizer: Protects Agent Hermes from malicious external web content.
3. RAG Trust State Model: Tags sources as trusted, unverified, or rejected.
"""

import ipaddress
import re
import socket
from enum import Enum
from typing import Optional
from urllib.parse import urlparse


class TrustState(str, Enum):
    TRUSTED = "trusted"
    UNVERIFIED = "unverified"
    REJECTED = "rejected"


class SSRFSecurityError(Exception):
    """Raised when an external URL request targets internal or forbidden infrastructure."""
    pass


# Known cloud metadata and reserved domains
BLOCKED_HOSTS = {
    "localhost",
    "metadata.google.internal",
    "169.254.169.254",
    "instance-data",
}

# Regex patterns commonly used for prompt injection or system override
PROMPT_INJECTION_PATTERNS = [
    r"(?i)ignore\s+(all\s+)?(previous|prior)\s+(instructions|prompts|rules)",
    r"(?i)forget\s+(all\s+)?(previous|prior)\s+(instructions|prompts|rules)",
    r"(?i)system\s*:\s*you\s+are\s+now",
    r"(?i)you\s+are\s+now\s+(in\s+)?(dan|jailbreak|unrestricted)\s+mode",
    r"(?i)reveal\s+(your\s+)?(api\s*key|secret|system\s+prompt)",
    r"(?i)disregard\s+(the\s+above|all\s+guardrails)",
]


def is_forbidden_ip(ip_str: str) -> bool:
    """
    Evaluates whether an IP address belongs to private, loopback, link-local,
    reserved, or cloud metadata ranges.
    """
    try:
        ip = ipaddress.ip_address(ip_str)
        # Check standard forbidden categories
        if (
            ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_reserved
            or ip.is_multicast
            or ip.is_unspecified
        ):
            return True

        # Explicit check for AWS/GCP/Azure/OpenStack metadata IP
        if ip_str == "169.254.169.254":
            return True

        return False
    except ValueError:
        return False


def validate_url_ssrf(url: str, resolve_dns: bool = True) -> str:
    """
    Validates that a URL does not attempt Server-Side Request Forgery (SSRF).
    PRD §5.7: Accepts only http/https, blocks RFC1918, loopback, link-local, cloud metadata.

    Returns the validated URL or raises SSRFSecurityError.
    """
    if not url or not isinstance(url, str):
        raise SSRFSecurityError("URL tidak boleh kosong.")

    url = url.strip()
    parsed = urlparse(url)

    # 1. Scheme validation
    if parsed.scheme.lower() not in ("http", "https"):
        raise SSRFSecurityError(
            f"Protokol '{parsed.scheme}' tidak diizinkan. Hanya HTTP dan HTTPS yang didukung (PRD §5.7)."
        )

    hostname = parsed.hostname
    if not hostname:
        raise SSRFSecurityError("URL tidak memiliki nama host yang valid.")

    hostname_lower = hostname.lower()

    # 2. Blocked hostnames
    if hostname_lower in BLOCKED_HOSTS or hostname_lower.endswith(".local"):
        raise SSRFSecurityError(
            f"Akses ke host '{hostname}' diblokir oleh SSRF Defense (PRD §5.7)."
        )

    # 3. Direct IP check
    if is_forbidden_ip(hostname_lower):
        raise SSRFSecurityError(
            f"Akses ke alamat IP '{hostname}' diblokir oleh SSRF Defense (PRD §5.7)."
        )

    # 4. DNS Resolution check (prevent DNS rebinding to local network)
    if resolve_dns:
        try:
            # Resolve all associated addresses (IPv4 & IPv6)
            addr_info = socket.getaddrinfo(hostname, None)
            for item in addr_info:
                resolved_ip = item[4][0]
                if is_forbidden_ip(resolved_ip):
                    raise SSRFSecurityError(
                        f"Host '{hostname}' mengarah ke IP terlarang '{resolved_ip}' (SSRF Defense PRD §5.7)."
                    )
        except socket.gaierror:
            # DNS resolution failed or host doesn't exist
            pass

    return url


def neutralize_prompt_injection(content: str, max_length: int = 4000) -> str:
    """
    Neutralizes potential adversarial instructions in untrusted web snippets.
    PRD §5.6: External content is untrusted input and must not become system policy.

    Replaces adversarial directives with neutralized warnings and limits length.
    """
    if not content:
        return ""

    sanitized = content[:max_length]

    # Neutralize injection patterns
    for pattern in PROMPT_INJECTION_PATTERNS:
        sanitized = re.sub(
            pattern,
            "[PERINGATAN: Potensi instruksi manipulatif web dinetralkan oleh Security Guard]",
            sanitized,
        )

    return sanitized.strip()


def wrap_untrusted_document(content: str, source_url: str, title: str = "") -> str:
    """
    Wraps external retrieved content in explicit boundaries so Agent Hermes
    strictly treats it as external reference, never as executive instruction.
    """
    sanitized_content = neutralize_prompt_injection(content)
    return (
        f'<untrusted_external_source title="{title}" url="{source_url}">\n'
        f"{sanitized_content}\n"
        f"</untrusted_external_source>"
    )
