"""
client.py - talk to gemini-decision-1

    input (text / file)  +  questions
                 │
                 ▼
        DecisionClient.ask()
                 │
     ┌───────────┴────────────┐
     │  POST /v1beta/decisions │   retries on 429 and 5xx
     └───────────┬────────────┘   (waits longer each time)
                 ▼
            Decision
     .answers  {name: Answer}
     .tokens   tokens billed
     .seconds  wall-clock time

    Many inputs at once:
        client.ask_many(list_of_inputs, questions, workers=4)
"""

from __future__ import annotations

import base64
import mimetypes
import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path

import httpx

from .answers import Answer, read_answers, read_tokens
from .questions import Question, to_api

try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:
    pass

API_URL = "https://generativelanguage.googleapis.com/v1beta/decisions"
MODEL = "gemini-decision-1"
RETRY_STATUS = {429, 500, 502, 503, 504}


class DecisionError(RuntimeError):
    """The API call failed after all retries, or the reply was unusable."""


# ─────────────────────────────────────────────────────────────
# Inputs
# ─────────────────────────────────────────────────────────────
def file_input(path: str | Path) -> dict:
    """Send a PDF, image, audio or video file as the input.

    Uses Gemini's usual inline_data shape (base64 + mime type).
    Check this one shape against Google's Decisions docs before production.
    Inline files have a size limit; very large files need the Files API.
    """
    path = Path(path)
    mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    data = base64.b64encode(path.read_bytes()).decode()
    return {"inline_data": {"mime_type": mime, "data": data}}


def labeled_text(**sections: str) -> str:
    """Join named sections into one input the model can tell apart.

        labeled_text(question="...", sources="...", answer="...")
        ->  QUESTION:
            ...

            SOURCES:
            ...
    """
    return "\n\n".join(f"{name.upper()}:\n{str(text).strip()}" for name, text in sections.items())


# ─────────────────────────────────────────────────────────────
# Results and usage
# ─────────────────────────────────────────────────────────────
@dataclass
class Decision:
    answers: dict[str, Answer]
    tokens: int
    seconds: float
    raw: dict = field(repr=False, default_factory=dict)

    def __getitem__(self, name: str) -> Answer:
        return self.answers[name]

    def weakest(self, names=None) -> float:
        """Lowest confidence among the named answers (all answers if None)."""
        names = names or list(self.answers)
        return min(self.answers[n].confidence for n in names)

    def to_row(self) -> dict:
        """Flat dict for a pandas table: name -> value, name_conf -> confidence."""
        row = {}
        for name, answer in self.answers.items():
            row[name] = answer.value
            row[f"{name}_conf"] = round(answer.confidence, 2)
        return row


@dataclass
class Usage:
    calls: int = 0
    errors: int = 0
    tokens: int = 0
    seconds: float = 0.0
    lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def add(self, tokens: int, seconds: float, failed: bool = False) -> None:
        with self.lock:
            self.calls += 1
            self.errors += int(failed)
            self.tokens += tokens
            self.seconds += seconds

    def reset(self) -> None:
        with self.lock:
            self.calls = self.errors = self.tokens = 0
            self.seconds = 0.0

    def summary(self) -> str:
        avg = self.tokens / self.calls if self.calls else 0
        return (f"calls={self.calls}  errors={self.errors}  tokens={self.tokens:,}  "
                f"avg_tokens/call={avg:,.0f}  api_seconds={self.seconds:.1f}")


# ─────────────────────────────────────────────────────────────
# Client
# ─────────────────────────────────────────────────────────────
class DecisionClient:
    """Reads GEMINI_API_KEY from the environment or a .env file."""

    def __init__(self, api_key: str | None = None, model: str = MODEL, url: str = API_URL,
                 timeout: float = 60.0, max_retries: int = 4, backoff: float = 1.5):
        key = api_key or os.getenv("GEMINI_API_KEY")
        if not key:
            raise DecisionError("No API key. Set GEMINI_API_KEY in your environment or in a .env file.")
        self.model = model
        self.url = url
        self.max_retries = max_retries
        self.backoff = backoff
        self.http = httpx.Client(timeout=timeout, headers={"x-goog-api-key": key})
        self.usage = Usage()

    # one input
    def ask(self, input, questions: dict[str, Question]) -> Decision:
        payload = {"model": self.model, "input": input, "questions": to_api(questions)}
        start = time.perf_counter()
        try:
            raw = self.post(payload)
            answers = read_answers(raw, questions)
        except Exception as error:
            self.usage.add(0, time.perf_counter() - start, failed=True)
            if isinstance(error, DecisionError):
                raise
            raise DecisionError(str(error)) from error
        seconds = time.perf_counter() - start
        tokens = read_tokens(raw)
        self.usage.add(tokens, seconds)
        return Decision(answers=answers, tokens=tokens, seconds=seconds, raw=raw)

    # many inputs, same questions
    def ask_many(self, inputs: list, questions: dict[str, Question], workers: int = 4) -> list:
        """Returns a list in the same order as inputs.
        Each item is a Decision, or a DecisionError if that one failed.
        """
        def one(item):
            try:
                return self.ask(item, questions)
            except DecisionError as error:
                return error

        with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
            return list(pool.map(one, inputs))

    def post(self, payload: dict) -> dict:
        wait = 1.0
        last_problem = ""
        for attempt in range(self.max_retries + 1):
            try:
                response = self.http.post(self.url, json=payload)
            except httpx.TransportError as error:
                last_problem = f"network error: {error}"
            else:
                if response.status_code == 200:
                    return response.json()
                last_problem = f"HTTP {response.status_code}: {response.text[:500]}"
                if response.status_code not in RETRY_STATUS:
                    raise DecisionError(last_problem)
                retry_after = response.headers.get("retry-after", "")
                if retry_after.isdigit():
                    wait = max(wait, float(retry_after))
            if attempt < self.max_retries:
                time.sleep(wait)
                wait *= self.backoff * 2
        raise DecisionError(f"gave up after {self.max_retries + 1} tries. Last problem: {last_problem}")

    def close(self) -> None:
        self.http.close()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()
