"""
gates.py - decide when the model is sure enough to act alone

    Two kinds of lines:

    1. CONFIDENCE line  (is the model sure about ANY answer?)
         confidence >= 0.85  ──► act automatically
         confidence <  0.85  ──► send to a person

    2. ALARM line  (for yes/no questions where a miss is very costly)
         P(yes) >= 0.30  ──► raise the alarm, even though the model is unsure

    ┌──────────────────────────┬────────────┬──────────────────────────┐
    │ cost of a wrong answer   │ line       │ example                  │
    ├──────────────────────────┼────────────┼──────────────────────────┤
    │ someone could get hurt   │ alarm 0.30 │ post mentions self-harm  │
    │ money or trust is lost   │ conf 0.90  │ auto-approve a payment   │
    │ minor annoyance          │ conf 0.85  │ route ticket to a team   │
    │ nothing much             │ conf 0.60  │ tag for analytics        │
    └──────────────────────────┴────────────┴──────────────────────────┘
"""

from __future__ import annotations

from dataclasses import dataclass, field

from .answers import Answer, YesNoAnswer

AUTO_LINE = 0.85


def is_sure(answer: Answer, line: float = AUTO_LINE) -> bool:
    return answer.confidence >= line


def all_sure(answers: list[Answer], line: float = AUTO_LINE) -> bool:
    """Weakest-link rule: every answer that drives the action must be sure."""
    return all(a.confidence >= line for a in answers)


def alarm(answer: YesNoAnswer, line: float = 0.30) -> bool:
    """Fire when P(yes) reaches a deliberately low line."""
    return answer.probability >= line


def sure_yes(answer: YesNoAnswer, line: float = AUTO_LINE) -> bool:
    return answer.probability >= line


def sure_no(answer: YesNoAnswer, line: float = AUTO_LINE) -> bool:
    return (1 - answer.probability) >= line


@dataclass
class Lines:
    """Named confidence lines, so business rules live in one visible place.

        lines = Lines(default=0.85, per_name={"approve": 0.92, "tag": 0.60})
        lines.ok("approve", decision["approve"])
    """

    default: float = AUTO_LINE
    per_name: dict[str, float] = field(default_factory=dict)

    def line(self, name: str) -> float:
        return self.per_name.get(name, self.default)

    def ok(self, name: str, answer: Answer) -> bool:
        return answer.confidence >= self.line(name)
