"""
hybrid.py - teacher (gemini-decision-1) trains a student (small local model)

    PHASE 1  TEACH                         PHASE 2  CLASSIFY
    ──────────────                         ─────────────────
    unlabeled texts                        new text
         │                                     │
         ▼                                     ▼
    teacher labels each                  student predicts (free, ~1 ms)
         │                                     │
    confidence >= teach_line ?           confidence >= trust_line ?
      │ no        │ yes                    │ yes            │ no
      ▼           ▼                        ▼                ▼
    drop      training set ──► student   use student     ask teacher
                                  ▲                         │
                                  └──── sure answers are ───┘
                                        saved for retrain()

    Needs scikit-learn.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field

from .client import DecisionClient, DecisionError
from .questions import PICK_ONE, Question


@dataclass
class Routed:
    text: str
    label: str | None
    confidence: float
    source: str  # "student", "teacher" or "failed"


@dataclass
class TeachReport:
    asked: int
    kept: int
    failed: int
    labels: dict[str, int]

    def __str__(self) -> str:
        spread = ", ".join(f"{k}={v}" for k, v in sorted(self.labels.items()))
        return f"asked={self.asked}  kept={self.kept}  dropped={self.asked - self.kept - self.failed}  failed={self.failed}\n  labels: {spread}"


class Student:
    """TF-IDF + logistic regression. Fast, cheap, explainable."""

    def __init__(self, max_features: int = 50_000):
        from sklearn.feature_extraction.text import TfidfVectorizer
        from sklearn.linear_model import LogisticRegression

        self.vectorizer = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True,
                                          max_features=max_features, min_df=1)
        self.model = LogisticRegression(max_iter=2000, class_weight="balanced")
        self.ready = False

    def fit(self, texts: list[str], labels: list[str]) -> None:
        if len(set(labels)) < 2:
            raise ValueError("the student needs examples of at least 2 different labels")
        self.model.fit(self.vectorizer.fit_transform(texts), labels)
        self.ready = True

    def predict(self, texts: list[str]) -> list[tuple[str, float]]:
        if not self.ready:
            raise RuntimeError("call fit() first")
        probs = self.model.predict_proba(self.vectorizer.transform(texts))
        best = probs.argmax(axis=1)
        return [(str(self.model.classes_[i]), float(row[i])) for i, row in zip(best, probs)]

    def top_words(self, per_label: int = 8) -> dict[str, list[str]]:
        """Words that push hardest toward each label: a quick sanity check."""
        names = self.vectorizer.get_feature_names_out()
        out = {}
        for i, label in enumerate(self.model.classes_):
            weights = self.model.coef_[i] if len(self.model.classes_) > 2 else self.model.coef_[0] * (1 if i else -1)
            out[str(label)] = [names[j] for j in weights.argsort()[::-1][:per_label]]
        return out


class TeacherStudent:
    def __init__(self, client: DecisionClient, question: Question, name: str = "label",
                 teach_line: float = 0.85, trust_line: float = 0.60, workers: int = 4):
        if question.kind != PICK_ONE:
            raise ValueError("TeacherStudent needs a pick_one() question")
        self.client = client
        self.question = question
        self.name = name
        self.teach_line = teach_line
        self.trust_line = trust_line
        self.workers = workers
        self.student = Student()
        self.memory_texts: list[str] = []
        self.memory_labels: list[str] = []

    def ask_teacher(self, texts: list[str]) -> list:
        return self.client.ask_many(texts, {self.name: self.question}, workers=self.workers)

    def teach(self, texts: list[str]) -> TeachReport:
        results = self.ask_teacher(texts)
        failed = 0
        for text, result in zip(texts, results):
            if isinstance(result, DecisionError):
                failed += 1
                continue
            answer = result[self.name]
            if answer.confidence >= self.teach_line:
                self.memory_texts.append(text)
                self.memory_labels.append(answer.value)
        self.retrain()
        return TeachReport(asked=len(texts), kept=len(self.memory_texts), failed=failed,
                           labels=dict(Counter(self.memory_labels)))

    def retrain(self) -> None:
        self.student.fit(self.memory_texts, self.memory_labels)

    def classify(self, texts: list[str], learn: bool = True) -> list[Routed]:
        guesses = self.student.predict(texts)
        out: list[Routed | None] = [None] * len(texts)
        unsure = []
        for i, (text, (label, conf)) in enumerate(zip(texts, guesses)):
            if conf >= self.trust_line:
                out[i] = Routed(text, label, conf, "student")
            else:
                unsure.append(i)

        if unsure:
            replies = self.ask_teacher([texts[i] for i in unsure])
            for i, reply in zip(unsure, replies):
                if isinstance(reply, DecisionError):
                    out[i] = Routed(texts[i], guesses[i][0], guesses[i][1], "failed")
                    continue
                answer = reply[self.name]
                out[i] = Routed(texts[i], answer.value, answer.confidence, "teacher")
                if learn and answer.confidence >= self.teach_line:
                    self.memory_texts.append(texts[i])
                    self.memory_labels.append(answer.value)
        return out


@dataclass
class Scoreboard:
    rows: list[dict] = field(default_factory=list)

    def add(self, name: str, correct: int, total: int, api_calls: int, tokens: int) -> None:
        self.rows.append({"approach": name, "accuracy": round(correct / total, 3) if total else 0.0,
                          "items": total, "api_calls": api_calls, "tokens": tokens})

    def table(self):
        import pandas as pd

        return pd.DataFrame(self.rows)
