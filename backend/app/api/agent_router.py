"""
Nomadic Compass: Agent Hermes API Router
Master Specification v2.5.0 - Section 4

Endpoints:
- POST /api/v1/agent/chat: Interaksi agen multi-persona & function calling.
- POST /api/v1/agent/recall: Evaluasi performa kuis & kalkulasi kurva retensi.
- POST /api/v1/agent/schedule: Perhitungan jadwal misi dengan kepatuhan DND.
"""

from datetime import datetime
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from app.agent.personas import (
    PersonaType,
    DEFAULT_PERSONA,
    parse_persona_from_input,
    get_system_prompt_for_persona,
)
from app.agent.tools import (
    HERMES_TOOLS_DEFINITIONS,
    ToolExecutionGuard,
    ToolSecurityError,
)
from app.heutagogy.active_recall import (
    update_stability_on_review,
    calculate_retention,
    determine_memory_state,
    DEFAULT_RECALL_CONFIG,
)
from app.heutagogy.scheduler import schedule_mission_dispatch


from app.search import (
    HybridSearchService,
    LearningDomain,
    HybridSearchResponse,
)
from app.missions import (
    MissionService,
    MissionCategory,
    MissionStatus,
    ProofStatus,
    Mission,
    ProofAttempt,
)

router = APIRouter(prefix="/api/v1/agent", tags=["Agent Hermes"])

# Inisialisasi service terpadu
_hybrid_search_service = HybridSearchService()
_mission_service = MissionService()


# --- Request & Response Models ---

class SearchRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=300, description="Pertanyaan materi atau topik sains pembelajaran.")
    learner_id: str = Field(..., description="ID pembelajar terverifikasi.")
    domain: str = Field(
        default="all",
        description="Domain riset: 'all', 'neuroscience', 'cognitive_psychology', 'educational_psychology', 'affective_psychology', atau 'heutagogy'."
    )
    max_results: int = Field(default=3, ge=1, le=5, description="Jumlah referensi maksimal.")
    force_external: bool = Field(default=False, description="Paksa pencarian eksternal meskipun materi internal ada.")


class CreateMissionRequest(BaseModel):
    learner_id: str
    title: str = Field(..., min_length=3, max_length=200)
    mission_type: str = Field(default="nglakoni_physical_proof")
    description: str = Field(default="")
    topic_id: Optional[str] = None


class SubmitProofRequest(BaseModel):
    mission_id: str
    learner_id: str
    media_url: str = Field(..., description="URL gambar karya/sketsa bukti tindakan nyata.")


class AnswerProofRequest(BaseModel):
    proof_attempt_id: str
    learner_answer: str = Field(..., min_length=2, max_length=2000)


class ProofVerificationResult(BaseModel):
    proof: ProofAttempt
    mission_completed: bool
    message: str

class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000, description="Pesan dari pembelajar.")
    learner_id: str = Field(..., description="ID pembelajar terverifikasi (dari Auth Context).")
    learner_name: str = Field(default="Pembelajar", max_length=100)
    persona: Optional[PersonaType] = Field(default=None, description="Paksa persona tertentu (opsional).")
    tools_enabled: bool = Field(default=True, description="Aktifkan kemampuan function calling tools.")


class ChatResponse(BaseModel):
    reply: str
    active_persona: str
    is_direct_lecture: bool
    tool_calls_executed: List[Dict[str, Any]]
    system_prompt_applied: str


class RecallEvaluationRequest(BaseModel):
    item_id: str = Field(..., description="ID item materi pembelajaran.")
    topic: str = Field(..., description="Nama topik.")
    score: float = Field(..., ge=0.0, le=1.0, description="Skor kuis (0.0 = gagal, 1.0 = sempurna).")
    current_stability_hours: float = Field(default=24.0, ge=1.0, description="Stabilitas jam saat ini.")


class RecallEvaluationResponse(BaseModel):
    item_id: str
    topic: str
    score: float
    previous_stability_hours: float
    new_stability_hours: float
    retention_estimate: float
    memory_state: str
    message: str


class MissionScheduleRequest(BaseModel):
    mission_id: str
    target_utc: datetime
    user_timezone: str = Field(default="Asia/Jakarta")


class MissionScheduleResponse(BaseModel):
    mission_id: str
    original_scheduled_utc: str
    final_dispatch_utc: str
    was_postponed_by_dnd: bool
    user_timezone: str
    status: str


