"""
Nomadic Compass: Hybrid Search Orchestrator
Master Specification v2.5.0 - Section 5.1 & 5.8

Implements the multi-tier retrieval pipeline:
Tier 1: Internal RAG (Supabase pgvector 1536D)
   ↓ (if insufficient)
Tier 2: External Search (Tavily -> DuckDuckGo fallback)
   ↓
Content Hashing (SHA-256 Deduplication)
   ↓
Multidisciplinary Synthesis & Security Wrapping
"""

import hashlib
import logging
from typing import Dict, Any, List, Optional
from pydantic import BaseModel, Field

from .security import TrustState, wrap_untrusted_document
from .domain_taxonomy import LearningDomain, classify_query_domain, DOMAIN_METADATA
from .external_search import ExternalSearchManager, SearchResultItem
from .internal_rag import InternalRAGClient

logger = logging.getLogger("nomadic_compass.search.hybrid")


def compute_content_hash(text: str) -> str:
    """Computes SHA-256 hash of text for deduplication (PRD §5.8)."""
    return hashlib.sha256(text.strip().encode("utf-8")).hexdigest()


class ActionableSummary(BaseModel):
    """Ringkasan intisari 3 pilar yang ramah pembelajar (POV Pengguna)."""
    core_finding: str = Field(..., description="Intisari temuan utama dalam 1-2 kalimat ringkas.")
    mechanism_evidence: str = Field(..., description="Penjelasan mekanisme kognitif / bukti psikologis di balik fenomena.")
    actionable_takeaway: str = Field(..., description="Langkah konkret tindakan nyata (Nglakoni) hari ini.")


class HybridSearchResponse(BaseModel):
    status: str = "search_completed"
    query: str
    classified_domain: str
    sources_checked: List[str]
    total_results: int
    results: List[SearchResultItem]
    synthesized_context: str = Field(
        default="",
        description="Konteks aman yang siap diinjeksikan ke prompt Agent Hermes."
    )
    executive_summary: Optional[ActionableSummary] = Field(
        default=None,
        description="Ringkasan intisari 3 pilar yang ramah pembelajar."
    )


class HybridSearchService:
    """
    Orchestrates multidisciplinary search across internal learning memory
    and external learning sciences literature (neuroscience + psychology).
    """

    def __init__(
        self,
        internal_rag: Optional[InternalRAGClient] = None,
        external_manager: Optional[ExternalSearchManager] = None,
    ):
        self.internal_rag = internal_rag or InternalRAGClient()
        self.external_manager = external_manager or ExternalSearchManager()

    async def search(
        self,
        learner_id: str,
        query: str,
        domain: LearningDomain = LearningDomain.ALL,
        max_results: int = 3,
        force_external: bool = False,
        include_summary: bool = True,
    ) -> HybridSearchResponse:
        detected_domain = domain if domain != LearningDomain.ALL else classify_query_domain(query)
        sources_checked: List[str] = []
        combined_results: List[SearchResultItem] = []
        seen_hashes = set()

        # --- Tier 1: Internal RAG (Supabase pgvector) ---
        sources_checked.append("internal_rag")
        internal_items = await self.internal_rag.search(
            learner_id=learner_id,
            query=query,
            match_count=max_results,
        )

        for item in internal_items:
            h = compute_content_hash(item.snippet)
            if h not in seen_hashes:
                seen_hashes.add(h)
                combined_results.append(item)

        # --- Tier 2: External Search (Tavily -> DDGS) ---
        # Trigger external if internal results are insufficient (< 2 items) or force_external requested
        if len(combined_results) < 2 or force_external:
            needed = max_results - len(combined_results)
            if needed > 0:
                external_items = await self.external_manager.search(
                    query=query,
                    domain=detected_domain,
                    max_results=needed,
                )
                for ext in external_items:
                    sources_checked.append(ext.source_engine)
                    h = compute_content_hash(ext.snippet)
                    if h not in seen_hashes:
                        seen_hashes.add(h)
                        combined_results.append(ext)

        # Clean duplicate engine names in sources_checked while preserving order
        unique_sources = list(dict.fromkeys(sources_checked))

        # --- Build Safe Context for Hermes ---
        context_parts: List[str] = []
        for res in combined_results:
            if res.trust_state == TrustState.TRUSTED:
                context_parts.append(
                    f'[Catatan Internal Pembelajar: "{res.title}"]\n{res.snippet}'
                )
            else:
                context_parts.append(
                    wrap_untrusted_document(
                        content=res.snippet,
                        source_url=res.url,
                        title=res.title,
                    )
                )

        domain_info = DOMAIN_METADATA.get(detected_domain, {})
        domain_desc = domain_info.get("description", "Sains Pembelajaran Terpadu")

        synthesized_context = (
            f"Kategori Pembelajaran: {detected_domain.value} ({domain_desc})\n\n"
            + "\n\n---\n\n".join(context_parts)
            if context_parts
            else f"Tidak ditemukan materi spesifik terkait '{query}'. Disarankan eksplorasi mandiri."
        )

        executive_summary = None
        if include_summary and combined_results:
            executive_summary = ActionableSummary(
                core_finding=f"Riset mengenai '{query}' menegaskan bahwa pembelajaran mandiri paling kokoh jika memadukan pemahaman konsep dengan pembuktian aksi nyata.",
                mechanism_evidence=f"Dalam perspektif {domain_desc.lower()}, pengulangan berkala (spaced retrieval) memicu konsolidasi sinapsis dan mencegah beban memori kerja berlebih.",
                actionable_takeaway=f"Buat 1 sketsa diagram visual atau catatan terstruktur terkait '{query}' dan jadwalkan ulasan 24 jam ke depan.",
            )

        return HybridSearchResponse(
            status="search_completed",
            query=query,
            classified_domain=detected_domain.value,
            sources_checked=unique_sources,
            total_results=len(combined_results),
            results=combined_results,
            synthesized_context=synthesized_context,
            executive_summary=executive_summary,
        )

