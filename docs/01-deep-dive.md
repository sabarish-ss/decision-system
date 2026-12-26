# Decision Systems (`gemini-decision-1`) — Complete Deep Dive

> **Location:** `db/07_learning/decision-system/`  
> **Big Picture:** This folder is a hands-on engineering & benchmarking lab for **Google's `gemini-decision-1`**, a specialized model and API built for **structured, calibrated decision-making with `0` output tokens**—and how to combine it with **Classical ML** (`Logistic Regression`, `Random Forest`, `XGBoost`) in a **hybrid confidence-gated architecture**.

---

## 1. What Is This System, Basically?

Normal chat LLMs generate text token by token. When you use them for classification, routing, or scoring, you have to:
1. Prompt them to output JSON.
2. Parse the text with regex/JSON loaders (which can break).
3. Hope any self-reported "confidence score" is actually calibrated.

**`gemini-decision-1` skips text generation completely (`0` output tokens).**  
You send **one input** (text, PDF, image, audio, or video) + a **batch of structured questions**, and the API returns **calibrated probabilities** (`0.01` to `0.99`) for every question in a single call.

### Why It Matters in Production AI
- **Zero JSON/Parsing Bugs:** No malformed JSON, no regex cleanup.
- **Built-In Safety Gate:** Every decision has a calibrated `confidence` score, letting you **auto-route** high-confidence cases (`>= 85%`) and escalate low-confidence cases (`< 85%`) to a human.
- **Day-1 Zero-Shot Classifier:** No labeled training data required to ship a working baseline.

---

## 2. The APIs & How They Work

### Endpoint
```text
POST https://generativelanguage.googleapis.com/v1beta/decisions
```
- **Auth:** `x-goog-api-key: <GEMINI_API_KEY>` (or `google-genai` SDK with `http_options={"api_version": "v1beta"}`).
- **Model:** `gemini-decision-1`

### The 3 Question Types
You can mix and match all three in a single `questions` dictionary against the same `input`:

1. **`noul` (Yes / No):**
   - Checks a binary rule or condition.
   - Returns `P(True)` from `0.01` to `0.99` (e.g., *"Is this ticket an urgent outage?"*).
2. **`choice` (Pick One):**
   - Picks the best option from your `criteria` dictionary (plain-English descriptions of each class).
   - Returns the probability of every option + the top `choice` and `confidence`.
3. **`score` (Rate on a Scale):**
   - Evaluates an ordered list of rubric levels (`0` to `N`).
   - Returns a weighted expected score.

### Example Request Pattern (`httpx`)
```python
import httpx

response = httpx.post(
    "https://generativelanguage.googleapis.com/v1beta/decisions",
    headers={"x-goog-api-key": api_key},
    json={
        "model": "gemini-decision-1",
        "input": ticket_text,
        "questions": {
            "category": {
                "type": "choice",
                "criteria": {
                    "billing": "Payment, invoice, refund, or subscription issues",
                    "technical": "Bugs, crashes, API errors, or login failures",
                },
            },
            "is_urgent": {
                "type": "noul",
                "criteria": "Customer reports a production outage or data loss",
            },
        },
    },
    timeout=60.0,
)
```

---

## 3. What We Have Currently Built (Notebooks & Benchmarks)

| File | Purpose | Key Outcome |
| :--- | :--- | :--- |
| [`tutorial.ipynb`](../notebooks/labs/01-tutorial.ipynb) | Step-by-step API & SDK basics | Covers `v1beta` setup, `noul`, `choice`, `score`, and batching multiple questions in one call. |
| [`support_triage_engine.ipynb`](../notebooks/labs/02-support-triage-engine.ipynb) | Confidence-gated ticket router | Routes tickets with `>= 85%` confidence to `AUTO-ROUTE` and `< 85%` to `HUMAN REVIEW`. |
| [`rf_vs_decision1.ipynb`](../notebooks/labs/03-rf-vs-decision1.ipynb) | Small-data vs. zero-shot test | Compares **Random Forest (TF-IDF)** against zero-shot **Decision 1** on support tickets. |
| [`benchmark_xgb_rf_lr_vs_decision1.ipynb`](../notebooks/labs/04-benchmark-xgb-rf-lr-vs-decision1.ipynb) | Full 5-class BBC News benchmark | Compares **LR**, **RF**, **XGBoost**, **Decision 1**, and **Hybrid (LR + Decision 1)** on `2,225` articles. |

### Key Benchmark Findings (`2,225` BBC News Articles, 5 Classes)
- **Classical ML (Logistic Regression, Random Forest, XGBoost with TF-IDF):** Trained on `1,780` articles. All three hit **98.0% accuracy**; Logistic Regression finished in **0.76s** at **$0** API cost.
- **Gemini Decision 1 (Zero-Shot):** Used **0 training examples** and hit **94.0% accuracy** (`29.13s`, `29,505` tokens for 50 test articles).
- **Hybrid Architecture (Logistic Regression + Decision 1):** Kept 80% of confident articles on Logistic Regression and routed only the 10 low-confidence articles (`< 60%`) to Decision 1 — hitting **98.0% accuracy** in **9.73s** while cutting token usage by **80.6%** (`5,737` tokens).

---

## 4. Skill Set Required to Work With This System

1. **Python & HTTP/SDK Integration:**
   - `httpx` (timeouts, headers, JSON payloads), `google-genai` SDK (`v1beta`), `python-dotenv` for `.env` key management.
2. **Classical ML & Feature Engineering:**
   - `scikit-learn` (`TfidfVectorizer`, `LogisticRegression`, `RandomForestClassifier`, `train_test_split`, `LabelEncoder`, `accuracy_score`) and `xgboost`.
3. **Criteria & Rubric Engineering:**
   - Writing crisp, mutually exclusive plain-English `criteria` descriptions for `noul`, `choice`, and `score` questions.
4. **Confidence-Gate & Hybrid Routing Design:**
   - Designing probability thresholds (e.g., `< 60%` fallback to Decision 1, `>= 85%` auto-route) to balance accuracy, latency, and token cost.
5. **Evaluation & Cost Benchmarking:**
   - Measuring accuracy, wall-clock latency, and token consumption side-by-side across Classical ML, Zero-Shot LLM, and Hybrid pipelines.

---

## 5. Projects & How We Used Them for Analysis

1. **Support Triage Engine (`support_triage_engine.ipynb`):**
   - **Use Case:** Automated customer support routing.
   - **Analysis:** Demonstrated how batching `choice` (department) + `noul` (urgency) in one call with an `85%` confidence gate prevents silent misrouting.
2. **Small-Dataset Classifier Comparison (`rf_vs_decision1.ipynb`):**
   - **Use Case:** Cold-start classification when labeled data is scarce.
   - **Analysis:** Showed where zero-shot `gemini-decision-1` beats or matches a small-sample Random Forest without any training pipeline.
3. **Enterprise Hybrid Router (`benchmark_xgb_rf_lr_vs_decision1.ipynb`):**
   - **Use Case:** High-volume text classification (`2,225` BBC News articles across `business`, `entertainment`, `politics`, `sport`, `tech`).
   - **Analysis:** Proved the **Hybrid Pattern**—let fast, free Classical ML (`LogisticRegression`) handle the easy 80% and escalate only uncertain edge cases (`< 60%` confidence) to `gemini-decision-1`, achieving **98.0% accuracy** with **80.6% fewer tokens**.
