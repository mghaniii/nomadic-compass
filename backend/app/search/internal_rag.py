"""
Nomadic Compass: Internal RAG Retrieval Service (Tier 1)
Master Specification v2.5.0 - Section 5.1, 5.2, & 5.3

Retrieves knowledge chunks from Supabase pgvector (1536D)
using Azure OpenAI text-embedding-3-small embeddings.
All searches are strictly isolated per learner_id.
"""

import logging
from typing import List, Optional
import httpx
from openai import AsyncAzureOpenAI
from supabase import create_client, Client

from app.config import get_settings
from .security import TrustState
from .external_search import SearchResultItem

logger = logging.getLogger("nomadic_compass.search.internal_rag")


class InternalRAGClient:
    """
    Client for learner-isolated semantic vector retrieval from Supabase.
    Generates 1536D query embedding via Azure OpenAI text-embedding-3-small.
    """

    def __init__(
        self,
        supabase_client: Optional[Client] = None,
        azure_client: Optional[AsyncAzureOpenAI] = None,
    ):
        settings = get_settings()
        self.supabase_url = settings.supabase_url
        self.supabase_key = settings.supabase_service_role_key

        self._supabase = supabase_client
        self._azure = azure_client

        self.azure_api_key = settings.azure_openai_api_key
        # Strip trailing slashes to prevent //openai duplicate paths
        self.azure_endpoint = settings.azure_openai_endpoint.rstrip("/") if settings.azure_openai_endpoint else ""
        self.deployment_name = settings.azure_openai_embedding_deployment_name or "text-embedding-3-small"
        self.api_version = settings.azure_openai_api_version or "2024-02-01"

    def get_supabase(self) -> Optional[Client]:
        if self._supabase:
            return self._supabase
        if self.supabase_url and self.supabase_key:
            try:
                self._supabase = create_client(self.supabase_url, self.supabase_key)
                return self._supabase
            except Exception as e:
                logger.warning(f"Gagal inisialisasi Supabase client: {e}")
        return None

    def get_azure(self) -> Optional[AsyncAzureOpenAI]:
        if self._azure:
            return self._azure
        if self.azure_api_key and self.azure_endpoint:
            try:
                self._azure = AsyncAzureOpenAI(
                    api_key=self.azure_api_key,
                    azure_endpoint=self.azure_endpoint,
                    api_version=self.api_version,
                )
                return self._azure
            except Exception as e:
                logger.warning(f"Gagal inisialisasi Azure OpenAI client: {e}")
        return None

    async def generate_embedding(self, text: str) -> Optional[List[float]]:
        """Generates 1536D embedding using Azure OpenAI text-embedding-3-small."""
        client = self.get_azure()
        if not client:
            return None

        try:
            response = await client.embeddings.create(
                input=text,
                model=self.deployment_name,
            )
            if response.data and len(response.data) > 0:
                return response.data[0].embedding
        except Exception as e:
            logger.warning(f"Azure OpenAI embedding generation failed: {e}")
            # Try fallback to 2024-12-01-preview or 2024-02-01 if version mismatch
            try:
                fallback_version = "2024-12-01-preview" if self.api_version == "2024-02-01" else "2024-02-01"
                fallback_client = AsyncAzureOpenAI(
                    api_key=self.azure_api_key,
                    azure_endpoint=self.azure_endpoint,
                    api_version=fallback_version,
                )
                fb_resp = await fallback_client.embeddings.create(
                    input=text,
                    model=self.deployment_name,
                )
                if fb_resp.data and len(fb_resp.data) > 0:
                    return fb_resp.data[0].embedding
            except Exception as fb_err:
                logger.warning(f"Azure OpenAI fallback version also failed: {fb_err}")

        return None

    async def search(
        self,
        learner_id: str,
        query: str,
        match_threshold: float = 0.65,
        match_count: int = 3,
        precomputed_embedding: Optional[List[float]] = None,
    ) -> List[SearchResultItem]:
        """
        Executes RPC match_knowledge_chunks on Supabase pgvector.
        Enforces strict learner isolation (filter_learner_id).
        """
        supabase = self.get_supabase()
        if not supabase:
            logger.info("Supabase client belum aktif, melewati internal RAG.")
            return []

        embedding = precomputed_embedding or await self.generate_embedding(query)
        if not embedding:
            logger.info("Query embedding tidak dapat dibuat, melewati internal RAG.")
            return []

        try:
            # Call RPC match_knowledge_chunks defined in 024_nomadic_compass_core.sql
            rpc_params = {
                "query_embedding": embedding,
                "match_threshold": match_threshold,
                "match_count": match_count,
                "filter_learner_id": learner_id,
            }
            res = supabase.rpc("match_knowledge_chunks", rpc_params).execute()

            results: List[SearchResultItem] = []
            for row in res.data or []:
                content = row.get("content", "")
                similarity = float(row.get("similarity", 0.8))
                meta = row.get("metadata", {}) or {}
                title = meta.get("title", f"Catatan Internal Pembelajar (Index #{row.get('chunk_index', 0)})")
                source_url = meta.get("source_url", f"internal://corpus/{row.get('source_id', '')}")

                results.append(
                    SearchResultItem(
                        title=title,
                        url=source_url,
                        snippet=content,
                        source_engine="internal_rag",
                        trust_state=TrustState.TRUSTED,
                        domain=meta.get("domain", "learning_sciences"),
                        score=round(similarity, 3),
                    )
                )

            return results

        except Exception as e:
            logger.warning(f"RPC match_knowledge_chunks error: {e}")
            return []
