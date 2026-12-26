# decision-system

Send **one input** + **many questions** to `gemini-decision-1`.
Get **probabilities** back (`0.01` to `0.99`). **Zero output tokens. No JSON parsing.**

**Live app:** [decision-systems-ss.vercel.app](https://decision-systems-ss.vercel.app)

---

## Try it in 60 seconds

1. Open [decision-systems-ss.vercel.app](https://decision-systems-ss.vercel.app).
2. Click **Set API key** and paste a key from [Google AI Studio](https://aistudio.google.com/apikey) (stored only in your browser tab).
3. Pick a use case, press **Ctrl + Enter**, and inspect the live probabilities + raw Google JSON.

- `GET /api/health` checks if Google's endpoint is reachable and shows ping ms.
- `POST /api/decide` sends live requests only (returns `401` if no key — never fakes numbers).

---

## Three question types

| Helper (`decision_kit`) | API type | What it returns | Example |
| --- | --- | --- | --- |
| `yes_no(rule)` | `noul` | `P(yes)` (`0.01–0.99`) | Is the customer asking for a refund? |
| `pick_one(options)` | `choice` | Winner + every option's `%` + `margin` | `billing`, `technical`, or `other` |
| `rate(levels)` | `score` | Expected level (`0..N`) | `calm` → `furious` |

---

## Run it in Python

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
                        "technical": "errors, bugs, login",
                        "other": "anything else"}),
    "urgent": yes_no("the customer cannot use the product right now"),
    "mood":   rate(["calm", "annoyed", "upset", "furious"]),
})

is_sure(d["team"], 0.85)   # act alone if >= 85% sure
alarm(d["urgent"], 0.30)   # flag early when a miss is costly
```

> **API gotcha:** `noul.criteria` must be an object (`true_description` and `false_description`), **not** a plain string.

---

## Why not just use a chat LLM?

- **Chat LLM:** generates text token-by-token, JSON can break, `"confidence: 9/10"` is just guessed text.
- **`gemini-decision-1`:** `0` output tokens, fixed probability structure, calibrated thresholds you can trust.

---

## BBC News benchmark (5 classes, 2,225 articles)

Source: [notebooks/labs/04-benchmark-xgb-rf-lr-vs-decision1.ipynb](notebooks/labs/04-benchmark-xgb-rf-lr-vs-decision1.ipynb) (`50` held-out items for API time & tokens):

| Approach | Accuracy | Time | Tokens |
| --- | --- | --- | --- |
| Logistic Regression (TF-IDF) | 98.0% | 0.76s | 0 |
| `gemini-decision-1` (zero-shot) | 94.0% | 29.13s | 29,505 |
| Hybrid (`LR < 0.60 → Decision-1`) | **98.0%** | **9.73s** | **5,737 (-80.6%)** |

---

## Folder map

All files use `lowercase-kebab-case` (except `README.md` and `decision_kit/*.py`, required by GitHub and Python).

```text
decision-system/
├── README.md
├── .github/workflows/ci.yml
├── docs/          01-deep-dive → 05-council-debate-spec
├── notebooks/
│   ├── labs/      01-tutorial → 04-benchmark-xgb-rf-lr-vs-decision1
│   └── use-cases/ 01-support-ticket-orchestrator → 07-self-training-classifier
├── decision_kit/  Python package (questions, client, answers, gates, flow, hybrid, audit)
├── src/           Next.js 15 workbench (/api/decide, /api/health, page.tsx)
├── tests/         Offline unit tests (test_decision_kit.py, scoring-engine.test.ts)
├── images/        slide-01..04, use-case-01..07
├── logs/          01-support-tickets → 06-review-insights (.jsonl)
└── receipts/      sample receipt images & claims.csv
```

---

## Verification & Honest Limits

Run all offline checks (no API key required):

```bash
pytest -v tests/test_decision_kit.py   # 7 passed
npm test                               # 4 passed (node --test)
npx tsc --noEmit                       # clean
npm run build                          # Next.js 15 production build
```

- **BYOK live inference:** The hosted app never fakes results; enter a Google AI Studio key (`sessionStorage` only) or it returns `401`.
- **Benchmark scope:** BBC News timing and token counts (`29,505` vs `5,737` tokens, `-80.6%`) are measured on a `50`-item held-out evaluation subset from the `2,225`-article dataset.
- **No server-side persistence:** Audit history in the workbench lives in browser memory for the current session only.
- **Upstream schema caveat:** `POST /v1beta/decisions` is `v1beta`; field aliases are isolated in `decision_kit/answers.py` and `src/lib/scoring-engine.ts`.
