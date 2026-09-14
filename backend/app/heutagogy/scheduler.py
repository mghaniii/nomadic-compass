"""
Nomadic Compass: Hybrid Notification Scheduler & DND Guard
Master Specification v2.5.0 - Section 4.7 & 4.8

Modes:
1. User Fixed Hours
2. AI Adaptive
3. Hybrid (Default)

Rules:
- DND (Do Not Disturb / Jam Tenang) selalu menjadi aturan tertinggi (22:00 - 07:00 default).
- Notifikasi atau misi yang jatuh pada jam DND TIDAK DIBATALKAN, melainkan DITUNDA (Postponed)
  ke awal jendela aktif berikutnya (pukul 07:00 pagi waktu lokal).
- Semua waktu disimpan dalam UTC, dihitung menggunakan IANA Timezone (Asia/Jakarta).
"""

from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo
from typing import Dict, Any, Optional
from pydantic import BaseModel, Field


class SchedulerConfig(BaseModel):
    """Konfigurasi penjadwal dan jam tenang DND (PRD §4.7 & §4.8)."""
    default_timezone: str = Field(default="Asia/Jakarta", description="Zona waktu default IANA.")
    dnd_start_hour: int = Field(default=22, ge=0, le=23, description="Awal jam tenang malam (22:00).")
    dnd_end_hour: int = Field(default=7, ge=0, le=23, description="Akhir jam tenang pagi (07:00).")


DEFAULT_SCHEDULER_CONFIG = SchedulerConfig()


def is_in_dnd_window(
    dt_utc: datetime,
    tz_name: str = "Asia/Jakarta",
    config: SchedulerConfig = DEFAULT_SCHEDULER_CONFIG,
) -> bool:
    """
    Mengecek apakah waktu tertentu berada di dalam jam tenang (DND / Quiet Hours).
    """
    try:
        user_tz = ZoneInfo(tz_name)
    except Exception:
        user_tz = ZoneInfo(config.default_timezone)

    if dt_utc.tzinfo is None:
        dt_utc = dt_utc.replace(tzinfo=timezone.utc)

    local_dt = dt_utc.astimezone(user_tz)
    local_hour = local_dt.hour

    # DND malam lintas hari (contoh: 22:00 - 07:00)
    if config.dnd_start_hour > config.dnd_end_hour:
        return local_hour >= config.dnd_start_hour or local_hour < config.dnd_end_hour
    else:
        return config.dnd_start_hour <= local_hour < config.dnd_end_hour


def get_next_available_dispatch_time(
    scheduled_utc: datetime,
    tz_name: str = "Asia/Jakarta",
    config: SchedulerConfig = DEFAULT_SCHEDULER_CONFIG,
) -> datetime:
    """
    Jika waktu terjadwal berada di dalam jam DND, tundakan waktu pengiriman
    ke jam buka DND pagi berikutnya (pukul 07:00 waktu lokal) dalam format UTC.
    Jika di luar jam DND, kembalikan waktu yang sama.
    """
    try:
        user_tz = ZoneInfo(tz_name)
    except Exception:
        user_tz = ZoneInfo(config.default_timezone)

    if scheduled_utc.tzinfo is None:
        scheduled_utc = scheduled_utc.replace(tzinfo=timezone.utc)

    local_dt = scheduled_utc.astimezone(user_tz)

    if not is_in_dnd_window(scheduled_utc, tz_name, config):
        return scheduled_utc

    # Hitung waktu pagi berikutnya (07:00)
    if local_dt.hour >= config.dnd_start_hour:
        # Jika malam hari (misal 23:00), geser ke besok pagi pukul 07:00
        next_morning = local_dt.date() + timedelta(days=1)
    else:
        # Jika dini hari (misal 03:00), geser ke hari ini pukul 07:00
        next_morning = local_dt.date()

    rescheduled_local = datetime.combine(
        next_morning,
        time(hour=config.dnd_end_hour, minute=0, second=0),
        tzinfo=user_tz,
    )
    return rescheduled_local.astimezone(timezone.utc)


def schedule_mission_dispatch(
    mission_id: str,
    target_utc: datetime,
    user_timezone: str = "Asia/Jakarta",
    config: SchedulerConfig = DEFAULT_SCHEDULER_CONFIG,
) -> Dict[str, Any]:
    """
    Menghitung jadwal pengiriman misi atau kuis dengan kepatuhan DND penuh.
    """
    was_dnd = is_in_dnd_window(target_utc, user_timezone, config)
    final_utc = get_next_available_dispatch_time(target_utc, user_timezone, config)

    return {
        "mission_id": mission_id,
        "original_scheduled_utc": target_utc.isoformat(),
        "final_dispatch_utc": final_utc.isoformat(),
        "was_postponed_by_dnd": was_dnd,
        "user_timezone": user_timezone,
        "status": "postponed_to_morning" if was_dnd else "scheduled_normal",
    }
