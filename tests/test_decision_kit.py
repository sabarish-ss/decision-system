from __future__ import annotations

import json
import sys
from pathlib import Path

import httpx
import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from decision_kit import (  # noqa: E402
    ChoiceAnswer,
    DecisionClient,
    DecisionError,
    Lines,
    ScoreAnswer,
    YesNoAnswer,
    alarm,
    all_sure,
    is_sure,
    pick_one,
    rate,
    sure_no,
    sure_yes,
    yes_no,
)
from decision_kit.answers import AnswerFormatError, read_answers, read_tokens  # noqa: E402
from decision_kit.questions import to_api  # noqa: E402


def test_yes_no_to_api_uses_object_criteria() -> None:
    payload = to_api({"refund": yes_no("the customer requests a refund")})
    assert payload == {
        "refund": {
            "type": "noul",
            "instructions": "Decide yes or no: the customer requests a refund",
            "criteria": {
                "true_description": "the customer requests a refund",
                "false_description": "Not: the customer requests a refund",
            },
        }
    }


def test_question_validation_rejects_bad_inputs() -> None:
    with pytest.raises(ValueError):
        yes_no("   ")
    with pytest.raises(ValueError):
        pick_one({"only_one": "not enough"})
    with pytest.raises(ValueError):
        rate(["single"])
    with pytest.raises(ValueError):
        to_api({"bad-name": yes_no("valid rule")})


def test_read_answers_dict_and_list_shapes() -> None:
    questions = {
        "urgent": yes_no("cannot use product"),
        "team": pick_one({"billing": "charges", "technical": "bugs"}),
        "mood": rate(["calm", "annoyed", "furious"]),
    }

    raw_dict = {
        "results": {
            "urgent": {"noul": 0.91},
            "team": {"choice": "billing", "probabilities": {"billing": 0.88, "technical": 0.12}},
            "mood": {"score": 1.6, "probabilities": {"0": 0.1, "1": 0.2, "2": 0.7}},
        },
        "usage": {"input_tokens": 120},
    }
    answers = read_answers(raw_dict, questions)
    assert isinstance(answers["urgent"], YesNoAnswer)
    assert answers["urgent"].value is True
    assert answers["urgent"].confidence == pytest.approx(0.91)
    assert isinstance(answers["team"], ChoiceAnswer)
    assert answers["team"].runner_up == "technical"
    assert answers["team"].margin == pytest.approx(0.76)
    assert isinstance(answers["mood"], ScoreAnswer)
    assert answers["mood"].level == 2
    assert read_tokens(raw_dict) == 120

    raw_list = {
        "answers": [
            {"name": "urgent", "probability": 0.18},
            {
                "name": "team",
                "distribution": [
                    {"option": "billing", "p": 0.35},
                    {"option": "technical", "p": 0.65},
                ],
            },
            {"name": "mood", "probabilities": {"calm": 0.8, "annoyed": 0.2, "furious": 0.0}},
        ],
        "usageMetadata": {"totalTokenCount": 95},
    }
    answers_list = read_answers(raw_list, questions)
    assert answers_list["urgent"].value is False
    assert answers_list["team"].value == "technical"
    assert answers_list["mood"].value == pytest.approx(0.2)
    assert read_tokens(raw_list) == 95


def test_read_answers_rejects_unknown_choice_and_missing_question() -> None:
    questions = {"team": pick_one({"billing": "charges", "technical": "bugs"})}
    with pytest.raises(AnswerFormatError):
        read_answers({"results": {}}, questions)
    with pytest.raises(AnswerFormatError):
        read_answers({"results": {"team": {"choice": "sales", "probabilities": {"sales": 0.9}}}}, questions)


def test_gates_and_lopsided_alarm_lines() -> None:
    urgent = YesNoAnswer(0.32)
    team = ChoiceAnswer(value="billing", probabilities={"billing": 0.9, "other": 0.1}, confidence=0.9)

    assert alarm(urgent, 0.30) is True
    assert sure_yes(urgent, 0.85) is False
    assert sure_no(urgent, 0.65) is True
    assert is_sure(team, 0.85) is True
    assert all_sure([urgent, team], 0.85) is False

    lines = Lines(default=0.85, per_name={"team": 0.92})
    assert lines.ok("team", team) is False


def test_client_ask_with_mock_transport() -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["headers"] = dict(request.headers)
        captured["body"] = json.loads(request.content.decode())
        return httpx.Response(
            200,
            json={
                "results": {
                    "refund": {"noul": 0.94},
                },
                "usage": {"total_tokens": 42},
            },
        )

    client = DecisionClient(api_key="test-key")
    client.http = httpx.Client(transport=httpx.MockTransport(handler), headers={"x-goog-api-key": "test-key"})
    try:
        dec = client.ask("double charged", {"refund": yes_no("requests refund")})
    finally:
        client.close()

    assert captured["headers"]["x-goog-api-key"] == "test-key"
    assert captured["body"]["questions"]["refund"]["criteria"]["true_description"] == "requests refund"
    assert dec["refund"].value is True
    assert dec.tokens == 42
    assert client.usage.calls == 1
    assert client.usage.errors == 0


def test_client_does_not_retry_400() -> None:
    attempts = 0

    def handler(_: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(400, json={"error": {"message": "bad schema"}})

    client = DecisionClient(api_key="test-key", max_retries=3)
    client.http = httpx.Client(transport=httpx.MockTransport(handler), headers={"x-goog-api-key": "test-key"})
    try:
        with pytest.raises(DecisionError, match="HTTP 400"):
            client.ask("hello", {"refund": yes_no("requests refund")})
    finally:
        client.close()

    assert attempts == 1
    assert client.usage.errors == 1
