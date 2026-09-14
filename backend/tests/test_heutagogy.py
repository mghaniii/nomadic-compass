import unittest
import math
from datetime import datetime, timezone, timedelta
from zoneinfo import ZoneInfo
from fastapi.testclient import TestClient
from app.main import app
from app.heutagogy.active_recall import (
    calculate_retention,
    determine_memory_state,
    update_stability_on_review,
    evaluate_item_memory,
    MemoryState,
    DEFAULT_RECALL_CONFIG,
)
from app.heutagogy.scheduler import (
    is_in_dnd_window,
    get_next_available_dispatch_time,
    schedule_mission_dispatch,
)


class TestHeutagogyEngine(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_retention_formula(self):
        # Baru saja diulas (elapsed = 0) -> R = 1.0
        self.assertEqual(calculate_retention(0.0, 24.0), 1.0)

        # Elapsed = Stability -> R = exp(-1) ≈ 0.367879
        expected = math.exp(-1.0)
        self.assertAlmostEqual(calculate_retention(24.0, 24.0), expected, places=4)

        # Invalid stability <= 0 -> 0.0
        self.assertEqual(calculate_retention(10.0, 0.0), 0.0)

    def test_memory_state_thresholds(self):
        # R >= 0.85 -> Fresh
        self.assertEqual(determine_memory_state(0.90), MemoryState.FRESH)

        # 0.60 <= R < 0.85 -> Stable
        self.assertEqual(determine_memory_state(0.75), MemoryState.STABLE)

        # R < 0.60 -> Foggy (Memory Fog Baseline PRD §1.2 & §4.6)
        self.assertEqual(determine_memory_state(0.55), MemoryState.FOGGY)

    def test_stability_updates(self):
        initial_stability = 24.0

        # Skor sempurna (1.0) -> dikalikan 2.2 = 52.8
        perfect_new = update_stability_on_review(initial_stability, 1.0)
        self.assertEqual(perfect_new, 52.8)

        # Skor sebagian (0.5) -> dikalikan 1.3 = 31.2
        partial_new = update_stability_on_review(initial_stability, 0.5)
        self.assertEqual(partial_new, 31.2)

        # Skor gagal (0.1) -> dikalikan 0.5 = 12.0
        fail_new = update_stability_on_review(initial_stability, 0.1)
        self.assertEqual(fail_new, 12.0)

    def test_evaluate_item_memory(self):
        past_time = datetime.now(timezone.utc) - timedelta(hours=36)
        result = evaluate_item_memory(
            item_id="item-01",
            topic="Plastisitas Otak",
            last_reviewed_at=past_time,
            stability_hours=24.0,
        )
        self.assertEqual(result["topic"], "Plastisitas Otak")
        self.assertTrue(result["is_foggy"])
        self.assertEqual(result["state"], "foggy")

    def test_dnd_quiet_hours_detection(self):
        wib = ZoneInfo("Asia/Jakarta")

        # 23:00 WIB (malam) -> Dalam DND
        night_dt = datetime(2026, 9, 14, 23, 0, 0, tzinfo=wib).astimezone(timezone.utc)
        self.assertTrue(is_in_dnd_window(night_dt, "Asia/Jakarta"))

        # 03:00 WIB (dini hari) -> Dalam DND
        dawn_dt = datetime(2026, 9, 14, 3, 0, 0, tzinfo=wib).astimezone(timezone.utc)
        self.assertTrue(is_in_dnd_window(dawn_dt, "Asia/Jakarta"))

        # 10:00 WIB (siang) -> Di luar DND
        day_dt = datetime(2026, 9, 14, 10, 0, 0, tzinfo=wib).astimezone(timezone.utc)
        self.assertFalse(is_in_dnd_window(day_dt, "Asia/Jakarta"))

    def test_dnd_postponement(self):
        wib = ZoneInfo("Asia/Jakarta")

        # Jam 23:00 malam tanggal 14 September
        night_dt = datetime(2026, 9, 14, 23, 0, 0, tzinfo=wib).astimezone(timezone.utc)
        rescheduled_utc = get_next_available_dispatch_time(night_dt, "Asia/Jakarta")

        # Harus digeser ke 07:00 pagi tanggal 15 September
        rescheduled_local = rescheduled_utc.astimezone(wib)
        self.assertEqual(rescheduled_local.day, 15)
        self.assertEqual(rescheduled_local.hour, 7)
        self.assertEqual(rescheduled_local.minute, 0)

    def test_recall_endpoint(self):
        payload = {
            "item_id": "ar-001",
            "topic": "Hukum Hebbian",
            "score": 1.0,
            "current_stability_hours": 24.0,
        }
        response = self.client.post("/api/v1/agent/recall", json=payload)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["new_stability_hours"], 52.8)
        self.assertEqual(data["memory_state"], "fresh")

    def test_schedule_endpoint(self):
        target_utc = datetime(2026, 9, 14, 16, 0, 0, tzinfo=timezone.utc) # 23:00 WIB
        payload = {
            "mission_id": "msn-001",
            "target_utc": target_utc.isoformat(),
            "user_timezone": "Asia/Jakarta",
        }
        response = self.client.post("/api/v1/agent/schedule", json=payload)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["was_postponed_by_dnd"])
        self.assertEqual(data["status"], "postponed_to_morning")


if __name__ == "__main__":
    unittest.main()
