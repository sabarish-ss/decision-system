"""
questions.py - build the questions you send to gemini-decision-1

    Three question types, three builders:

    ┌────────────┬──────────────┬───────────────────────────────┐
    │ builder    │ API type     │ answer you get back           │
    ├────────────┼──────────────┼───────────────────────────────┤
    │ yes_no()   │ "noul"       │ P(yes) from 0.01 to 0.99      │
    │ pick_one() │ "choice"     │ best option + every option's P│
    │ rate()     │ "score"      │ expected level on your scale  │
    └────────────┴──────────────┴───────────────────────────────┘

    Example:
        questions = {
            "team":   pick_one({"billing": "payments, invoices, refunds",
                                "technical": "bugs, errors, crashes"}),
            "urgent": yes_no("the customer cannot use the product at all right now"),
            "mood":   rate(["calm", "annoyed", "upset", "furious"]),
        }
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Union

YES_NO = "noul"
PICK_ONE = "choice"
RATE = "score"

NAME_PATTERN = re.compile(r"^[A-Za-z][A-Za-z0-9_]{0,63}$")

Criteria = Union[str, dict, list]


@dataclass(frozen=True)
class Question:
    """One question. Build it with yes_no(), pick_one() or rate()."""

    kind: str
    criteria: Criteria

    @property
    def label(self) -> str:
        return {YES_NO: "yes_no", PICK_ONE: "pick_one", RATE: "rate"}[self.kind]

    @property
    def options(self) -> list[str]:
        """Option names (pick_one) or level numbers as text (rate)."""
        if self.kind == PICK_ONE:
            return list(self.criteria)
        if self.kind == RATE:
            return [str(i) for i in range(len(self.criteria))]
        return ["yes", "no"]

    def to_api(self) -> dict:
        if self.kind == YES_NO and isinstance(self.criteria, str):
            return {
                "type": self.kind,
                "instructions": f"Decide yes or no: {self.criteria}",
                "criteria": {
                    "true_description": self.criteria,
                    "false_description": f"Not: {self.criteria}",
                },
            }
        instructions = (
            "Pick the single best matching option."
            if self.kind == PICK_ONE
            else "Rate on the given ordered scale."
        )
        return {"type": self.kind, "instructions": instructions, "criteria": self.criteria}


def yes_no(rule: str) -> Question:
    """Ask: is this rule true for the input?

    Write the rule as a plain statement, not a question:
        good: "the customer asks for a refund"
        bad:  "refund?"
    """
    rule = (rule or "").strip()
    if not rule:
        raise ValueError("yes_no() needs a non-empty rule")
    return Question(YES_NO, rule)


def pick_one(options: dict[str, str]) -> Question:
    """Ask: which ONE option fits best?

    options = {short_name: plain-English description}
    Make descriptions concrete and non-overlapping.
    Add an "other" option when inputs might fit none of them.
    """
    if not isinstance(options, dict) or len(options) < 2:
        raise ValueError("pick_one() needs a dict with at least 2 options")
    clean = {}
    for name, text in options.items():
        name, text = str(name).strip(), str(text).strip()
        if not name or not text:
            raise ValueError("pick_one() options need a name and a description")
        clean[name] = text
    return Question(PICK_ONE, clean)


def rate(levels: list[str]) -> Question:
    """Ask: where on this scale does the input sit?

    levels[0] is the lowest, levels[-1] the highest.
    Describe each level so a stranger could apply it the same way.
    """
    clean = [str(level).strip() for level in (levels or [])]
    if len(clean) < 2 or not all(clean):
        raise ValueError("rate() needs at least 2 non-empty levels")
    return Question(RATE, clean)


def check_names(questions: dict[str, Question]) -> None:
    """Question names become keys in the reply, so keep them simple."""
    if not questions:
        raise ValueError("send at least one question")
    for name, question in questions.items():
        if not NAME_PATTERN.match(name):
            raise ValueError(f"question name '{name}' must be letters, digits or _ and start with a letter")
        if not isinstance(question, Question):
            raise TypeError(f"question '{name}' must be built with yes_no(), pick_one() or rate()")


def to_api(questions: dict[str, Question]) -> dict:
    check_names(questions)
    return {name: question.to_api() for name, question in questions.items()}


def describe(questions: dict[str, Question]) -> str:
    """Readable list of questions for notebooks and logs."""
    lines = []
    for name, q in questions.items():
        if q.kind == YES_NO:
            detail = q.criteria
        elif q.kind == PICK_ONE:
            detail = " | ".join(q.criteria)
        else:
            detail = f"0 = {q.criteria[0]}  ...  {len(q.criteria) - 1} = {q.criteria[-1]}"
        lines.append(f"  {name:<20} {q.label:<9} {detail}")
    return "\n".join(lines)