# --- Route Implementations ---

@router.post("/chat", response_model=ChatResponse)
async def chat_with_hermes(payload: ChatRequest) -> ChatResponse:
    """
    Endpoint utama percakapan dengan Agent Hermes.
    Mendukung dynamic persona parsing, direct lecture detection, dan function calling.
    """
    # 1. Parse persona dan direct lecture mode dari input teks
    detected_persona, cleaned_text, is_direct_lecture = parse_persona_from_input(payload.message)
    active_persona = payload.persona or detected_persona

    # 2. Bangun master system prompt
    system_prompt = get_system_prompt_for_persona(
        persona=active_persona,
        is_direct_lecture=is_direct_lecture,
        learner_name=payload.learner_name,
    )

    # 3. Tool Execution Guard
    guard = ToolExecutionGuard(trusted_learner_id=payload.learner_id, max_calls=5)
    executed_tools: List[Dict[str, Any]] = []

    # Deteksi intensi panggilan kuis atau pencarian neurosains
    lower_text = cleaned_text.lower()
    if payload.tools_enabled:
        try:
            if "kuis" in lower_text or "uji ingatan" in lower_text or "active recall" in lower_text:
                result = await guard.execute_tool(
                    "trigger_active_recall_quiz",
                    {"topic_id": cleaned_text[:30], "difficulty": "medium"},
                )
                executed_tools.append({"tool": "trigger_active_recall_quiz", "result": result})

            elif "neurosains" in lower_text or "cara kerja memori" in lower_text or "retensi" in lower_text:
                result = await guard.execute_tool(
                    "search_neuroscience_hybrid",
                    {"query": cleaned_text[:50], "max_results": 3},
                )
                executed_tools.append({"tool": "search_neuroscience_hybrid", "result": result})
        except ToolSecurityError as sec_err:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(sec_err),
            )

    # 4. Bangun balasan cerdas sesuai persona
    if is_direct_lecture:
        reply = (
            f"Berikut adalah penjelasan mendalam mengenai materi yang Anda tanyakan:\n\n"
            f"Konsep dasar ini bertumpu pada penguatan sirkuit saraf otak melalui penarikan aktif (retrieval practice). "
            f"Saat Anda mempelajari sebuah materi, otak membentuk jejak memori awal. Namun, tanpa peninjauan kembali "
            f"sebelum daya ingat melemah ke ambang batas 60%, jejak tersebut akan memudar secara eksponensial.\n\n"
            f"Dengan mempraktikkannya secara bertahap (Nglakoni), pengetahuan teoritis bertransformasi menjadi intuisi praktis."
        )
    elif active_persona == PersonaType.SARKAS:
        reply = (
            f"Halo {payload.learner_name}! Akhirnya Anda muncul juga setelah sekian lama.\n\n"
            f"Materi ini sebenarnya gampang banget kalau Anda fokus 15 menit saja tanpa terdistraksi notifikasi HP. "
            f"Mau saya pandu bedah pelan-pelan sekarang, atau mau ditunda sampai besok pagi?"
        )
    elif active_persona == PersonaType.SANTAI:
        reply = (
            f"Halo {payload.learner_name}! Santai dulu, mari kita bedah materi ini bareng-bareng layaknya ngobrol santai di warkop.\n\n"
            f"Bayangkan otak Anda seperti jalan setapak di hutan: semakin sering dilewati (Active Recall), jalannya semakin bersih dan mudah diingat. "
            f"Kira-kira di bagian mana yang paling bikin Anda penasaran?"
        )
    else:  # SOKRATIS
        reply = (
            f"Salam kebijaksanaan, {payload.learner_name}.\n\n"
            f"Untuk memahami materi ini dengan jernih, mari kita mulai dari dasar filosofi Tri-Nga: Ngerti, Ngroso, dan Nglakoni.\n\n"
            f"Menurut refleksi Anda saat ini, apa tantangan terbesar yang Anda rasakan saat mencoba mengingat konsep ini?"
        )

    return ChatResponse(
        reply=reply,
        active_persona=active_persona.value,
        is_direct_lecture=is_direct_lecture,
        tool_calls_executed=executed_tools,
        system_prompt_applied=system_prompt,
    )


