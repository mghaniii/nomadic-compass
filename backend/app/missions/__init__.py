"""
Nomadic Compass: Proactive Missions & 3-Layer Proof Verification (Nglakoni)
Master Specification v2.5.0 - Chapter 6

Philosophy:
- Ngerti -> Ngroso -> Nglakoni
- Human-Centric AI: Learner is the center of the system, Hermes is the compass/pamong.
- 3-Layer Proof Verification: Vision Pre-Filter -> Structured Rubric -> Socratic Cross-Examination.
- Resilient State Machine & Idempotency.
- OCR Prompt Injection Defense & Concurrency Version Locking.
"""

from .models import (
    MissionCategory,
    MissionStatus,
    ProofStatus,
    ProofRubricEvaluation,
    Mission,
    ProofAttempt,
)
from .state_machine import (
    InvalidStateTransitionError,
    validate_mission_transition,
    validate_proof_transition,
    generate_mission_idempotency_key,
)
from .proof_verifier import (
    ProofVerifier,
    VisionRoutingError,
    sanitize_ocr_prompt_injection,
)
from .mission_service import MissionService

__all__ = [
    "MissionCategory",
    "MissionStatus",
    "ProofStatus",
    "ProofRubricEvaluation",
    "Mission",
    "ProofAttempt",
    "InvalidStateTransitionError",
    "validate_mission_transition",
    "validate_proof_transition",
    "generate_mission_idempotency_key",
    "ProofVerifier",
    "VisionRoutingError",
    "sanitize_ocr_prompt_injection",
    "MissionService",
]
