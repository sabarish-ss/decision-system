"""
flow.py - orchestrate many decisions into one outcome

    A flow is a small map of steps. Each step either asks the model
    (AskStep) or applies plain Python rules (RuleStep). After each step,
    a route function returns the NEXT STEP NAME or a final OUTCOME.

        input
          │
          ▼
     ┌─────────┐  route()  ┌─────────┐  route()  ┌─────────┐
     │ step A  │ ────────► │ step B  │ ────────► │ step C  │
     │ (ask)   │           │ (rules) │           │ (ask)   │
     └────┬────┘           └────┬────┘           └────┬────┘
          │                     │                     │
          ▼                     ▼                     ▼
       Outcome               Outcome               Outcome
     (stop early)          (stop early)          (final)

    Why steps instead of one giant call?
      - later questions can depend on earlier answers
      - cheap screening first, expensive detail only when needed
      - every hop is recorded, so you can explain each outcome

    Safety built in:
      - max_steps stops loops
      - any API error ends in a HUMAN_REVIEW outcome (on_error="human")
"""

from __future__ import annotations

import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Any, Callable, Union

from .answers import Answer
from .client import Decision, DecisionClient, DecisionError
from .questions import Question, describe


@dataclass(frozen=True)
class Outcome:
    """Where an item ends up."""

    label: str
    reason: str = ""
    needs_human: bool = False


HUMAN_REVIEW = "HUMAN_REVIEW"


def human(reason: str, label: str = HUMAN_REVIEW) -> Outcome:
    return Outcome(label=label, reason=reason, needs_human=True)


def done(label: str, reason: str = "") -> Outcome:
    return Outcome(label=label, reason=reason)


Next = Union[str, Outcome]


# ─────────────────────────────────────────────────────────────
# State passed to every step
# ─────────────────────────────────────────────────────────────
@dataclass
class FlowState:
    input: Any
    data: dict = field(default_factory=dict)  # your own fields: id, metadata, claims...
    decisions: dict[str, Decision] = field(default_factory=dict)
    notes: dict = field(default_factory=dict)  # scratch space routes can write to

    def answer(self, step: str, question: str) -> Answer:
        return self.decisions[step].answers[question]

    def has(self, step: str) -> bool:
        return step in self.decisions


# ─────────────────────────────────────────────────────────────
# Steps
# ─────────────────────────────────────────────────────────────
@dataclass
class AskStep:
    """Ask the model, then route.

    questions   dict, or a function(state) -> dict for questions that depend
                on earlier answers
    route       function(decision, state) -> next step name or Outcome
    make_input  optional function(state) -> input (default: the item's input)
    """

    name: str
    questions: Union[dict[str, Question], Callable[[FlowState], dict[str, Question]]]
    route: Callable[[Decision, FlowState], Next]
    make_input: Callable[[FlowState], Any] | None = None
    goes_to: tuple[str, ...] = ()  # documentation only, used by diagram()

    def questions_for(self, state: FlowState) -> dict[str, Question]:
        return self.questions(state) if callable(self.questions) else self.questions


@dataclass
class RuleStep:
    """Plain Python rules, no API call. check(state) -> next step name or Outcome."""

    name: str
    check: Callable[[FlowState], Next]
    goes_to: tuple[str, ...] = ()


Step = Union[AskStep, RuleStep]


# ─────────────────────────────────────────────────────────────
# Results
# ─────────────────────────────────────────────────────────────
@dataclass
class Hop:
    step: str
    went_to: str
    answers: dict[str, Answer] = field(default_factory=dict)
    tokens: int = 0
    seconds: float = 0.0


@dataclass
class FlowResult:
    outcome: Outcome
    hops: list[Hop]
    state: FlowState

    @property
    def path(self) -> str:
        return " > ".join(h.step for h in self.hops)

    @property
    def calls(self) -> int:
        return sum(1 for h in self.hops if h.answers)

    @property
    def tokens(self) -> int:
        return sum(h.tokens for h in self.hops)

    @property
    def seconds(self) -> float:
        return sum(h.seconds for h in self.hops)

    def explain(self) -> str:
        """Readable trail of every hop."""
        lines = [f"OUTCOME: {self.outcome.label}" + (f"  ({self.outcome.reason})" if self.outcome.reason else "")]
        for hop in self.hops:
            lines.append(f"  [{hop.step}] -> {hop.went_to}")
            for name, answer in hop.answers.items():
                lines.append(f"      {name:<20} {answer.short()}")
        lines.append(f"  calls={self.calls}  tokens={self.tokens:,}  seconds={self.seconds:.2f}")
        return "\n".join(lines)

    def to_row(self, include_answers: bool = True) -> dict:
        row = {key: value for key, value in self.state.data.items() if not isinstance(value, (dict, list))}
        row.update(outcome=self.outcome.label, reason=self.outcome.reason,
                   human=self.outcome.needs_human, path=self.path, calls=self.calls, tokens=self.tokens)
        if include_answers:
            for hop in self.hops:
                for name, answer in hop.answers.items():
                    row[name] = answer.value if not isinstance(answer.value, float) else round(answer.value, 2)
        return row


