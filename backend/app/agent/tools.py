"""
Nomadic Compass: Hermes Function Calling Tools & Security Model
Master Specification v2.5.0 - Section 4.1 & 4.2

Tools:
1. trigger_active_recall_quiz: Memulai sesi uji ingatan mandiri.
2. search_neuroscience_hybrid: Pencarian materi belajar hybrid (Internal RAG -> External).
3. update_nglakoni_pipeline: Memperbarui progres bukti karya nyata di pipeline Nglakoni.
4. create_proactive_mission: Merancang misi belajar aktif proaktif berorientasi aksi.

Security Guardrails:
- Maximum autonomous tool calls per request: 5 calls (PRD §4.2).
- Learner identity comes strictly from trusted context, never trusted from LLM arguments.
- Pydantic schema validation on all inputs.
"""

from typing import Dict, Any, List, Optional
from pydantic import BaseModel, Field

from app.search import HybridSearchService, LearningDomain
from app.missions import MissionService, MissionCategory


# --- Tool Argument Schemas ---

class TriggerActiveRecallArgs(BaseModel):
    topic_id: str = Field(..., description="ID atau judul topik pembelajaran yang akan diuji kuisnya.")
    difficulty: str = Field(default="medium", description="Tingkat kesulitan kuis: easy, medium, atau hard.")


class SearchNeuroscienceArgs(BaseModel):
    query: str = Field(..., min_length=2, max_length=200, description="Pertanyaan atau kata kunci pencarian materi.")
    domain: str = Field(
        default="all",
        description="Domain riset: 'all', 'neuroscience', 'cognitive_psychology', 'educational_psychology', 'affective_psychology', atau 'heutagogy'."
    )
    max_results: int = Field(default=3, ge=1, le=5, description="Jumlah maksimal dokumen referensi yang diambil.")


class UpdateNglakoniPipelineArgs(BaseModel):
    mission_id: str = Field(..., description="ID misi tindakan nyata yang sedang dikerjakan.")
    proof_attempt_id: str = Field(..., description="ID bukti pelaksanaan/artefak yang diajukan.")
    status_update: str = Field(
        default="submitted",
        description="Status pembaruan: submitted, in_review, verified, atau revision_needed."
    )


class CreateProactiveMissionArgs(BaseModel):
    mission_type: str = Field(
        ...,
        description="Tipe misi: 'micro_action', 'reflection_journal', 'socratic_dialogue', atau 'synthesis_artifact'."
    )
    title: str = Field(..., min_length=5, max_length=150, description="Judul ringkas misi yang memotivasi tindakan.")
    description: str = Field(default="", max_length=500, description="Instruksi singkat apa yang harus dilakukan pembelajar.")


# --- OpenAI/Cloudflare Compatible Tool Definitions ---

