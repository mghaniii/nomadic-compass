"""
Nomadic Compass: Proactive Mission & Proof Models
Master Specification v2.5.0 - Section 6.1, 6.2, & 6.5

Data models and schemas matching migration 024_nomadic_compass_core.sql:
- missions table
- proof_attempts table
- Rubric evaluation for Layer 2 proof verification
"""

from datetime import datetime, timezone
from enum import Enum
from typing import Dict, Any, List, Optional
from pydantic import BaseModel, Field


class MissionCategory(str, Enum):
    """Four core mission archetypes defined in PRD §6.1."""
    MEMORY_FOG_SALVAGE = "memory_fog_salvage"
    NGLAKONI_PHYSICAL_PROOF = "nglakoni_physical_proof"
    CIRCADIAN_RECALIBRATION = "circadian_recalibration"
    TRI_PUSAT_SOCIAL_SYNC = "tri_pusat_social_sync"


class MissionStatus(str, Enum):
    """Lifecycle states of a learning mission (PRD §6.2)."""
    DRAFT = "draft"
    SCHEDULED = "scheduled"
    QUEUED = "queued"
    SENT = "sent"
    IN_PROGRESS = "in_progress"
    AWAITING_PROOF = "awaiting_proof"
    AWAITING_REFLECTION = "awaiting_reflection"
    COMPLETED = "completed"
    CANCELLED = "cancelled"
    FAILED = "failed"


class ProofStatus(str, Enum):
    """Lifecycle states of action proof verification (PRD §6.5)."""
    UPLOADED = "uploaded"
    SCANNING = "scanning"
    VISION_PROCESSING = "vision_processing"
    AWAITING_ANSWER = "awaiting_answer"
    VERIFIED = "verified"
    REJECTED = "rejected"
    INCONCLUSIVE = "inconclusive"
    FAILED = "failed"


class ProofRubricEvaluation(BaseModel):
    """Layer 2 structured rubric evaluation schema (PRD §6.4)."""
    visual_relevance: float = Field(
        ...,
        ge=0.0,
        le=1.0,
        description="Tingkat relevansi visual terhadap konsep yang dipelajari (0.0 - 1.0)."
    )
    detected_elements: List[str] = Field(
        default_factory=list,
        description="Daftar artefak/elemen nyata yang teridentifikasi dalam foto/sketsa."
    )
    missing_requirements: List[str] = Field(
        default_factory=list,
        description="Syarat bukti karya yang belum terpenuhi atau kurang jelas."
    )
    observations: str = Field(
        default="",
        description="Catatan observasi objektif AI atas hasil karya fisik."
    )
    confidence: float = Field(
        default=0.85,
        ge=0.0,
        le=1.0,
        description="Keyakinan evaluasi AI atas keaslian artefak belajar."
    )


class Mission(BaseModel):
    """Represents a proactive mission assigned to a learner."""
    id: str = Field(..., description="UUID misi unik.")
    learner_id: str = Field(..., description="UUID pembelajar pemilik misi.")
    topic_id: Optional[str] = Field(default=None, description="UUID topik terkait jika ada.")
    mission_type: MissionCategory = Field(..., description="Kategori misi tindakan.")
    title: str = Field(..., min_length=3, max_length=200, description="Judul ringkas misi.")
    description: str = Field(default="", max_length=1000, description="Instruksi panduan tindakan nyata.")
    status: MissionStatus = Field(default=MissionStatus.DRAFT, description="Status siklus hidup misi.")
    idempotency_key: Optional[str] = Field(default=None, description="Kunci unik anti-duplikasi.")
    scheduled_at: Optional[datetime] = None
    due_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class ProofAttempt(BaseModel):
    """Represents a learner's proof submission attempt (Nglakoni action artifact)."""
    id: str = Field(..., description="UUID percobaan bukti.")
    mission_id: str = Field(..., description="UUID misi terkait.")
    learner_id: str = Field(..., description="UUID pembelajar pengunggah.")
    version: int = Field(default=1, ge=1, description="Nomor versi bukti untuk penanganan konkurensi (PRD §6.7).")
    media_url: str = Field(..., description="URL gambar/foto artefak bukti karya nyata.")
    media_type: str = Field(default="image", description="Tipe media: image/document.")
    ocr_text: Optional[str] = Field(default=None, description="Teks hasil OCR yang sudah disanitasi dari prompt injection.")
    ocr_provider: Optional[str] = Field(default=None, description="Provider pengenal teks visual.")
    rubric_evaluation: Optional[ProofRubricEvaluation] = Field(default=None, description="Hasil evaluasi rubrik Layer 2.")
    socratic_question: Optional[str] = Field(default=None, description="Pertanyaan konfirmasi Layer 3 dari Hermes.")
    socratic_answer: Optional[str] = Field(default=None, description="Jawaban reflektif pembelajar.")
    status: ProofStatus = Field(default=ProofStatus.UPLOADED, description="Status verifikasi bukti.")
    rejection_reason: Optional[str] = Field(default=None, description="Alasan penolakan bukti jika tidak memenuhi kriteria.")
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