# ─────────────────────────────────────────────────────────────
# The flow
# ─────────────────────────────────────────────────────────────
class DecisionFlow:
    def __init__(self, name: str, steps: list[Step], start: str | None = None,
                 max_steps: int = 10, on_error: str = "human"):
        if not steps:
            raise ValueError("a flow needs at least one step")
        self.name = name
        self.steps = {}
        for step in steps:
            if step.name in self.steps:
                raise ValueError(f"two steps are named '{step.name}'")
            self.steps[step.name] = step
        self.start = start or steps[0].name
        self.max_steps = max_steps
        if on_error not in ("human", "raise"):
            raise ValueError("on_error must be 'human' or 'raise'")
        self.on_error = on_error

    def run(self, client: DecisionClient, input: Any, data: dict | None = None) -> FlowResult:
        state = FlowState(input=input, data=dict(data or {}))
        hops: list[Hop] = []
        current = self.start

        for _ in range(self.max_steps):
            step = self.steps.get(current)
            if step is None:
                return FlowResult(human(f"route pointed to unknown step '{current}'"), hops, state)

            start = time.perf_counter()
            try:
                if isinstance(step, RuleStep):
                    nxt = step.check(state)
                    hop = Hop(step=step.name, went_to="", seconds=time.perf_counter() - start)
                else:
                    questions = step.questions_for(state)
                    item_input = step.make_input(state) if step.make_input else state.input
                    decision = client.ask(item_input, questions)
                    state.decisions[step.name] = decision
                    nxt = step.route(decision, state)
                    hop = Hop(step=step.name, went_to="", answers=decision.answers,
                              tokens=decision.tokens, seconds=decision.seconds)
            except DecisionError as error:
                if self.on_error == "raise":
                    raise
                hops.append(Hop(step=step.name, went_to=HUMAN_REVIEW))
                return FlowResult(human(f"API problem at step '{step.name}': {str(error)[:200]}"), hops, state)

            if isinstance(nxt, Outcome):
                hop.went_to = nxt.label
                hops.append(hop)
                return FlowResult(nxt, hops, state)
            if not isinstance(nxt, str):
                raise TypeError(f"step '{step.name}' must return a step name or an Outcome, got {nxt!r}")
            hop.went_to = nxt
            hops.append(hop)
            current = nxt

        return FlowResult(human(f"stopped after {self.max_steps} steps (possible loop)"), hops, state)

    def run_many(self, client: DecisionClient, items: list, workers: int = 4,
                 input_key: str = "input") -> list[FlowResult]:
        """items: list of inputs, or list of dicts where item[input_key] is the input
        and every other key goes into state.data (kept in the results table)."""
        def one(item):
            if isinstance(item, dict) and input_key in item:
                data = {k: v for k, v in item.items() if k != input_key}
                return self.run(client, item[input_key], data)
            return self.run(client, item)

        with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
            return list(pool.map(one, items))

    def diagram(self) -> str:
        """Text map of the flow: steps, their questions and where they can go."""
        lines = [f"FLOW: {self.name}   (start = {self.start})", ""]
        for step in self.steps.values():
            kind = "rules" if isinstance(step, RuleStep) else "ask model"
            lines.append(f"[{step.name}]  ({kind})")
            if isinstance(step, AskStep) and not callable(step.questions):
                lines.append(describe(step.questions))
            elif isinstance(step, AskStep):
                lines.append("  (questions built from earlier answers)")
            if step.goes_to:
                lines.append("  goes to: " + "  |  ".join(step.goes_to))
            lines.append("")
        return "\n".join(lines)


# ─────────────────────────────────────────────────────────────
# Tables
# ─────────────────────────────────────────────────────────────
def results_table(results: list[FlowResult], include_answers: bool = True):
    import pandas as pd

    return pd.DataFrame([r.to_row(include_answers) for r in results])


def outcome_counts(results: list[FlowResult]):
    import pandas as pd

    counts = pd.Series([r.outcome.label for r in results]).value_counts()
    return counts.rename_axis("outcome").reset_index(name="items")


def cost_summary(results: list[FlowResult]) -> dict:
    n = len(results) or 1
    return {
        "items": len(results),
        "api_calls": sum(r.calls for r in results),
        "calls_per_item": round(sum(r.calls for r in results) / n, 2),
        "tokens": sum(r.tokens for r in results),
        "tokens_per_item": round(sum(r.tokens for r in results) / n),
        "sent_to_people": sum(r.outcome.needs_human for r in results),
        "automated_share": round(1 - sum(r.outcome.needs_human for r in results) / n, 3),
    }