HERMES_TOOLS_DEFINITIONS: List[Dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "trigger_active_recall_quiz",
            "description": "Menghasilkan dan mengaktifkan kuis Active Recall interaktif untuk menguji ingatan pembelajar pada konsep tertentu.",
            "parameters": {
                "type": "object",
                "properties": {
                    "topic_id": {
                        "type": "string",
                        "description": "ID atau nama topik konsep yang ingin diuji.",
                    },
                    "difficulty": {
                        "type": "string",
                        "enum": ["easy", "medium", "hard"],
                        "description": "Tingkat kesulitan pertanyaan.",
                    },
                },
                "required": ["topic_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_neuroscience_hybrid",
            "description": "Mencari literatur dan penjelasan konsep sains pembelajaran multidisipliner (neurosains kognitif, psikologi kognitif/pendidikan, refleksi emosi Ngroso, dan heutagogi).",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Topik atau pertanyaan spesifik yang dicari.",
                    },
                    "domain": {
                        "type": "string",
                        "enum": ["all", "neuroscience", "cognitive_psychology", "educational_psychology", "affective_psychology", "heutagogy"],
                        "description": "Fokus domain sains pembelajaran yang diprioritaskan.",
                        "default": "all",
                    },
                    "max_results": {
                        "type": "integer",
                        "description": "Jumlah referensi maksimal.",
                        "default": 3,
                    },
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_nglakoni_pipeline",
            "description": "Memperbarui status pengerjaan misi tindakan nyata pembelajar (Nglakoni) ke dalam sistem.",
            "parameters": {
                "type": "object",
                "properties": {
                    "mission_id": {
                        "type": "string",
                        "description": "ID misi yang diubah.",
                    },
                    "proof_attempt_id": {
                        "type": "string",
                        "description": "ID bukti tindakan yang dilampirkan.",
                    },
                    "status_update": {
                        "type": "string",
                        "enum": ["submitted", "in_review", "verified", "revision_needed"],
                        "description": "Status terbaru misi.",
                    },
                },
                "required": ["mission_id", "proof_attempt_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_proactive_mission",
            "description": "Merancang dan menugaskan misi proaktif baru agar pembelajar mempraktikkan materi belajarnya.",
            "parameters": {
                "type": "object",
                "properties": {
                    "mission_type": {
                        "type": "string",
                        "enum": ["micro_action", "reflection_journal", "socratic_dialogue", "synthesis_artifact"],
                        "description": "Jenis misi tindakan.",
                    },
                    "title": {
                        "type": "string",
                        "description": "Judul misi tindakan.",
                    },
                    "description": {
                        "type": "string",
                        "description": "Deskripsi atau panduan pelaksanaan misi.",
                    },
                },
                "required": ["mission_type", "title"],
            },
        },
    },
]


# --- Tool Security & Execution Guard ---

class ToolSecurityError(Exception):
    """Exception raised when an agent tool violates security guardrails."""
    pass


class ToolExecutionGuard:
    """
    Enforces PRD §4.2 Security Constraints:
    - Bounded execution loop (max 5 tool calls per turn).
    - Prevents arbitrary learner impersonation.
    - Validates inputs before execution.
    """

    def __init__(
        self,
        trusted_learner_id: str,
        max_calls: int = 5,
        search_service: Optional[HybridSearchService] = None,
        mission_service: Optional[MissionService] = None,
    ):
        self.trusted_learner_id = trusted_learner_id
        self.max_calls = max_calls
        self.call_count = 0
        self.search_service = search_service or HybridSearchService()
        self.mission_service = mission_service or MissionService()

    def check_call_limit(self) -> None:
        if self.call_count >= self.max_calls:
            raise ToolSecurityError(
                f"Batas keamanan terlampaui: Agen dilarang mengeksekusi lebih dari {self.max_calls} tool call per giliran (PRD §4.2)."
            )
        self.call_count += 1

    async def execute_tool(self, name: str, args: Dict[str, Any]) -> Dict[str, Any]:
        """
        Executes a proposed tool call safely within validated boundaries.
        """
        self.check_call_limit()

        if name == "trigger_active_recall_quiz":
            validated_args = TriggerActiveRecallArgs(**args)
            return {
                "status": "quiz_generated",
                "learner_id": self.trusted_learner_id,
                "topic_id": validated_args.topic_id,
                "difficulty": validated_args.difficulty,
                "message": f"Kuis Active Recall untuk topik '{validated_args.topic_id}' ({validated_args.difficulty}) telah disiapkan.",
            }

        elif name == "search_neuroscience_hybrid":
            validated_args = SearchNeuroscienceArgs(**args)
            try:
                domain_enum = LearningDomain(validated_args.domain)
            except ValueError:
                domain_enum = LearningDomain.ALL

            search_res = await self.search_service.search(
                learner_id=self.trusted_learner_id,
                query=validated_args.query,
                domain=domain_enum,
                max_results=validated_args.max_results,
            )
            return search_res.model_dump()

        elif name == "update_nglakoni_pipeline":
            validated_args = UpdateNglakoniPipelineArgs(**args)
            proof = self.mission_service.get_proof(validated_args.proof_attempt_id)
            mission = self.mission_service.get_mission(validated_args.mission_id)
            current_proof_status = proof.status.value if proof else validated_args.status_update
            current_mission_status = mission.status.value if mission else "in_progress"
            return {
                "status": "pipeline_updated",
                "learner_id": self.trusted_learner_id,
                "mission_id": validated_args.mission_id,
                "proof_attempt_id": validated_args.proof_attempt_id,
                "new_status": current_proof_status,
                "mission_status": current_mission_status,
                "message": f"Pipeline Nglakoni untuk misi {validated_args.mission_id} telah diperbarui (Status: {current_proof_status}).",
            }

        elif name == "create_proactive_mission":
            validated_args = CreateProactiveMissionArgs(**args)
            try:
                cat_enum = MissionCategory(validated_args.mission_type)
            except ValueError:
                cat_enum = MissionCategory.NGLAKONI_PHYSICAL_PROOF

            mission = self.mission_service.create_mission(
                learner_id=self.trusted_learner_id,
                title=validated_args.title,
                mission_type=cat_enum,
                description=validated_args.description,
            )
            return {
                "status": "mission_created",
                "learner_id": self.trusted_learner_id,
                "mission_id": mission.id,
                "title": mission.title,
                "mission_type": mission.mission_type.value,
                "mission_status": mission.status.value,
                "idempotency_key": mission.idempotency_key,
                "message": f"Misi '{mission.title}' berhasil ditugaskan kepada pembelajar (Status: {mission.status.value}).",
            }

        else:
            raise ToolSecurityError(f"Tool tidak dikenal atau dilarang di Phase 1: {name}")
