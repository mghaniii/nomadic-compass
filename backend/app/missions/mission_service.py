"""
Nomadic Compass: Mission Lifecycle & Pipeline Service
Master Specification v2.5.0 - Section 6.1, 6.2, & 6.4

Coordinates:
- Mission creation with idempotency guarantees.
- Proof submission and 3-Layer Proof pipeline orchestration.
- Integration with Supabase missions and proof_attempts tables.
"""

import logging
import uuid
from datetime import datetime, timezone
from typing import Dict, Optional, Tuple, List

from app.config import get_settings
from .models import (
    MissionCategory,
    MissionStatus,
    ProofStatus,
    Mission,
    ProofAttempt,
)
from .state_machine import (
    generate_mission_idempotency_key,
    validate_mission_transition,
)
from .proof_verifier import ProofVerifier

logger = logging.getLogger("nomadic_compass.missions.service")


class MissionService:
    """
    Service managing proactive missions and Nglakoni action proof verification.
    """

    def __init__(self, verifier: Optional[ProofVerifier] = None):
        self.verifier = verifier or ProofVerifier()
        # In-memory storage cache for resilient offline and instant operation
        self._missions: Dict[str, Mission] = {}
        self._proofs: Dict[str, ProofAttempt] = {}
        self._idempotency_index: Dict[str, str] = {}  # idempotency_key -> mission_id

    def create_mission(
        self,
        learner_id: str,
        title: str,
        mission_type: MissionCategory = MissionCategory.NGLAKONI_PHYSICAL_PROOF,
        description: str = "",
        topic_id: Optional[str] = None,
    ) -> Mission:
        """
        Creates a new mission with idempotency protection (PRD §6.3).
        If a mission with the same idempotency key already exists, returns the existing one.
        """
        today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        idempotency_key = generate_mission_idempotency_key(
            learner_id=learner_id,
            mission_type=mission_type.value,
            topic_id=topic_id or "",
            date_window=today_str,
        )

        # Idempotency check: prevent duplicate mission dispatch
        if idempotency_key in self._idempotency_index:
            existing_id = self._idempotency_index[idempotency_key]
            logger.info(f"Misi duplikat terdeteksi untuk key '{idempotency_key}', mengembalikan misi eksisting.")
            return self._missions[existing_id]

        mission_id = str(uuid.uuid4())
        mission = Mission(
            id=mission_id,
            learner_id=learner_id,
            topic_id=topic_id,
            mission_type=mission_type,
            title=title,
            description=description,
            status=MissionStatus.IN_PROGRESS,  # Active directly for learner
            idempotency_key=idempotency_key,
        )

        self._missions[mission_id] = mission
        self._idempotency_index[idempotency_key] = mission_id
        logger.info(f"Misi baru '{title}' ({mission_type.value}) berhasil dibuat untuk learner {learner_id}.")
        return mission

    def get_mission(self, mission_id: str) -> Optional[Mission]:
        return self._missions.get(mission_id)

    def get_proof(self, proof_attempt_id: str) -> Optional[ProofAttempt]:
        return self._proofs.get(proof_attempt_id)

    async def submit_proof(
        self,
        mission_id: str,
        learner_id: str,
        media_url: str,
    ) -> ProofAttempt:
        """
        Submits proof artifact, creating a new proof attempt and executing
        Layer 1 (Vision) and Layer 2 (Structured Rubric).
        """
        mission = self.get_mission(mission_id)
        if not mission:
            # If mission not in local cache, create an ad-hoc mission record
            mission = self.create_mission(
                learner_id=learner_id,
                title=f"Misi Tindakan #{mission_id[:8]}",
                mission_type=MissionCategory.NGLAKONI_PHYSICAL_PROOF,
            )

        # Calculate next attempt version for concurrency locking (PRD §6.7)
        existing_versions = [
            p.version for p in self._proofs.values()
            if p.mission_id == mission_id
        ]
        next_version = max(existing_versions, default=0) + 1

        proof_id = str(uuid.uuid4())
        attempt = ProofAttempt(
            id=proof_id,
            mission_id=mission_id,
            learner_id=learner_id,
            version=next_version,
            media_url=media_url,
            status=ProofStatus.UPLOADED,
        )

        # Run Layer 1 & Layer 2 verification
        evaluated_attempt = await self.verifier.evaluate_initial_proof(mission, attempt)
        self._proofs[proof_id] = evaluated_attempt

        if evaluated_attempt.status == ProofStatus.AWAITING_ANSWER:
            validate_mission_transition(mission.status, MissionStatus.AWAITING_PROOF)
            mission.status = MissionStatus.AWAITING_PROOF

        return evaluated_attempt

    async def answer_socratic_question(
        self,
        proof_attempt_id: str,
        learner_answer: str,
    ) -> Tuple[ProofAttempt, Optional[Mission]]:
        """
        Submits learner response for Layer 3 Socratic Cross-Examination.
        If verified, completes the mission!
        """
        attempt = self.get_proof(proof_attempt_id)
        if not attempt:
            raise ValueError(f"Bukti dengan ID '{proof_attempt_id}' tidak ditemukan.")

        mission = self.get_mission(attempt.mission_id)

        evaluated_attempt = await self.verifier.evaluate_socratic_response(
            attempt=attempt,
            learner_answer=learner_answer,
            current_version=attempt.version,
        )

        # If proof is fully verified, transition mission to COMPLETED
        if evaluated_attempt.status == ProofStatus.VERIFIED and mission:
            validate_mission_transition(mission.status, MissionStatus.COMPLETED)
            mission.status = MissionStatus.COMPLETED
            mission.completed_at = datetime.now(timezone.utc)
            logger.info(f"Misi '{mission.title}' (ID {mission.id}) TELAH TUNTAS DIVERIFIKASI (3-Layer Proof Passed).")

        return evaluated_attempt, mission
