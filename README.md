# decision-system

Single-pass probability scoring (`0.01` to `0.99`) across multimodal inputs using `gemini-decision-1`. Zero output tokens. No JSON parsing.

**Live demo:** [https://decision-systems-ss.vercel.app](https://decision-systems-ss.vercel.app) (HTTP 200, BYOK Google AI Studio key stored in your browser tab only)

---

## Why this beats JSON classification

Standard chat LLMs generate classification labels as text tokens. When you ask for confidence, you get a self-reported guess wrapped in fragile JSON.

| Dimension | Chat LLM (JSON mode) | `gemini-decision-1` (`v1beta/decisions`) |
| --- | --- | --- |
| Output tokens | >0 (billed per generated token) | `0` |
| Parsing failure mode | Broken JSON, missing keys, extra prose | Fixed schema per question type |
| Confidence value | Model-invented text (e.g. `"9/10"`) | Native probability (`0.01` to `0.99`) |
| Multi-question routing | Separate prompts or long JSON arrays | One input, many typed questions in a single pass |
| Threshold gating | Unreliable string heuristics | Explicit `confidence` and `alarm` gates in code |

---

## Three question primitives

Every request pairs one input (text, image, PDF, audio, or video) with one or more typed questions:

| `decision_kit` helper | API `type` | Return shape | Use when |
| --- | --- | --- | --- |
| `yes_no(rule)` | `noul` | `P(yes)` (`0.01` to `0.99`) | Binary policy checks, refund intent, safety alarms |
| `pick_one(options)` | `choice` | Winner + full distribution + `margin` | Routing tickets, tagging categories, model selection |
| `rate(levels)` | `score` | Expected value across `0..N` | Severity, customer mood, rubric grading |

**API contract gotcha:** For `noul` questions, `criteria` must be an object with `true_description` and `false_description` keys, not a plain string. Both `decision_kit/questions.py` and `src/lib/scoring-engine.ts` enforce this automatically.

---

## Quickstart: Next.js 15 workbench

### Option A: Use the hosted demo
1. Open [https://decision-systems-ss.vercel.app](https://decision-systems-ss.vercel.app).
2. Click **Set API key** and paste a key from [Google AI Studio](https://aistudio.google.com/apikey).
3. Select a preset, press **Ctrl + Enter**, and inspect the live probabilities alongside the raw request and response payloads.

### Option B: Run locally
```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Optionally set `GEMINI_API_KEY` in `.env.local` for server-side requests.

- `GET /api/health` runs a `HEAD` probe against Google's `v1beta/decisions` endpoint (consumes zero tokens) and reports reachability, status, and ping ms.
- `POST /api/decide` sends live inference only. Returns `401` if no key is provided via `x-goog-api-key` header or server env var, never fabricated numbers.

---

## Quickstart: Python (`decision_kit`)

```bash
pip install -r requirements.txt
echo "GEMINI_API_KEY=your-key" > .env
```

```python
from decision_kit import DecisionClient, yes_no, pick_one, rate, is_sure, alarm

with DecisionClient() as client:
    d = client.ask(
        "I was charged twice, please refund me!",
        {
            "team": pick_one({
                "billing": "charges, refunds, invoices",
                "technical": "errors, bugs, login",
                "other": "anything else",
            }),
            "urgent": yes_no("the customer cannot use the product right now"),
            "mood": rate(["calm", "annoyed", "upset", "furious"]),
        },
    )

auto_route = is_sure(d["team"], 0.85)   # act alone only at >= 85% confidence
escalate = alarm(d["urgent"], 0.30)     # flag early when a miss is costly
```

For batch workloads, `client.ask_many(inputs, questions, workers=4)` runs concurrently with exponential backoff retries on HTTP `429`, `500`, `502`, `503`, and `504`.

---

## Verified benchmark: BBC News (5 classes)

Exact executed outputs from [notebooks/labs/04-benchmark-xgb-rf-lr-vs-decision1.ipynb](notebooks/labs/04-benchmark-xgb-rf-lr-vs-decision1.ipynb) (`2,225` total rows, `1,780` train, `50`-item balanced eval slice with `10` per class across `business`, `entertainment`, `politics`, `sport`, `tech`):

| Approach | Accuracy | F1 | Recorded time | Tokens |
| --- | --- | --- | --- | --- |
| Logistic Regression (TF-IDF) | 98.0% | 98.0% | 0.50s | 0 |
| Random Forest | 98.0% | 98.0% | 2.56s | 0 |
| XGBoost | 98.0% | 98.0% | 8.22s | 0 |
| `gemini-decision-1` (zero-shot) | 94.0% | 94.0% | not printed in cell | 29,505 |
| Hybrid (`LR -> Decision-1` on `10/50` articles) | **98.0%** | **98.0%** | **5.66s** | **5,737 (-80.6%)** |

Use cheap local classifiers where training data exists and confidence is high. Escalate only ambiguous cases (`20%` in this run) to `gemini-decision-1`.

---

## Repository layout

Verified against tracked files on `main`:

```text
decision-system/
├── README.md
├── package.json              Next.js 15.5 + React 19 + Tailwind CSS
├── next.config.ts
├── requirements.txt          httpx, python-dotenv, pandas, scikit-learn, jupyter
├── decision_kit/             Python orchestration package
│   ├── __init__.py
│   ├── questions.py          yes_no(), pick_one(), rate() + noul schema guard
│   ├── client.py             DecisionClient, ask(), ask_many(), retries, Usage
│   ├── answers.py            YesNoAnswer, ChoiceAnswer, ScoreAnswer parsers
│   ├── gates.py              is_sure(), all_sure(), alarm(), Lines
│   ├── flow.py               DecisionFlow, AskStep, RuleStep, Outcome
│   ├── hybrid.py             TeacherStudent, Student, Scoreboard
│   └── audit.py              AuditLog
├── src/                      Next.js 15 workbench
│   ├── app/api/decide/route.ts   POST live inference + GET metadata
│   ├── app/api/health/route.ts   HEAD reachability probe (0 tokens)
│   ├── app/page.tsx
│   ├── app/layout.tsx
│   ├── app/globals.css
│   └── lib/                  scoring-engine.ts, presets.ts, types.ts
├── notebooks/
│   ├── labs/                 01-tutorial .. 04-benchmark-xgb-rf-lr-vs-decision1
│   └── use-cases/            01-support-ticket-orchestrator .. 07-self-training-classifier
├── docs/                     01-deep-dive .. 05-council-debate-spec
├── images/                   slide-01..04, use-case-01..07
├── logs/                     01-support-tickets .. 06-review-insights (.jsonl)
└── receipts/                 claims.csv + sample receipt images
```

---

## Honest scope and limits

- **Upstream API version:** Calls `https://generativelanguage.googleapis.com/v1beta/decisions` (`gemini-decision-1`). Both the Python client and TypeScript engine resolve multiple candidate response keys because `v1beta` schemas can shift.
- **No synthetic fallback:** The web app refuses to run without a real `GEMINI_API_KEY` (`401 MISSING_API_KEY`) and never returns mock probabilities.
- **Input cap in web API:** `POST /api/decide` enforces a `16,000`-character limit on `inputText`.
- **Multimodal file size:** `decision_kit.file_input()` uses base64 `inline_data`, which is subject to inline payload size limits. Large audio/video/PDF files require the Gemini Files API.
- **Benchmark sample size:** The BBC News eval table covers `50` held-out articles (`10` per class), so treat accuracy and token savings as directional rather than a full-corpus evaluation.
- **No automated test suite in repo yet:** Verification currently lives in executed notebooks and live `/api/health` + `/api/decide` checks.
