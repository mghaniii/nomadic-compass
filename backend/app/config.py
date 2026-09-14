"""
Nomadic Compass: Backend Settings & Configuration
Master Specification v2.5.0 - Section 3.1 & 4
"""

import os
import json
from functools import lru_cache
from typing import List
from pydantic import BaseModel, Field


class Settings(BaseModel):
    # Server configuration
    environment: str = Field(default_factory=lambda: os.getenv("ENVIRONMENT", "development"))
    host: str = Field(default_factory=lambda: os.getenv("HOST", "0.0.0.0"))
    port: int = Field(default_factory=lambda: int(os.getenv("PORT", "8000")))
    cors_origins: List[str] = Field(default_factory=lambda: (
        json.loads(os.getenv("CORS_ORIGINS"))
        if os.getenv("CORS_ORIGINS")
        else ["http://localhost:3000", "http://127.0.0.1:3000"]
    ))

    # Supabase (Source of Truth)
    supabase_url: str = Field(default_factory=lambda: os.getenv("NEXT_PUBLIC_SUPABASE_URL", ""))
    supabase_service_role_key: str = Field(default_factory=lambda: os.getenv("SUPABASE_SERVICE_ROLE_KEY", ""))

    # Cost Safety (Free-Tier-First)
    allow_paid_llm_fallback: bool = Field(default_factory=lambda: os.getenv("ALLOW_PAID_LLM_FALLBACK", "false").lower() == "true")

    # Provider A: Cloudflare Workers AI
    cloudflare_account_id: str = Field(default_factory=lambda: os.getenv("CLOUDFLARE_ACCOUNT_ID", ""))
    cloudflare_api_token: str = Field(default_factory=lambda: os.getenv("CLOUDFLARE_API_TOKEN", ""))
    cloudflare_ai_model: str = Field(default_factory=lambda: os.getenv("CLOUDFLARE_AI_MODEL", "@cf/zai-org/glm-4.7-flash"))
    cloudflare_vision_model: str = Field(default_factory=lambda: os.getenv("CLOUDFLARE_VISION_MODEL", "@cf/google/gemma-4-26b-a4b-it"))

    # Provider B: Google Gemini API
    gemini_api_key: str = Field(default_factory=lambda: os.getenv("GEMINI_API_KEY", ""))
    gemini_model: str = Field(default_factory=lambda: os.getenv("GEMINI_MODEL", "gemini-2.0-flash"))

    # Provider C: Groq Free Tier
    groq_api_key: str = Field(default_factory=lambda: os.getenv("GROQ_API_KEY", ""))
    groq_model: str = Field(default_factory=lambda: os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile"))
    groq_stt_model: str = Field(default_factory=lambda: os.getenv("GROQ_STT_MODEL", "whisper-large-v3-turbo"))

    # Azure OpenAI Embedding Pipeline (1536D)
    azure_openai_api_key: str = Field(default_factory=lambda: os.getenv("AZURE_OPENAI_API_KEY", ""))
    azure_openai_endpoint: str = Field(default_factory=lambda: os.getenv("AZURE_OPENAI_ENDPOINT", ""))
    azure_openai_embedding_deployment_name: str = Field(default_factory=lambda: os.getenv("AZURE_OPENAI_EMBEDDING_DEPLOYMENT_NAME", "text-embedding-3-small"))
    azure_openai_api_version: str = Field(default_factory=lambda: os.getenv("AZURE_OPENAI_API_VERSION", "2024-02-01"))

    # Search Engine
    tavily_api_key: str = Field(default_factory=lambda: os.getenv("TAVILY_API_KEY", ""))


@lru_cache()
def get_settings() -> Settings:
    """Returns cached application settings loaded from environment variables."""
    return Settings()
