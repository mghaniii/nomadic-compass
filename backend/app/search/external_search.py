"""
Nomadic Compass: External Multi-Tier Search Engine
Master Specification v2.5.0 - Section 5.1 & 5.7

Architecture:
- Tier 2 Primary: Tavily Search API
- Tier 2 Fallback: DuckDuckGo (DDGS) Best-Effort Fallback
- Security: All URLs validated against SSRF; all snippets sanitized against Prompt Injection.
- Free-Tier-First: Zero paid fallback.
"""

import logging
from typing import List, Optional
from urllib.parse import parse_qs, unquote, urlparse
from pydantic import BaseModel, Field
import httpx
from bs4 import BeautifulSoup

from app.config import get_settings
from .security import (
    TrustState,
    validate_url_ssrf,
    neutralize_prompt_injection,
    SSRFSecurityError,
)
from .domain_taxonomy import (
    LearningDomain,
    enrich_search_query,
    classify_query_domain,
)

logger = logging.getLogger("nomadic_compass.search.external")


class SearchResultItem(BaseModel):
    title: str = Field(..., description="Judul dokumen atau sumber referensi.")
    url: str = Field(..., description="URL kanonikal sumber.")
    snippet: str = Field(..., description="Cuplikan ringkas konten yang sudah disanitasi.")
    source_engine: str = Field(..., description="Mesin pencari yang menghasilkan data: 'tavily' | 'duckduckgo' | 'internal_rag'.")
    trust_state: TrustState = Field(default=TrustState.UNVERIFIED, description="Status kepercayaan dokumen.")
    domain: str = Field(default="general", description="Kategori domain sains pembelajaran.")
    score: float = Field(default=0.8, ge=0.0, le=1.0, description="Estimasi skor relevansi dokumen.")


class SearchProviderError(Exception):
    """Raised when an external search provider fails or runs out of quota."""
    pass


class TavilySearchClient:
    """Client for Tavily Search API (Tier 2 Primary)."""

    def __init__(self, api_key: Optional[str] = None):
        self.api_key = api_key or get_settings().tavily_api_key
        self.endpoint = "https://api.tavily.com/search"

    async def search(self, query: str, max_results: int = 3) -> List[SearchResultItem]:
        if not self.api_key:
            raise SearchProviderError("TAVILY_API_KEY tidak dikonfigurasi. Mengalihkan ke DDGS fallback.")

        payload = {
            "api_key": self.api_key,
            "query": query,
            "search_depth": "basic",
            "max_results": max_results,
            "include_answer": False,
        }

        try:
            async with httpx.AsyncClient(timeout=6.0) as client:
                response = await client.post(self.endpoint, json=payload)
                if response.status_code == 429:
                    raise SearchProviderError("Tavily rate limit / kuota free tier habis (429).")
                if response.status_code != 200:
                    raise SearchProviderError(f"Tavily API error: HTTP {response.status_code}")

                data = response.json()
                results: List[SearchResultItem] = []

                for item in data.get("results", []):
                    raw_url = item.get("url", "")
                    try:
                        valid_url = validate_url_ssrf(raw_url)
                    except SSRFSecurityError as e:
                        logger.warning(f"URL dari Tavily diabaikan karena SSRF: {raw_url} ({e})")
                        continue

                    title = item.get("title", "Dokumen Tanpa Judul").strip()
                    raw_snippet = item.get("content", "")
                    clean_snippet = neutralize_prompt_injection(raw_snippet)
                    score = float(item.get("score", 0.85))

                    results.append(
                        SearchResultItem(
                            title=title,
                            url=valid_url,
                            snippet=clean_snippet,
                            source_engine="tavily",
                            trust_state=TrustState.UNVERIFIED,
                            score=min(max(score, 0.0), 1.0),
                        )
                    )

                return results

        except httpx.RequestError as e:
            raise SearchProviderError(f"Koneksi ke Tavily gagal: {str(e)}")


