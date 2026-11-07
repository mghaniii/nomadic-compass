from typing import Annotated, Optional

from pydantic import BaseModel, ConfigDict, Field


Score = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False, strict=True)]


class SentimentPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    state: str = Field(default="Tenang", max_length=50)
    calm_score: int = Field(default=85, ge=0, le=100)
    cognitive_friction_detected: bool = Field(default=False)


class HermesEvaluation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    score: Score
    confidence: Score
    critical_misconception: bool
    feedback: str = Field(min_length=1, max_length=2000)
    covered_subtopics: list[str] = Field(default_factory=list, max_length=30)
    sentiment: Optional[SentimentPayload] = None


class TrustedEvaluation(HermesEvaluation):
    model_config = ConfigDict(extra="forbid")

    engine: str = "nousresearch-hermes"
    engine_version: str = "v2026.9.14"
    run_id: str = Field(min_length=1, max_length=255)