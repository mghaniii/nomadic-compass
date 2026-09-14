"""
Nomadic Compass: Agent Hermes FastAPI Application Entrypoint
Master Specification v2.5.0 - Section 3.1 & 4
"""

from contextlib import asynccontextmanager
from typing import AsyncGenerator, Dict, Any
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Startup and shutdown lifecycle events."""
    settings = get_settings()
    print(f"🧭 [Agent Hermes] Starting up in {settings.environment} mode...")
    print(f"🛡️ [Agent Hermes] Free-Tier-First policy: ALLOW_PAID_LLM_FALLBACK={settings.allow_paid_llm_fallback}")
    yield
    print("🧭 [Agent Hermes] Shutting down cleanly.")


settings = get_settings()

app = FastAPI(
    title="Nomadic Compass - Agent Hermes",
    description="Personal Learning Command Center & Agentic Heutagogy Engine",
    version="2.5.0",
    lifespan=lifespan,
)

# CORS Middleware to allow Next.js frontend requests
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register Agent Hermes API Router
from app.api.agent_router import router as agent_router
app.include_router(agent_router)


@app.get("/", tags=["General"])
async def root() -> Dict[str, Any]:
    """Root metadata endpoint."""
    return {
        "name": "Nomadic Compass - Agent Hermes",
        "description": "Personal Learning Command Center & Agentic Heutagogy System",
        "version": "2.5.0",
        "status": "active",
    }


@app.get("/health", tags=["Monitoring"])
async def healthcheck() -> Dict[str, Any]:
    """Healthcheck endpoint for orchestrator and container probes."""
    cfg = get_settings()
    return {
        "status": "healthy",
        "service": "agent-hermes",
        "version": "2.5.0",
        "environment": cfg.environment,
        "llm_gateway": {
            "cloudflare_configured": bool(cfg.cloudflare_api_token and cfg.cloudflare_account_id),
            "gemini_configured": bool(cfg.gemini_api_key),
            "groq_configured": bool(cfg.groq_api_key),
            "allow_paid_fallback": cfg.allow_paid_llm_fallback,
        },
        "azure_embedding": {
            "configured": bool(cfg.azure_openai_api_key and cfg.azure_openai_endpoint),
            "model": cfg.azure_openai_embedding_deployment_name,
            "dimensions": 1536,
        },
        "supabase": {
            "configured": bool(cfg.supabase_url and cfg.supabase_service_role_key),
        },
    }


@app.get("/api/v1/ping", tags=["Monitoring"])
async def ping() -> Dict[str, str]:
    """Fast ping endpoint for Next.js heartbeat."""
    return {"message": "pong"}
