# gemini-decision-1: Start Here

> **Live App:** [decision-systems-mauve.vercel.app](https://decision-systems-mauve.vercel.app) — Interactive Next.js workbench calling `POST /v1beta/decisions` (`gemini-decision-1`, `0` output tokens).
> **Read time:** 8 minutes. Each section stands alone, so skip around.

```
┌─ The whole idea in 4 lines ───────────────────────────────────────┐
│  You send ONE input (text, PDF, image, audio, video)              │
│  plus a BATCH of questions.                                       │
│  You get back a PROBABILITY for every answer. No text, no JSON.   │
│  You decide in Python what to do with those probabilities.        │
└───────────────────────────────────────────────────────────────────┘
```

---

## Map of this folder

```
decision-system/
│
├── README.md                <- you are here: what it is, how to call it
├── docs/
│   ├── 01-deep-dive.md
│   ├── 02-orchestration.md  <- how to chain many decisions into one flow
│   ├── 03-use-cases.md      <- every notebook as a flowchart + 15 more ideas
│   ├── 04-context.md
│   └── 05-council-debate-spec.md
├── requirements.txt
│
├── decision_kit/            <- the Python library every notebook uses
│   ├── questions.py         yes_no / pick_one / rate
│   ├── client.py            DecisionClient (calls the API, retries)
│   ├── answers.py           reads the reply  <- ONLY file that knows the raw JSON
│   ├── gates.py             when to trust an answer
│   ├── flow.py              DecisionFlow: steps, routes, outcomes
│   ├── hybrid.py            teacher -> student cascade
│   └── audit.py             JSONL record of every decision
│
└── notebooks/
    ├── labs/                <- 01..04 tutorials & BBC benchmark
    └── use-cases/           <- 01..07 runnable projects
```

---

## 1. Chat model vs decision model

```
 CHAT MODEL                                DECISION MODEL (gemini-decision-1)
 ──────────                                ──────────────────────────────────
 prompt: "classify this, reply in JSON"    input + questions
        │                                         │
        ▼                                         ▼
 writes text token by token                returns probabilities, 0 output tokens
        │                                         │
        ▼                                         ▼
 parse JSON  (can break)                   already structured
        │                                         │
        ▼                                         ▼
 "confidence: 9/10"  (self-reported,       0.01 .. 0.99  (calibrated: 0.80 means
  not reliable)                             right about 80% of the time)
```

**Why calibration matters:** you can set a line like "act alone above 0.85, ask a person below" and trust it.

---

## 2. The three question types

```
┌────────────┬──────────┬───────────────────────────┬─────────────────────────────┐
│ kit helper │ API type │ use it for                │ you get                     │
├────────────┼──────────┼───────────────────────────┼─────────────────────────────┤
│ yes_no     │ noul     │ a rule: true or false?    │ P(yes)                      │
│ pick_one   │ choice   │ the best of N options     │ top option + P of each      │
│ rate       │ score    │ a level on your scale     │ expected level (e.g. 2.4/3) │
└────────────┴──────────┴───────────────────────────┴─────────────────────────────┘
```

```
 yes_no("the customer asks for a refund")
        ──►  P(yes) = 0.93

 pick_one({"billing": "...", "technical": "...", "other": "..."})
        ──►  billing 0.81 | technical 0.15 | other 0.04

 rate(["calm", "annoyed", "upset", "furious"])
        ──►  2.3  (between upset and furious, leaning upset)
```

Mix all three in one call. They are all answered about the **same input**.

---

## 3. Your first call (5 lines)

```python
from decision_kit import DecisionClient, yes_no, pick_one, rate

client = DecisionClient()          # reads GEMINI_API_KEY from env or .env

d = client.ask("I was charged twice, please refund me!", {
    "team":   pick_one({"billing": "charges, refunds, invoices",
                        "technical": "errors, bugs, login problems"}),
    "urgent": yes_no("the customer cannot use the product right now"),
    "mood":   rate(["calm", "annoyed", "upset", "furious"]),
})

d["team"].value, d["team"].confidence     # ("billing", 0.97)
d["urgent"].probability                   # 0.08
d["mood"].value                           # 1.6
```

### What every answer object gives you

```
 YesNoAnswer           ChoiceAnswer              ScoreAnswer
 ───────────           ────────────              ───────────
 .value  True/False    .value      "billing"     .value  2.4
 .probability 0.93     .confidence 0.97          .level  2
 .confidence  0.93     .probabilities {...}      .top    3
                       .runner_up  "technical"   .share  0.8  (value / top)
                       .margin     0.94          .probabilities {...}
```

`.margin` = gap between first and second choice. A small margin means the model is torn between two options.

### The same call without the kit (raw HTTP)

```python
import httpx

reply = httpx.post(
    "https://generativelanguage.googleapis.com/v1beta/decisions",
    headers={"x-goog-api-key": api_key},
    json={
        "model": "gemini-decision-1",
        "input": "I was charged twice, please refund me!",
        "questions": {
            "team":   {"type": "choice", "criteria": {"billing": "...", "technical": "..."}},
            "urgent": {"type": "noul",   "criteria": "the customer cannot use the product right now"},
            "mood":   {"type": "score",  "criteria": ["calm", "annoyed", "upset", "furious"]},
        },
    },
    timeout=60.0,
)
```

---

## 4. Trusting the answer: confidence lines

```
                   answer
                     │
           confidence >= line ?
           ┌─────────┴─────────┐
          yes                  no
           │                   │
           ▼                   ▼
     act automatically     a person decides
```

### One line does not fit all

```
 cost of a WRONG answer        kind of line            typical value
 ──────────────────────        ────────────            ─────────────
 someone could get hurt   ──►  ALARM on P(yes)    ──►  0.30  (fire early)
 money or trust lost      ──►  confidence         ──►  0.90
 minor annoyance          ──►  confidence         ──►  0.85
 analytics tag only       ──►  confidence         ──►  0.60
```

```python
from decision_kit import is_sure, all_sure, alarm, sure_yes, sure_no

is_sure(d["team"])                      # confidence >= 0.85
all_sure([d["team"], d["urgent"]])      # weakest-link rule
alarm(d["urgent"], 0.30)                # P(yes) >= 0.30
sure_no(d["urgent"])                    # P(no) >= 0.85
```

**Weakest-link rule:** if an action depends on three answers, the least confident one decides whether a person checks it.

---

## 5. Writing good criteria (this is the main skill)

```
┌───────────────────────────────────┬────────────────────────────────────────┐
│ weak                              │ strong                                 │
├───────────────────────────────────┼────────────────────────────────────────┤
│ yes_no("urgent?")                 │ yes_no("the customer cannot use the    │
│                                   │ product at all right now")             │
├───────────────────────────────────┼────────────────────────────────────────┤
│ pick_one({"bug": "bug",           │ pick_one({"technical": "errors, crashes│
│   "issue": "issue"})              │ , login failures", "billing": "charges,│
│   (overlap!)                      │ refunds", "other": "none of the above"})│
├───────────────────────────────────┼────────────────────────────────────────┤
│ rate(["bad", "ok", "good"])       │ rate(["serious flaws", "some weak      │
│                                   │ points", "sound", "strong in every     │
│                                   │ way"])                                 │
└───────────────────────────────────┴────────────────────────────────────────┘
```

**Checklist**

```
 [ ] statements, not questions          "the post threatens someone"
 [ ] concrete words a stranger could apply
 [ ] options do not overlap
 [ ] pick_one has an "other" option when inputs can fit none
 [ ] scale levels describe observable differences
 [ ] numbers? ask for BANDS:  under_25 | 25_to_100 | 100_to_500 | over_500
 [ ] maths? do it in Python first, then send the result as words
```

---

## 6. The patterns (details in docs/02-orchestration.md)

```
 1. GATE        one call ──► sure? act : person
 2. CHAIN       screen ──► classify ──► escalate       (stop early when possible)
 3. RULES+MODEL model reads the input, Python applies policy
 4. DYNAMIC     step 2 questions are built from step 1 answers
 5. JUDGE       another model writes, decision model grades
 6. CASCADE     cheap local model first, API only for hard cases
 7. TEACHER     API labels data, a local model learns from it
```

---

## 7. When NOT to use it

```
 need generated text (summaries, replies)    ──►  use a chat model
 exact number extraction (invoice total)     ──►  use an extraction model / OCR
                                                  (or bands, see Use case 5)
 millions of easy items, labels available    ──►  train a local model,
                                                  escalate the hard ones (Use case 7)
 a decision with legal effect on a person    ──►  model advises, a person decides
```

---

## 8. Setup

```bash
pip install -r requirements.txt
echo GEMINI_API_KEY=your-key > .env
jupyter lab
```

Open any `notebooks/use-cases/01..07-*.ipynb` and run top to bottom.

---

## 9. Assumptions to check on first run

The API is `v1beta`. The request shape comes from the project notes (`context.md`). Two things could not be confirmed online from this machine:

```
 what                          where to fix if it differs
 ────                          ──────────────────────────
 reply field names             decision_kit/answers.py   (KEYS tuples at the top)
 file input shape              decision_kit/client.py    (file_input)
```

If a reply has an unexpected shape, the kit raises `AnswerFormatError` and shows the keys it found. It never fills in a default answer.
