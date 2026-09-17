import asyncio
import hashlib
import json
from typing import Any

import httpx

from .contracts import HermesEvaluation, TrustedEvaluation


class HermesGatewayError(RuntimeError):
    pass


class HermesRunTimeout(HermesGatewayError):
    pass


class HermesGatewayClient:
    def __init__(self, base_url: str, api_key: str, timeout_seconds: float = 20.0):
        self.base_url = base_url.rstrip("/")
        self.headers = {"Authorization": f"Bearer {api_key}"}
        self.timeout = httpx.Timeout(timeout_seconds)

    @staticmethod
    def idempotency_key(job_id: str, dialogue_version: int) -> str:
        value = f"socratic-deep:{job_id}:{dialogue_version}".encode()
        return "nomadic-" + hashlib.sha256(value).hexdigest()

    async def start_run(
        self,
        client: httpx.AsyncClient,
        *,
        job_id: str,
        dialogue_version: int,
        instruction: str,
    ) -> str:
        response = await client.post(
            f"{self.base_url}/v1/runs",
            headers={**self.headers, "Idempotency-Key": self.idempotency_key(job_id, dialogue_version)},
            json={"input": instruction, "model": "nomadic-compass-hermes"},
            timeout=self.timeout,
        )
        if response.status_code not in (200, 202):
            raise HermesGatewayError(f"Hermes run creation failed: HTTP {response.status_code}")
        payload = response.json()
        run_id = payload.get("run_id")
        if not isinstance(run_id, str) or not run_id:
            raise HermesGatewayError("Hermes did not return a run_id")
        return run_id

    async def wait_for_result(
        self,
        client: httpx.AsyncClient,
        run_id: str,
        *,
        deadline_seconds: float = 240.0,
        poll_seconds: float = 2.0,
    ) -> TrustedEvaluation:
        deadline = asyncio.get_running_loop().time() + deadline_seconds
        while asyncio.get_running_loop().time() < deadline:
            response = await client.get(
                f"{self.base_url}/v1/runs/{run_id}",
                headers=self.headers,
                timeout=self.timeout,
            )
            if response.status_code != 200:
                raise HermesGatewayError(f"Hermes run status failed: HTTP {response.status_code}")
            payload: dict[str, Any] = response.json()
            status = payload.get("status")
            if status == "completed":
                output = payload.get("output")
                if not isinstance(output, str):
                    raise HermesGatewayError("Hermes completed without textual output")
                try:
                    evaluation = HermesEvaluation.model_validate(json.loads(output))
                except (json.JSONDecodeError, ValueError) as exc:
                    raise HermesGatewayError("Hermes output failed schema validation") from exc
                return TrustedEvaluation(**evaluation.model_dump(), run_id=run_id)
            if status in {"failed", "cancelled"}:
                raise HermesGatewayError(f"Hermes run ended with status {status}")
            await asyncio.sleep(poll_seconds)
        raise HermesRunTimeout("Hermes run exceeded the 240 second deadline")

    async def stop_run(self, client: httpx.AsyncClient, run_id: str) -> None:
        response = await client.post(
            f"{self.base_url}/v1/runs/{run_id}/stop",
            headers=self.headers,
            timeout=self.timeout,
        )
        if response.status_code not in (200, 202, 204, 404):
            raise HermesGatewayError(f"Hermes run stop failed: HTTP {response.status_code}")