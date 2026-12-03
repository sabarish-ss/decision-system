# Gemini Decision 1 (`gemini-decision-1`) — Decision Systems Lab

Hands-on notebooks, production patterns, and empirical benchmarks for the **Gemini Decisions API** (`/v1beta/decisions`) — evaluating batches of structured questions (`noul`, `choice`, `score`) against a shared input with **calibrated closed-world probabilities** and **0 output tokens**.

---

## 1. What Is Gemini Decision 1?

![What Is Gemini Decision 1](images/slide_1_overview.png)

- **One shared input, many independent questions:** Pass text, documents, images, audio, or video once in `input` and evaluate multiple questions in a single API call.
- **Calibrated probabilities, not prose:** Returns exact closed-world probabilities and `confidence` in `[0, 1]` with `total_output_tokens = 0`.
- **No fragile JSON parsing:** Eliminates schema drift and prompt-hacking workarounds required when forcing chat models to emit scores.

---

## 2. The 3 Decision Primitives (`noul` · `choice` · `score`)

![The 3 Decision Primitives](images/slide_2_question_types.png)

| Primitive | Question Type | Input `criteria` Shape | Output Fields | Best For |
| :--- | :--- | :--- | :--- | :--- |
| **`noul`** | Binary (True / False) | `{"true_description": ..., "false_description": ...}` | `noul` (`P(True)` in `[0.01, 0.99]`), `confidence` | Guardrails, policy checks, SLA gates |
| **`choice`** | Single-Select | `{"id_1": "desc", "id_2": "desc", ...}` | `choice` (winner ID), `probabilities`, `confidence` | Multi-class routing, intent classification |
| **`score`** | Quantitative Rubric | `["level 0 desc", "level 1 desc", ...]` | `score` (expected value), `probabilities`, `legend`, `confidence` | Severity scoring, quality grading, evals |

---

## 3. Production Pattern: Confidence-Gated Routing

![Confidence-Gated Support Triage](images/slide_3_confidence_gate.png)

Because every answer returns a calibrated `confidence` score, you can enforce a deterministic safety boundary:
- **`min(confidence) >= 85%`** → **AUTO-ROUTE** immediately (zero human toil).
- **`min(confidence) < 85%`** → **HUMAN REVIEW** (safe escalation for ambiguous or mixed-intent inputs).

See the full runnable implementation in [`support_triage_engine.ipynb`](support_triage_engine.ipynb).

---

## 4. Benchmark: Classical ML vs Gemini Decision 1

![Classical ML vs Gemini Decision 1 Benchmark](images/slide_4_benchmark.png)

Evaluated on **2,225 BBC News articles** across **5 classes** (`business`, `entertainment`, `politics`, `sport`, `tech`) with a stratified 50-article test slice (`10` per class):

| Model | Accuracy | Macro-F1 | Total Time | Train Samples | API Tokens |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Logistic Regression (TF-IDF)** | **98.0%** | **98.0%** | **1.04s** | 1,780 | 0 |
| **Random Forest (TF-IDF)** | 98.0% | 98.0% | 5.27s | 1,780 | 0 |
| **XGBoost (TF-IDF)** | 98.0% | 98.0% | 9.63s | 1,780 | 0 |
| **Gemini Decision 1 (Zero-Shot)** | 94.0% | 94.0% | 29.90s | **0** | 29,505 |

### Data Scientist's Decision Rule
1. **Day 1 (0 labels):** Use **Gemini Decision 1** — ships in minutes with `94.0%` zero-shot accuracy and instant schema edits.
2. **At Scale (1,000+ labels):** Use **Logistic Regression** (or **XGBoost**) — hits `98.0%` in `1.04s` at `$0` token cost.
3. **Hybrid Production Architecture:** Run **Logistic Regression** for confident high-volume traffic, and route low-confidence edge cases to **Gemini Decision 1**.

---

## Notebooks in This Repo

| Notebook | What You'll Learn |
| :--- | :--- |
| [`tutorial.ipynb`](tutorial.ipynb) | End-to-end basics: SDK/REST fallback, `noul`, `choice`, `score`, and batching |
| [`support_triage_engine.ipynb`](support_triage_engine.ipynb) | Confidence-gated support router (`AUTO-ROUTE` vs `HUMAN REVIEW`) |
| [`rf_vs_decision1.ipynb`](rf_vs_decision1.ipynb) | Quick side-by-side comparison: Random Forest vs Gemini Decision 1 |
| [`benchmark_xgb_rf_lr_vs_decision1.ipynb`](benchmark_xgb_rf_lr_vs_decision1.ipynb) | 5-class BBC News benchmark across LR, RF, XGBoost, and Decision 1 |

---

## Quickstart

1. Create a local `.env` file (git-ignored):
   ```env
   GEMINI_API_KEY=your_api_key_here
   ```
2. Open any `.ipynb` notebook and run **All Cells** (each notebook installs its own dependencies in Step 1).
