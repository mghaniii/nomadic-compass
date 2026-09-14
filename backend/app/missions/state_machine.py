"""
Nomadic Compass: Mission State Machine & Idempotency Engine
Master Specification v2.5.0 - Section 6.2 & 6.3

Enforces strict lifecycle rules for Missions and Proof Verification:
- Deterministic state transitions with validation.
- Idempotency key generation preventing duplicate background triggers.
- Prevents invalid or illegal jumps across state boundaries.
"""

import hashlib
from typing import Dict, Set
from .models import MissionStatus, ProofStatus


class InvalidStateTransitionError(Exception):
    """Raised when an illegal lifecycle transition is attempted."""
    pass


# Strict Mission Transition Matrix (PRD §6.2)
MISSION_TRANSITIONS: Dict[MissionStatus, Set[MissionStatus]] = {
    MissionStatus.DRAFT: {
        MissionStatus.SCHEDULED,
        MissionStatus.QUEUED,
        MissionStatus.CANCELLED,
    },
    MissionStatus.SCHEDULED: {
        MissionStatus.QUEUED,
        MissionStatus.CANCELLED,
    },
    MissionStatus.QUEUED: {
        MissionStatus.SENT,
        MissionStatus.FAILED,
    },
    MissionStatus.SENT: {
        MissionStatus.IN_PROGRESS,
        MissionStatus.FAILED,
    },
    MissionStatus.IN_PROGRESS: {
        MissionStatus.AWAITING_PROOF,
        MissionStatus.AWAITING_REFLECTION,
        MissionStatus.COMPLETED,
        MissionStatus.CANCELLED,
        MissionStatus.FAILED,
    },
    MissionStatus.AWAITING_PROOF: {
        MissionStatus.IN_PROGRESS,
        MissionStatus.COMPLETED,
        MissionStatus.CANCELLED,
        MissionStatus.FAILED,
    },
    MissionStatus.AWAITING_REFLECTION: {
        MissionStatus.COMPLETED,
        MissionStatus.CANCELLED,
        MissionStatus.FAILED,
    },
    # Terminal states
    MissionStatus.COMPLETED: set(),
    MissionStatus.CANCELLED: set(),
    MissionStatus.FAILED: set(),
}

# Strict Proof Verification Transition Matrix (PRD §6.5)
PROOF_TRANSITIONS: Dict[ProofStatus, Set[ProofStatus]] = {
    ProofStatus.UPLOADED: {
        ProofStatus.SCANNING,
        ProofStatus.FAILED,
    },
    ProofStatus.SCANNING: {
        ProofStatus.VISION_PROCESSING,
        ProofStatus.FAILED,
    },
    ProofStatus.VISION_PROCESSING: {
        ProofStatus.AWAITING_ANSWER,
        ProofStatus.INCONCLUSIVE,
        ProofStatus.REJECTED,
        ProofStatus.FAILED,
    },
    ProofStatus.AWAITING_ANSWER: {
        ProofStatus.VERIFIED,
        ProofStatus.REJECTED,
        ProofStatus.INCONCLUSIVE,
        ProofStatus.FAILED,
    },
    # Terminal states
    ProofStatus.VERIFIED: set(),
    ProofStatus.REJECTED: set(),
    ProofStatus.INCONCLUSIVE: set(),
    ProofStatus.FAILED: set(),
}


def validate_mission_transition(current_status: MissionStatus, target_status: MissionStatus) -> None:
    """
    Validates that current_status can transition to target_status.
    Raises InvalidStateTransitionError if transition is illegal.
    """
    if current_status == target_status:
        return  # Idempotent no-op

    allowed_targets = MISSION_TRANSITIONS.get(current_status, set())
    if target_status not in allowed_targets:
        raise InvalidStateTransitionError(
            f"Transisi status misi ilegal: '{current_status.value}' tidak dapat diubah menjadi '{target_status.value}' (PRD §6.2)."
        )


def validate_proof_transition(current_status: ProofStatus, target_status: ProofStatus) -> None:
    """
    Validates that current_status of proof can transition to target_status.
    Raises InvalidStateTransitionError if transition is illegal.
    """
    if current_status == target_status:
        return  # Idempotent no-op

    allowed_targets = PROOF_TRANSITIONS.get(current_status, set())
    if target_status not in allowed_targets:
        raise InvalidStateTransitionError(
            f"Transisi status bukti karya ilegal: '{current_status.value}' tidak dapat diubah menjadi '{target_status.value}' (PRD §6.5)."
        )


def generate_mission_idempotency_key(
    learner_id: str,
    mission_type: str,
    topic_id: str = "",
    date_window: str = "",
) -> str:
    """
    Generates a deterministic unique idempotency key (PRD §6.3)
    to prevent duplicate mission dispatches for the same topic/day.
    """
    raw_payload = f"{learner_id}:{mission_type}:{topic_id}:{date_window}"
    digest = hashlib.sha256(raw_payload.encode("utf-8")).hexdigest()[:16]
    return f"msn:{mission_type}:{digest}"
