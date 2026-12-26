# Decision Systems (`gemini-decision-1`)

Structured, single-pass probability scoring with **0 output tokens** — a Python toolkit (`decision_kit`), 11 runnable notebooks, verified BBC News benchmarks, and a live Next.js workbench calling Google's `POST /v1beta/decisions` endpoint directly.

**Live Workbench:** [decision-systems-ss.vercel.app](https://decision-systems-ss.vercel.app)

---

## Why a Decision Model Instead of a Chat LLM?

| Aspect | Chat LLM (JSON mode) | `gemini-decision-1` |
| --- | --- | --- |
| Output | Autoregressive text, decoded token by token | Calibrated probabilities (`0.01–0.99`), `0` output tokens |
| Reliability | JSON can truncate or fail parsing | Structurally valid by API contract |
| Confidence | Self-reported text (uncalibrated) | Calibrated probabilities safe for hard thresholds |
| Latency | Scales with output length | Single forward pass over all batched questions |

---

## Quick Start

### 1. Live Web Workbench (Zero Setup)
Open [decision-systems-ss.vercel.app](https://decision-systems-ss.vercel.app), click **Set API key**, enter a key from [Google AI Studio](https://aistudio.google.com/apikey) (kept in `sessionStorage` only), and run any of the 6 presets.

- `GET /api/health` probes `https://generativelanguage.googleapis.com/v1beta/decisions` reachability and reports ping latency.
- `POST /api/decide` forwards live `gemini-decision-1` requests (`401` if no key — no mock fallbacks).

### 2. Python Kit (`decision_kit`)
```bash
pip install -r requirements.txt
echo "GEMINI_API_KEY=your-key" > .env
jupyter lab
```

```python
from decision_kit import DecisionClient, yes_no, pick_one, rate, is_sure, alarm

client = DecisionClient()

d = client.ask("I was charged twice, please refund me!", {
    "team":   pick_one({"billing": "charges, refunds, invoices",
                        "technical": "errors, bugs, login problems",
                        "other": "anything else"}),
    "urgent": yes_no("the customer cannot use the product right now"),
    "mood":   rate(["calm", "annoyed", "upset", "furious"]),
})

d["team"].value, d["team"].confidence, d["team"].margin
is_sure(d["team"], 0.85)   # act alone above 0.85
alarm(d["urgent"], 0.30)   # low line when a miss is costly
```

### 3. Raw HTTP Contract (`v1beta/decisions`)
```python
import httpx

reply = httpx.post(
    "https://generativelanguage.googleapis.com/v1beta/decisions",
    headers={"x-goog-api-key": api_key},
    json={
        "model": "gemini-decision-1",
        "input": "I was charged twice, please refund me!",
        "questions": {
            "team": {
                "type": "choice",
                "instructions": "Pick the single best matching option.",
                "criteria": {
                    "billing": "charges, refunds, invoices",
                    "technical": "errors, bugs, login problems",
                },
            },
            "urgent": {
                "type": "noul",
                "instructions": "Decide yes or no: customer cannot use the product right now",
                "criteria": {
                    "true_description": "the customer cannot use the product right now",
                    "false_description": "Not: the customer cannot use the product right now",
                },
            },
            "mood": {
                "type": "score",
                "instructions": "Rate on the given ordered scale.",
                "criteria": ["calm", "annoyed", "upset", "furious"],
            },
        },
    },
    timeout=60.0,
)
```

> **Note:** `noul.criteria` requires an object (`true_description` / `false_description`), not a raw string. Passing a string triggers `HTTP 400: Expected an object, got string`.

---

## The Three Question Primitives

| Python helper | API type | Returns | Typical use |
| --- | --- | --- | --- |
| `yes_no(rule)` | `noul` | `P(yes) ∈ [0.01, 0.99]` | Binary policy check or alarm |
| `pick_one(options)` | `choice` | Winner + distribution + `margin` | Routing across mutually exclusive classes |
| `rate(levels)` | `score` | Expected level `0..N` + spread | Ordered rubric (urgency, toxicity, quality) |

---

## Lopsided Thresholds (`decision_kit/gates.py`)

A single threshold does not fit every mistake cost:

| Mistake cost | Gate type | Example line |
| --- | --- | --- |
| Someone could get hurt | `alarm(ans, 0.30)` | Self-harm or safety risk (fire early) |
| Money or trust is lost | `is_sure(ans, 0.90)` | Auto-approving expense payouts |
| Minor routing annoyance | `is_sure(ans, 0.85)` | Team assignment |
| Analytics tag only | `is_sure(ans, 0.60)` | Low-risk labeling |

---

## BBC News 5-Class Benchmark

From [notebooks/labs/04-benchmark-xgb-rf-lr-vs-decision1.ipynb](notebooks/labs/04-benchmark-xgb-rf-lr-vs-decision1.ipynb) (`2,225` articles; `50`-article held-out evaluation for API latency and tokens):

| Approach | Accuracy | Wall Time | Tokens (50 items) | Notes |
| --- | --- | --- | --- | --- |
| Logistic Regression (TF-IDF) | 98.0% | 0.76s | 0 | 1,780 labeled train rows |
| Random Forest (TF-IDF) | 98.0% | — | 0 | 1,780 labeled train rows |
| XGBoost (TF-IDF) | 98.0% | — | 0 | 1,780 labeled train rows |
| `gemini-decision-1` (Zero-Shot) | 94.0% | 29.13s | 29,505 | 0 labeled train rows |
| Hybrid (`LR < 0.60 → Decision-1`) | **98.0%** | **9.73s** | **5,737** | **80.6% fewer tokens** |

---

## Repository Structure

```text
decision-system/
├── README.md
├── docs/
│   ├── 01-deep-dive.md              # Architecture & benchmark summary
│   ├── 02-orchestration.md          # 7 flow patterns, lopsided lines, audit logs
│   ├── 03-use-cases.md              # UC1–UC7 maps + 15 additional ideas
│   ├── 04-context.md                # API contract notes
│   └── 05-council-debate-spec.md    # Product design debate & interview prep
├── decision_kit/                    # Python library (kept snake_case for imports)
│   ├── questions.py                 # yes_no / pick_one / rate builders
│   ├── client.py                    # DecisionClient with retries
│   ├── answers.py                   # Single JSON parser boundary
│   ├── gates.py                     # is_sure / all_sure / alarm / Lines
│   ├── flow.py                      # DecisionFlow, AskStep, RuleStep
│   ├── hybrid.py                    # Teacher → student cascade
│   └── audit.py                     # JSONL audit logging
├── notebooks/
│   ├── labs/                        # 01–04 tutorials & BBC benchmark
│   └── use-cases/                   # 01–07 end-to-end projects
├── src/                             # Next.js 15 App Router web workbench
│   ├── app/api/decide/route.ts      # Live POST /v1beta/decisions proxy
│   ├── app/api/health/route.ts      # Live endpoint reachability probe
│   └── app/page.tsx                 # Workbench & Benchmark UI
├── images/                          # Diagrams & slides (kebab-case)
├── logs/                            # Sample JSONL traces (01–06)
└── receipts/                        # Sample images & claims CSV for UC5
```

---

## License & Notes

Built around the `v1beta` Decisions endpoint. If Google updates reply field names, update only the lookup tuples in `decision_kit/answers.py` (Python) and `src/lib/scoring-engine.ts` (TypeScript). Unknown shapes raise `AnswerFormatError` instead of filling in silent defaults.