class DuckDuckGoSearchClient:
    """
    Client for DuckDuckGo HTML search (Tier 2 Fallback).
    PRD §5.1: Best-effort fallback without paid guarantee.
    """

    def __init__(self):
        self.endpoint = "https://html.duckduckgo.com/html/"
        self.headers = {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
            ),
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.5",
        }

    async def search(self, query: str, max_results: int = 3) -> List[SearchResultItem]:
        try:
            async with httpx.AsyncClient(timeout=6.0, follow_redirects=True) as client:
                response = await client.post(
                    self.endpoint,
                    data={"q": query},
                    headers=self.headers,
                )
                if response.status_code != 200:
                    logger.warning(f"DuckDuckGo HTML returned status {response.status_code}")
                    return []

                soup = BeautifulSoup(response.text, "html.parser")
                results: List[SearchResultItem] = []

                # Find result snippets in DuckDuckGo HTML layout
                result_elements = soup.find_all("div", class_="result")
                for el in result_elements:
                    if len(results) >= max_results:
                        break

                    title_el = el.find("a", class_="result__url") or el.find("a", class_="result__a")
                    snippet_el = el.find("a", class_="result__snippet")

                    if not title_el:
                        continue

                    raw_url = title_el.get("href", "")
                    # Clean DuckDuckGo redirect wrapper /l/?uddg=...
                    if "/uddg=" in raw_url:
                        parsed_redirect = parse_qs(urlparse(raw_url).query)
                        uddg = parsed_redirect.get("uddg")
                        if uddg:
                            raw_url = unquote(uddg[0])

                    try:
                        valid_url = validate_url_ssrf(raw_url)
                    except SSRFSecurityError:
                        continue

                    title = title_el.get_text(strip=True) or "Dokumen Web"
                    raw_snippet = snippet_el.get_text(strip=True) if snippet_el else ""
                    clean_snippet = neutralize_prompt_injection(raw_snippet)

                    if clean_snippet:
                        results.append(
                            SearchResultItem(
                                title=title,
                                url=valid_url,
                                snippet=clean_snippet,
                                source_engine="duckduckgo",
                                trust_state=TrustState.UNVERIFIED,
                                score=0.75,
                            )
                        )

                return results

        except Exception as e:
            logger.warning(f"DuckDuckGo search fallback gagal dieksekusi: {str(e)}")
            return []


class ExternalSearchManager:
    """
    Coordinates Tier 2 external search with failover:
    Tavily (Primary) -> DuckDuckGo (Fallback).
    """

    def __init__(
        self,
        tavily_client: Optional[TavilySearchClient] = None,
        ddg_client: Optional[DuckDuckGoSearchClient] = None,
    ):
        self.tavily = tavily_client or TavilySearchClient()
        self.ddg = ddg_client or DuckDuckGoSearchClient()

    async def search(
        self,
        query: str,
        domain: LearningDomain = LearningDomain.ALL,
        max_results: int = 3,
    ) -> List[SearchResultItem]:
        # Enrich query with domain keywords (psychology, neuroscience, heutagogy)
        enriched_query, _ = enrich_search_query(query, domain)
        detected_domain = domain.value if domain != LearningDomain.ALL else classify_query_domain(query).value

        # 1. Attempt Primary: Tavily
        try:
            results = await self.tavily.search(enriched_query, max_results=max_results)
            if results:
                for r in results:
                    r.domain = detected_domain
                return results
            logger.info("Tavily menghasilkan 0 hasil, beralih ke DuckDuckGo...")
        except SearchProviderError as e:
            logger.info(f"Tavily unavailable ({e}). Mengaktifkan DuckDuckGo best-effort fallback...")

        # 2. Attempt Fallback: DuckDuckGo
        ddg_results = await self.ddg.search(enriched_query, max_results=max_results)
        for r in ddg_results:
            r.domain = detected_domain
        return ddg_results
