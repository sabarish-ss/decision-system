"""
answers.py - turn the raw API reply into simple answer objects

    raw JSON from Google ──► read_answers() ──► {name: Answer}
                                 │
                 ┌───────────────┼────────────────┐
                 ▼               ▼                ▼
           YesNoAnswer     ChoiceAnswer      ScoreAnswer
           .value  bool    .value  str       .value  float
           .probability    .probabilities    .level  int
           .confidence     .confidence       .confidence
                           .runner_up        .probabilities
                           .margin

    Every answer has .value, .confidence, .short() and .to_dict(),
    so routing code can treat them the same way.

    ONE PLACE TO EDIT: the API is v1beta. If Google renames a field in the
    reply, update the KEYS tuples below. Nothing else in the kit reads raw JSON.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Union

from .questions import PICK_ONE, RATE, YES_NO, Question

# Field names we accept, in order of preference.
RESULT_KEYS = ("results", "answers", "decisions")
NAME_KEYS = ("name", "question", "key", "id")
PROBABILITY_KEYS = ("noul", "probability", "p_true", "true_probability", "value")
PROBABILITIES_KEYS = ("probabilities", "probs", "scores", "options", "distribution")
CHOICE_KEYS = ("choice", "answer", "selected", "top_choice")
SCORE_KEYS = ("score", "expected_score", "expected_value", "value")
OPTION_NAME_KEYS = ("option", "name", "label", "level", "key")
OPTION_P_KEYS = ("probability", "p", "score", "value")
USAGE_KEYS = ("usage", "usageMetadata", "usage_metadata")
TOKEN_KEYS = ("total_tokens", "totalTokenCount", "input_tokens", "promptTokenCount", "prompt_tokens")


class AnswerFormatError(ValueError):
    """The reply did not contain what we asked for."""


@dataclass
class YesNoAnswer:
    probability: float  # P(yes)

    @property
    def value(self) -> bool:
        return self.probability >= 0.5

    @property
    def confidence(self) -> float:
        return max(self.probability, 1 - self.probability)

    def at_least(self, line: float) -> bool:
        """True if P(yes) >= line. Use a LOW line for alarms you must not miss."""
        return self.probability >= line

    def short(self) -> str:
        return f"{'yes' if self.value else 'no'} {self.probability:.2f}"

    def to_dict(self) -> dict:
        return {"type": "yes_no", "value": self.value, "probability": round(self.probability, 4),
                "confidence": round(self.confidence, 4)}


@dataclass
class ChoiceAnswer:
    value: str
    probabilities: dict[str, float]
    confidence: float

    @property
    def ranked(self) -> list[tuple[str, float]]:
        return sorted(self.probabilities.items(), key=lambda pair: pair[1], reverse=True)

    @property
    def runner_up(self) -> str | None:
        ranked = self.ranked
        return ranked[1][0] if len(ranked) > 1 else None

    @property
    def margin(self) -> float:
        """Gap between first and second choice. Small gap = the model is torn."""
        ranked = self.ranked
        if len(ranked) < 2:
            return self.confidence
        return ranked[0][1] - ranked[1][1]

    def chance(self, option: str) -> float:
        return self.probabilities.get(option, 0.0)

    def short(self) -> str:
        return f"{self.value} {self.confidence:.2f}"

    def to_dict(self) -> dict:
        return {"type": "pick_one", "value": self.value, "confidence": round(self.confidence, 4),
                "probabilities": {k: round(v, 4) for k, v in self.probabilities.items()}}


@dataclass
class ScoreAnswer:
    value: float  # expected level, e.g. 2.4 on a 0..3 scale
    top: int  # highest level on the scale
    probabilities: dict[int, float] = field(default_factory=dict)

    @property
    def level(self) -> int:
        return int(round(self.value))

    @property
    def confidence(self) -> float:
        """Probability of the most likely level (0 if the API sent no spread)."""
        return max(self.probabilities.values()) if self.probabilities else 0.0

    @property
    def share(self) -> float:
        """Value scaled to 0..1, handy for comparing scales of different length."""
        return self.value / self.top if self.top else 0.0

    def short(self) -> str:
        return f"{self.value:.1f}/{self.top}"

    def to_dict(self) -> dict:
        return {"type": "rate", "value": round(self.value, 4), "level": self.level, "top": self.top,
                "confidence": round(self.confidence, 4),
                "probabilities": {k: round(v, 4) for k, v in self.probabilities.items()}}


Answer = Union[YesNoAnswer, ChoiceAnswer, ScoreAnswer]


# ─────────────────────────────────────────────────────────────
# Reading the raw reply
# ─────────────────────────────────────────────────────────────
def read_answers(raw: dict, questions: dict[str, Question]) -> dict[str, Answer]:
    results = find_results(raw)
    answers = {}
    for name, question in questions.items():
        if name not in results:
            raise AnswerFormatError(
                f"reply has no answer for '{name}'. Keys found: {list(results)[:10]}. "
                "If Google renamed fields, update the KEYS tuples in answers.py."
            )
        item = results[name]
        if question.kind == YES_NO:
            answers[name] = read_yes_no(item)
        elif question.kind == PICK_ONE:
            answers[name] = read_choice(item, question)
        elif question.kind == RATE:
            answers[name] = read_score(item, question)
        else:
            raise AnswerFormatError(f"unknown question type '{question.kind}'")
    return answers


def read_tokens(raw: dict) -> int:
    usage = first_present(raw, USAGE_KEYS, default={}) or {}
    return int(first_present(usage, TOKEN_KEYS, default=0) or 0)


def find_results(raw: dict) -> dict:
    """Results may come as {name: {...}} or as [{name: ..., ...}, ...]."""
    block = first_present(raw, RESULT_KEYS, default=raw)
    if isinstance(block, list):
        out = {}
        for item in block:
            name = first_present(item, NAME_KEYS)
            if name is not None:
                out[str(name)] = item
        return out
    if isinstance(block, dict):
        return block
    raise AnswerFormatError(f"cannot find results in reply: {str(raw)[:300]}")


def read_yes_no(item) -> YesNoAnswer:
    p = item if isinstance(item, (int, float)) else first_present(item, PROBABILITY_KEYS)
    if p is None:
        raise AnswerFormatError(f"yes_no answer has no probability: {item}")
    return YesNoAnswer(probability=float(p))


def read_choice(item, question: Question) -> ChoiceAnswer:
    probs = read_distribution(first_present(item, PROBABILITIES_KEYS, default={}))
    top = first_present(item, CHOICE_KEYS)
    if top is None and probs:
        top = max(probs, key=probs.get)
    if top is None:
        raise AnswerFormatError(f"pick_one answer has no choice: {item}")
    top = str(top)
    if top not in question.criteria:
        raise AnswerFormatError(f"model picked '{top}', which is not one of {list(question.criteria)}")
    confidence = first_present(item, ("confidence",))
    confidence = float(confidence) if confidence is not None else probs.get(top, 0.0)
    return ChoiceAnswer(value=top, probabilities=probs, confidence=confidence)


def read_score(item, question: Question) -> ScoreAnswer:
    top_level = len(question.criteria) - 1
    raw_probs = read_distribution(first_present(item, PROBABILITIES_KEYS, default={}))
    probs = {}
    for key, p in raw_probs.items():
        level = level_number(key, question)
        if level is not None:
            probs[level] = p
    value = item if isinstance(item, (int, float)) else first_present(item, SCORE_KEYS)
    if value is None and probs:
        value = sum(level * p for level, p in probs.items())
    if value is None:
        raise AnswerFormatError(f"rate answer has no score: {item}")
    return ScoreAnswer(value=float(value), top=top_level, probabilities=probs)


def read_distribution(block) -> dict[str, float]:
    """Accept {option: p} or [{option: ..., probability: ...}, ...]."""
    if isinstance(block, dict):
        return {str(k): float(v) for k, v in block.items() if isinstance(v, (int, float))}
    if isinstance(block, list):
        out = {}
        for entry in block:
            name = first_present(entry, OPTION_NAME_KEYS)
            p = first_present(entry, OPTION_P_KEYS)
            if name is not None and p is not None:
                out[str(name)] = float(p)
        return out
    return {}


def level_number(key: str, question: Question) -> int | None:
    """Scale levels may come back as '2' or as the level's text."""
    if str(key).isdigit():
        return int(key)
    try:
        return question.criteria.index(key)
    except ValueError:
        return None


def first_present(data, keys, default=None):
    if not isinstance(data, dict):
        return default
    for key in keys:
        if key in data and data[key] is not None:
            return data[key]
    return default
