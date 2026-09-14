import unittest
from fastapi.testclient import TestClient
from app.main import app
from app.agent.personas import (
    PersonaType,
    parse_persona_from_input,
    get_system_prompt_for_persona,
)
from app.agent.tools import (
    HERMES_TOOLS_DEFINITIONS,
    ToolExecutionGuard,
    ToolSecurityError,
)


class TestAgentHermes(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_persona_parsing(self):
        # Default fallback
        persona, clean, is_lecture = parse_persona_from_input("Halo Hermes, apa kabar?")
        self.assertEqual(persona, PersonaType.SOKRATIS)
        self.assertEqual(clean, "Halo Hermes, apa kabar?")
        self.assertFalse(is_lecture)

        # /santai
        persona, clean, is_lecture = parse_persona_from_input("/santai yuk nongkrong sambil bahas neurosains")
        self.assertEqual(persona, PersonaType.SANTAI)
        self.assertEqual(clean, "yuk nongkrong sambil bahas neurosains")
        self.assertFalse(is_lecture)

        # /sarkas
        persona, clean, is_lecture = parse_persona_from_input("/sarkas bangunkan saya dari kemalasan")
        self.assertEqual(persona, PersonaType.SARKAS)
        self.assertEqual(clean, "bangunkan saya dari kemalasan")
        self.assertFalse(is_lecture)

        # Direct lecture detection
        persona, clean, is_lecture = parse_persona_from_input("jelaskan konsep memori kerja tanpa tanya balik")
        self.assertTrue(is_lecture)

        # /lecture prefix
        persona, clean, is_lecture = parse_persona_from_input("/lecture jelaskan plastisitas sinaptik")
        self.assertTrue(is_lecture)

    def test_system_prompt_safeguards(self):
        sarkas_prompt = get_system_prompt_for_persona(PersonaType.SARKAS)
        # Verify strict safeguards are baked into system prompt (PRD §4.4)
        self.assertIn("BATASAN KESELAMATAN MUTLAK", sarkas_prompt)
        self.assertIn("Merendahkan martabat", sarkas_prompt)
        self.assertIn("SARA", sarkas_prompt)

    def test_tools_definitions_metadata(self):
        response = self.client.get("/api/v1/agent/tools")
        self.assertEqual(response.status_code, 200)
        tools = response.json()
        tool_names = [t["function"]["name"] for t in tools]
        self.assertIn("trigger_active_recall_quiz", tool_names)
        self.assertIn("search_neuroscience_hybrid", tool_names)
        self.assertIn("update_nglakoni_pipeline", tool_names)
        self.assertIn("create_proactive_mission", tool_names)

    async def test_tool_guard_limit(self):
        guard = ToolExecutionGuard(trusted_learner_id="usr-123", max_calls=2)
        # Call 1
        await guard.execute_tool("trigger_active_recall_quiz", {"topic_id": "topik-1"})
        # Call 2
        await guard.execute_tool("trigger_active_recall_quiz", {"topic_id": "topik-2"})
        # Call 3 should raise ToolSecurityError
        with self.assertRaises(ToolSecurityError):
            await guard.execute_tool("trigger_active_recall_quiz", {"topic_id": "topik-3"})

    def test_chat_endpoint_sokratis(self):
        payload = {
            "message": "/sokratis Bagaimana cara kerja memori jangka panjang?",
            "learner_id": "lrn-test-01",
            "learner_name": "Budi",
        }
        response = self.client.post("/api/v1/agent/chat", json=payload)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["active_persona"], "sokratis")
        self.assertIn("Budi", data["reply"])
        self.assertFalse(data["is_direct_lecture"])

    def test_chat_endpoint_lecture_mode(self):
        payload = {
            "message": "jelaskan konsep neurogenesis tanpa tanya balik",
            "learner_id": "lrn-test-02",
        }
        response = self.client.post("/api/v1/agent/chat", json=payload)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["is_direct_lecture"])
        self.assertIn("DIRECT LECTURE MODE", data["system_prompt_applied"])


if __name__ == "__main__":
    unittest.main()