@router.post("/recall", response_model=RecallEvaluationResponse)
async def evaluate_active_recall(payload: RecallEvaluationRequest) -> RecallEvaluationResponse:
    """
    Mengevaluasi hasil kuis Active Recall dan memperbarui kurva retensi pembelajar.
    """
    new_stability = update_stability_on_review(
        current_stability=payload.current_stability_hours,
        score=payload.score,
    )
    # Estimasi retensi setelah review (baru saja diulas, elapsed = 0)
    retention = calculate_retention(elapsed_hours=0.0, stability_hours=new_stability)
    state = determine_memory_state(retention)

    msg = "Luar biasa! Stabilitas memori Anda meningkat." if payload.score >= 0.8 else "Tetap semangat! Materi akan dijadwalkan ulang lebih cepat."

    return RecallEvaluationResponse(
        item_id=payload.item_id,
        topic=payload.topic,
        score=payload.score,
        previous_stability_hours=payload.current_stability_hours,
        new_stability_hours=new_stability,
        retention_estimate=retention,
        memory_state=state.value,
        message=msg,
    )


@router.post("/schedule", response_model=MissionScheduleResponse)
async def schedule_mission(payload: MissionScheduleRequest) -> MissionScheduleResponse:
    """
    Menghitung jadwal pengiriman misi dengan proteksi DND / Jam Tenang.
    """
    result = schedule_mission_dispatch(
        mission_id=payload.mission_id,
        target_utc=payload.target_utc,
        user_timezone=payload.user_timezone,
    )
    return MissionScheduleResponse(**result)


@router.get("/tools", response_model=List[Dict[str, Any]])
async def list_tools() -> List[Dict[str, Any]]:
    """
    Daftar spesifikasi Function Calling Tools resmi Agent Hermes di Phase 1.
    """
    return HERMES_TOOLS_DEFINITIONS


@router.post("/search", response_model=HybridSearchResponse)
async def search_learning_sciences(payload: SearchRequest) -> HybridSearchResponse:
    """
    Pencarian hybrid sains pembelajaran multidisipliner (Tier 1 RAG -> Tier 2 Tavily/DDG).
    Mencakup riset neurosains kognitif, psikologi kognitif/pendidikan, refleksi emosi Ngroso, dan heutagogi.
    """
    try:
        domain_enum = LearningDomain(payload.domain)
    except ValueError:
        domain_enum = LearningDomain.ALL

    result = await _hybrid_search_service.search(
        learner_id=payload.learner_id,
        query=payload.query,
        domain=domain_enum,
        max_results=payload.max_results,
        force_external=payload.force_external,
    )
    return result


@router.post("/missions", response_model=Mission)
async def create_mission_endpoint(payload: CreateMissionRequest) -> Mission:
    """Membuat misi proaktif tindakan baru untuk pembelajar (PRD §6.1)."""
    try:
        cat_enum = MissionCategory(payload.mission_type)
    except ValueError:
        cat_enum = MissionCategory.NGLAKONI_PHYSICAL_PROOF

    mission = _mission_service.create_mission(
        learner_id=payload.learner_id,
        title=payload.title,
        mission_type=cat_enum,
        description=payload.description,
        topic_id=payload.topic_id,
    )
    return mission


@router.post("/missions/proof/submit", response_model=ProofAttempt)
async def submit_proof_endpoint(payload: SubmitProofRequest) -> ProofAttempt:
    """Mengunggah bukti karya nyata & mengeksekusi Layer 1 Vision + Layer 2 Rubrik (PRD §6.4)."""
    attempt = await _mission_service.submit_proof(
        mission_id=payload.mission_id,
        learner_id=payload.learner_id,
        media_url=payload.media_url,
    )
    return attempt


@router.post("/missions/proof/answer", response_model=ProofVerificationResult)
async def answer_socratic_endpoint(payload: AnswerProofRequest) -> ProofVerificationResult:
    """Mengirim jawaban Sokratis Layer 3 dan menuntaskan verifikasi misi (PRD §6.4)."""
    attempt, mission = await _mission_service.answer_socratic_question(
        proof_attempt_id=payload.proof_attempt_id,
        learner_answer=payload.learner_answer,
    )
    is_completed = attempt.status == ProofStatus.VERIFIED
    msg = (
        "Selamat! Bukti karya nyata Anda terverifikasi 3-Layer Proof. Misi selesai!"
        if is_completed
        else (attempt.rejection_reason or "Bukti belum memenuhi kriteria.")
    )
    return ProofVerificationResult(
        proof=attempt,
        mission_completed=is_completed,
        message=msg,
    )

