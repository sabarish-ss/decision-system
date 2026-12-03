# Decision Systems with Gemini Decision 1

Practical notebooks and benchmarks for **`gemini-decision-1`**, Google's model built for structured decisions instead of free-form text generation.

---

## 1. What is Gemini Decision 1?

![What is Gemini Decision 1](images/slide_1_overview.png)

Normal chat LLMs generate text token by token. If you ask them to classify something or output a confidence score, you have to prompt for JSON, parse it, and hope the numbers make sense.

**Gemini Decision 1 skips text generation completely (`0` output tokens).** You pass one input (text, PDF, image, audio, or video) along with a batch of structured questions, and the `/v1beta/decisions` endpoint returns clean, calibrated probabilities for every question at once.

Official Google docs:
- [Gemini Decisions API Overview](https://aistudio.google.com/api-reference/decisions)
- [Create Decision Endpoint (`POST /v1beta/decisions`)](https://aistudio.google.com/api-reference/decisions/create-decision)

---

## 2. How the API Works (3 Question Types)

![The 3 Ways You Ask Questions](images/slide_2_question_types.png)

Every task maps to one of three question types:

1. **`noul` (Yes or No):** Checks a binary rule and returns `P(True)` from `0.01` to `0.99`.
2. **`choice` (Pick One):** Picks the best option from your `criteria` dict and returns the probability of every option.
3. **`score` (Rate on a Scale):** Evaluates an ordered list of rubric levels (`0` to `N`) and returns a weighted expected score.

You can mix and match all three in a single API call against the same `input`.

---

## 3. Why Data Scientists & AI Engineers Use It

![Safe Automation With Confidence Gates](images/slide_3_confidence_gate.png)

### For AI Engineers
- **Zero parsing bugs:** No broken JSON or regex cleanup because the API outputs `0` text tokens.
- **Built-in safety gate:** Every answer includes a calibrated `confidence` score (`0.0` to `1.0`). In `support_triage_engine.ipynb`, anything `>= 85%` auto-routes while anything `< 85%` goes straight to a human.

### For Data Scientists
- **No training data needed on Day 1:** Write plain English descriptions in `criteria` and ship an accurate classifier immediately.
- **Easy baseline:** Benchmark your zero-shot results before spending weeks labeling data for custom models.

---

## 4. Real Benchmark: Classical ML vs Decision 1

![Classical ML vs Gemini Decision 1](images/slide_4_benchmark.png)

I tested **Logistic Regression**, **Random Forest**, and **XGBoost** (all using TF-IDF) against **Gemini Decision 1** on the **5-class BBC News dataset** (`2,225` articles: `business`, `entertainment`, `politics`, `sport`, `tech`):

- **Classical ML (Logistic Regression, Random Forest, XGBoost):** Trained on `1,780` articles. All three hit **98.0% accuracy**, with Logistic Regression finishing in **0.76 seconds** and **$0** API cost.
- **Gemini Decision 1 (Zero-Shot):** Used **0 training examples** and hit **94.0% accuracy** (`29.13s`, `29,505` tokens for 50 test articles).
- **Hybrid (Logistic Regression + Decision 1):** Kept 80% of confident articles on Logistic Regression and sent only the 10 low-confidence articles (`< 60%`) to Decision 1 — hitting **98.0% accuracy** in **9.73s** while cutting token usage by **80.6%** (`5,737` tokens).

**Takeaway:**
- Have **1,000+ labeled rows** and fixed categories? Use **Logistic Regression** or **XGBoost** (fast, cheap, 98% accurate).
- Starting from **zero labels** or changing categories every week? Start with **Gemini Decision 1**, then combine both by letting Classical ML handle confident cases and Decision 1 handle tricky edge cases.

---

## 5. Notebooks in This Repo

- [`tutorial.ipynb`](tutorial.ipynb) — Step-by-step basics: SDK/REST setup, `noul`, `choice`, `score`, and batching.
- [`support_triage_engine.ipynb`](support_triage_engine.ipynb) — Confidence-gated ticket router (`AUTO-ROUTE` vs `HUMAN REVIEW`).
- [`rf_vs_decision1.ipynb`](rf_vs_decision1.ipynb) — Quick comparison of Random Forest vs Decision 1 on support tickets.
- [`benchmark_xgb_rf_lr_vs_decision1.ipynb`](benchmark_xgb_rf_lr_vs_decision1.ipynb) — Full 5-class BBC News benchmark across LR, RF, XGBoost, and Decision 1.

---

## Setup

1. Create a `.env` file in this folder:
   ```env
   GEMINI_API_KEY=your_api_key_here
   ```
2. Open any notebook and run the cells from top to bottom (each notebook installs its required packages in Step 1).
