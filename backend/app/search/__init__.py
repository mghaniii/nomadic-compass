"""
Nomadic Compass: Multidisciplinary Learning Sciences & Hybrid Search Engine
Master Specification v2.5.0 - Chapter 5

Covers:
- Cognitive Neuroscience
- Educational & Cognitive Psychology
- Affective Psychology & Reflection (Ngroso)
- Heutagogy & Action Proof (Nglakoni)
- SSRF & Prompt Injection Security Defenses
- Multi-Tier Retrieval (Internal RAG -> Tavily -> DuckDuckGo)
"""

from .security import (
    SSRFSecurityError,
    validate_url_ssrf,
    neutralize_prompt_injection,
    TrustState,
)
from .domain_taxonomy import LearningDomain, enrich_search_query, classify_query_domain
from .external_search import ExternalSearchManager, SearchResultItem
from .internal_rag import InternalRAGClient
from .hybrid_service import HybridSearchService, HybridSearchResponse, ActionableSummary

__all__ = [
    "SSRFSecurityError",
    "validate_url_ssrf",
    "neutralize_prompt_injection",
    "TrustState",
    "LearningDomain",
    "enrich_search_query",
    "classify_query_domain",
    "ExternalSearchManager",
    "SearchResultItem",
    "InternalRAGClient",
    "HybridSearchService",
    "HybridSearchResponse",
    "ActionableSummary",
]
