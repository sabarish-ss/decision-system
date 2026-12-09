"""
audit.py - keep a record of every decision

    FlowResult ──► AuditLog.write() ──► one JSON line per item in a .jsonl file

    Why bother?
      - explain any outcome later ("why was this rejected?")
      - measure how often people override the model
      - people's corrections become training data for a local model
"""

from __future__ import annotations

import json
import threading
from datetime import datetime, timezone
from pathlib import Path

from .flow import FlowResult


class AuditLog:
    def __init__(self, path: str | Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.Lock()

    def write(self, result: FlowResult, flow_name: str = "") -> None:
        record = {
            "time": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "flow": flow_name,
            "data": {k: v for k, v in result.state.data.items() if isinstance(v, (str, int, float, bool))},
            "outcome": result.outcome.label,
            "reason": result.outcome.reason,
            "needs_human": result.outcome.needs_human,
            "path": [h.step for h in result.hops],
            "answers": {h.step: {n: a.to_dict() for n, a in h.answers.items()} for h in result.hops if h.answers},
            "tokens": result.tokens,
        }
        with self.lock, self.path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(record, ensure_ascii=False) + "\n")

    def write_all(self, results: list[FlowResult], flow_name: str = "") -> None:
        for result in results:
            self.write(result, flow_name)

    def read(self) -> list[dict]:
        if not self.path.exists():
            return []
        with self.path.open(encoding="utf-8") as f:
            return [json.loads(line) for line in f if line.strip()]

    def table(self):
        import pandas as pd

        return pd.DataFrame(self.read())
