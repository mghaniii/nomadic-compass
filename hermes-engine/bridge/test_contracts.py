import pytest
from pydantic import ValidationError

from .contracts import HermesEvaluation, TrustedEvaluation
from .hermes_client import HermesRunTimeout


def valid_result(**changes):
    return {
        "score": 0.8,
        "confidence": 0.8,
        "critical_misconception": False,
        "feedback": "Penalaran cukup kuat.",
        "covered_subtopics": ["konsep dasar"],
        **changes,
    }


def test_model_result_rejects_untrusted_fields():
    with pytest.raises(ValidationError):
        HermesEvaluation(**valid_result(provider="groq"))


def test_bridge_adds_trusted_metadata():
    result = HermesEvaluation(**valid_result())
    trusted = TrustedEvaluation(**result.model_dump(), run_id="run_123")
    assert trusted.engine == "nousresearch-hermes"
    assert trusted.engine_version == "v2026.9.14"
    assert trusted.run_id == "run_123"


def test_timeout_is_distinguishable_for_run_cleanup():
    assert isinstance(HermesRunTimeout("deadline"), Exception)