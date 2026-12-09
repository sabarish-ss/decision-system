# Decision Systems (`gemini-decision-1` + `decision_kit`)

> **Big Picture:** `gemini-decision-1` skips free-form text generation (`0` output tokens) and returns **calibrated probabilities** (`0.01–0.99`) for `noul` (yes/no), `choice` (pick one), and `score` (rubric) questions in one call—eliminating JSON parsing bugs and enabling confidence-gated automation.

![Gemini Decision 1 Overview](images/slide_1_overview.png)

---

## Architecture Flow

```text
[ 📄 Input (Text / Image / PDF) ]
               │
               ▼
┌──────────────────────────────────────────┐
│  🧠 decision_kit (POST /v1beta/decisions)│
│  • noul (Yes/No)  • choice  • score      │
└──────────────┬───────────────────────────┘
               │ Calibrated Confidence (0.0 – 1.0)
      ┌────────┴────────┐
  >= 85%             < 85%
      │                 │
      ▼                 ▼
[ ✅ Auto-Route ]  [ 👤 Human Review ]
```

---

## Use Cases (`Use case 1–7` — Powered by `decision_kit`)

| # | Notebook | Problem Solved |
| :---: | :--- | :--- |
| **1** | [`Use case 1 - Support Ticket Orchestrator.ipynb`](Use%20case%201%20-%20Support%20Ticket%20Orchestrator.ipynb) | Screen spam/language, route tickets, escalate outages |
| **2** | [`Use case 2 - Community Content Moderation.ipynb`](Use%20case%202%20-%20Community%20Content%20Moderation.ipynb) | Safety checks (`noul`) + severity (`score`) with confidence gate |
| **3** | [`Use case 3 - Research Paper Screening.ipynb`](Use%20case%203%20-%20Research%20Paper%20Screening.ipynb) | Inclusion criteria + relevance rubric for literature review |
| **4** | [`Use case 4 - AI Assistant Router and Answer Judge.ipynb`](Use%20case%204%20-%20AI%20Assistant%20Router%20and%20Answer%20Judge.ipynb) | Intent routing (`choice`) + faithfulness/completeness judge |
| **5** | [`Use case 5 - Expense Receipt Approval.ipynb`](Use%20case%205%20-%20Expense%20Receipt%20Approval.ipynb) | Receipt image/text policy checks + auto-approval gate |
| **6** | [`Use case 6 - Product Review Insight Mining.ipynb`](Use%20case%206%20-%20Product%20Review%20Insight%20Mining.ipynb) | Batch sentiment, topic, churn & bug signal extraction |
| **7** | [`Use case 7 - Self-Training Classifier.ipynb`](Use%20case%207%20-%20Self-Training%20Classifier.ipynb) | Zero-shot pseudo-labels → train Classical ML → Hybrid router |

---

## Benchmarks & Labs (`Lab - *`)

![Classical ML vs Gemini Decision 1](images/slide_4_benchmark.png)

- [`Lab - tutorial.ipynb`](Lab%20-%20tutorial.ipynb) — `v1beta` SDK/REST basics (`noul`, `choice`, `score`, batching).
- [`Lab - support_triage_engine.ipynb`](Lab%20-%20support_triage_engine.ipynb) — Standalone confidence-gated triage prototype.
- [`Lab - rf_vs_decision1.ipynb`](Lab%20-%20rf_vs_decision1.ipynb) — Small-data Random Forest vs. zero-shot Decision 1.
- [`Lab - benchmark_xgb_rf_lr_vs_decision1.ipynb`](Lab%20-%20benchmark_xgb_rf_lr_vs_decision1.ipynb) — 5-class BBC News (`2,225` articles): **98.0% Hybrid accuracy** with **80.6% fewer tokens**.

---

## Setup

```env
GEMINI_API_KEY=your_api_key_here
```
Install dependencies: `pip install -r requirements.txt`, then run any notebook top-to-bottom.
