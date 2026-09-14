import unittest
from fastapi.testclient import TestClient
from app.main import app


class TestHealthEndpoints(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_root_endpoint(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["name"], "Nomadic Compass - Agent Hermes")
        self.assertEqual(data["version"], "2.5.0")

    def test_healthcheck_endpoint(self):
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["status"], "healthy")
        self.assertEqual(data["service"], "agent-hermes")
        self.assertEqual(data["azure_embedding"]["dimensions"], 1536)
        self.assertFalse(data["llm_gateway"]["allow_paid_fallback"])

    def test_ping_endpoint(self):
        response = self.client.get("/api/v1/ping")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"message": "pong"})


if __name__ == "__main__":
    unittest.main()
