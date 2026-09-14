"""
Nomadic Compass: Heutagogy Active Recall & Retention Engine
Master Specification v2.5.0 - Section 1.2 & 4.6

Formulasi Retensi Heuristik Transparan:
    R = exp(-elapsed_hours / stability_hours)

Ambang Batas Kabut Memori (Memory Fog Baseline):
    R < 0.60

Pembaruan Stabilitas (Stability Updates):
    - Jawaban Benar (Perfect): Stabilitas meningkat signifikan (faktor pengali > 2.0).
    - Jawaban Sebagian (Partial): Peningkatan terbatas (faktor pengali ~ 1.3).
    - Jawaban Salah (Failure): Stabilitas menurun, materi dijadwalkan ulang segera.

Aturan Penting:
    Semua konstanta disimpan dalam konfigurasi (Zero Magic Numbers).
"""

import math
from datetime import datetime, timezone
from enum import Enum
from typing import Dict, Any
from pydantic import BaseModel, Field


class MemoryState(str, Enum):
    FRESH = "fresh"
    STABLE = "stable"
    REVIEW_DUE = "review_due"
    FOGGY = "foggy"


class ActiveRecallConfig(BaseModel):
    """Konfigurasi parameter heuristik retensi memori (PRD §4.6)."""
    default_stability_hours: float = Field(default=24.0, description="Stabilitas awal materi baru (24 jam).")
    min_stability_hours: float = Field(default=4.0, description="Stabilitas terendah saat materi sering gagal diingat.")
    max_stability_hours: float = Field(default=8760.0, description="Stabilitas maksimal (1 tahun).")
    fog_threshold: float = Field(default=0.60, description="Ambang batas kabut memori (R < 0.60).")
    fresh_threshold: float = Field(default=0.85, description="Ambang batas materi masih segar (R >= 0.85).")
    multiplier_perfect: float = Field(default=2.2, description="Pengali stabilitas jika jawaban benar.")
    multiplier_partial: float = Field(default=1.3, description="Pengali stabilitas jika jawaban sebagian.")
    multiplier_failure: float = Field(default=0.5, description="Faktor reduksi stabilitas jika gagal mengingat.")


DEFAULT_RECALL_CONFIG = ActiveRecallConfig()


def calculate_retention(
    elapsed_hours: float,
    stability_hours: float,
) -> float:
    """
    Menghitung estimasi retensi ingatan berdasarkan model heuristik:
    R = exp(-elapsed_hours / stability_hours)
    """
    if stability_hours <= 0:
        return 0.0
    if elapsed_hours <= 0:
        return 1.0

    retention = math.exp(-elapsed_hours / stability_hours)
    return max(0.0, min(1.0, retention))


def determine_memory_state(
    retention: float,
    config: ActiveRecallConfig = DEFAULT_RECALL_CONFIG,
) -> MemoryState:
    """
    Menentukan kondisi memori berdasarkan nilai retensi:
    - R >= 0.85: Fresh
    - 0.60 <= R < 0.85: Stable
    - R < 0.60: Foggy / Review Due
    """
    if retention >= config.fresh_threshold:
        return MemoryState.FRESH
    elif retention >= config.fog_threshold:
        return MemoryState.STABLE
    else:
        return MemoryState.FOGGY


def calculate_elapsed_hours(last_reviewed_at: datetime, current_time: datetime = None) -> float:
    """Menghitung selisih waktu dalam jam dari ulasan terakhir."""
    if current_time is None:
        current_time = datetime.now(timezone.utc)
    if last_reviewed_at.tzinfo is None:
        last_reviewed_at = last_reviewed_at.replace(tzinfo=timezone.utc)
    
    delta = current_time - last_reviewed_at
    hours = delta.total_seconds() / 3600.0
    return max(0.0, hours)


def update_stability_on_review(
    current_stability: float,
    score: float,  # Nilai kuis antara 0.0 (salah) hingga 1.0 (sempurna)
    config: ActiveRecallConfig = DEFAULT_RECALL_CONFIG,
) -> float:
    """
    Memperbarui stabilitas memori berdasarkan performa kuis Active Recall:
    - score >= 0.8: Benar / Sempurna -> dikalikan multiplier_perfect
    - 0.4 <= score < 0.8: Sebagian -> dikalikan multiplier_partial
    - score < 0.4: Gagal -> dikalikan multiplier_failure
    """
    if score >= 0.8:
        new_stability = current_stability * config.multiplier_perfect
    elif score >= 0.4:
        new_stability = current_stability * config.multiplier_partial
    else:
        new_stability = current_stability * config.multiplier_failure

    # Bounded stability (tidak boleh lebih kecil dari min atau lebih besar dari max)
    bounded = max(config.min_stability_hours, min(config.max_stability_hours, new_stability))
    return round(bounded, 2)


def evaluate_item_memory(
    item_id: str,
    topic: str,
    last_reviewed_at: datetime,
    stability_hours: float,
    config: ActiveRecallConfig = DEFAULT_RECALL_CONFIG,
) -> Dict[str, Any]:
    """
    Mengevaluasi kondisi ingatan sebuah materi belajar secara komprehensif.
    """
    elapsed_hours = calculate_elapsed_hours(last_reviewed_at)
    retention = calculate_retention(elapsed_hours, stability_hours)
    state = determine_memory_state(retention, config)
    is_foggy = retention < config.fog_threshold

    return {
        "item_id": item_id,
        "topic": topic,
        "elapsed_hours": round(elapsed_hours, 2),
        "stability_hours": stability_hours,
        "retention_estimate": round(retention, 4),
        "state": state.value,
        "is_foggy": is_foggy,
        "recommendation": "Waktunya kuis Active Recall sekarang!" if is_foggy else "Ingatan masih segar dan stabil.",
    }
