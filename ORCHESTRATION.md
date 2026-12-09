# Orchestrating Many Decisions

> **Read time:** 8 minutes. **You need:** README.md sections 2 to 4.

```
┌─ In one breath ───────────────────────────────────────────────────┐
│  One call answers many questions about one input.                 │
│  A FLOW chains calls: each step's answers choose the next step.   │
│  Cheap questions first, detailed questions only when needed.      │
│  Every hop is recorded, so every outcome can be explained.        │
└───────────────────────────────────────────────────────────────────┘
```

---

## 1. Building blocks

```
 ┌──────────────┬──────────────────────────────────────────────────────┐
 │ AskStep      │ asks the model a group of questions, then routes      │
 │ RuleStep     │ plain Python, no API call, then routes                │
 │ route()      │ returns "next_step"  or  done(...)  or  human(...)    │
 │ Outcome      │ final label + reason + needs_human flag              │
 │ FlowState    │ the input, your data, every earlier answer, notes    │
 │ DecisionFlow │ holds the steps, runs one item or many in parallel    │
 │ FlowResult   │ outcome + every hop; .explain() prints the trail      │
 └──────────────┴──────────────────────────────────────────────────────┘
```

```
        item
          │
          ▼
   ┌─────────────┐
   │  AskStep A  │── client.ask(input, questions) ──► Decision
   └──────┬──────┘                                      │
          │ ◄────────── route(decision, state) ─────────┘
          │
   "B" ◄──┴──► done("LABEL") / human("why")
    │
    ▼
   ┌─────────────┐
   │ RuleStep B  │── check(state)  (reads state.decisions["A"])
   └──────┬──────┘
          ▼
       Outcome
```

---

## 2. Smallest useful flow

```python
from decision_kit import DecisionClient, DecisionFlow, AskStep, yes_no, pick_one, is_sure, done, human

client = DecisionClient()

questions = {
    "spam": yes_no("the message is advertising or a scam"),
    "team": pick_one({"billing": "charges, refunds", "technical": "errors, bugs", "other": "anything else"}),
}

def route(d, state):
    if d["spam"].probability >= 0.85:
        return done("CLOSE_SPAM")
    if is_sure(d["team"]):
        return done(f"ROUTE:{d['team'].value}")
    return human("team unclear")

flow = DecisionFlow("tickets", [AskStep("triage", questions, route)])

result = flow.run(client, "I was charged twice")
print(result.explain())
```

```
OUTCOME: ROUTE:billing
  [triage] -> ROUTE:billing
      spam                 no 0.03
      team                 billing 0.96
  calls=1  tokens=212  seconds=0.84
```

---

## 3. Seven orchestration patterns

### Pattern 1: GATE

```
 input ──► ask ──► sure ? ──yes──► act
                     └──no───► person
```
Use when one call is enough and a mistake needs a person to catch it.

### Pattern 2: CHAIN with early exit

```
 screen ──► classify ──► detail
   │           │            │
   └► stop     └► stop      └► stop
```
Put cheap, high-volume filters first (spam, language, empty). Most items stop at step 1. **Use case 1, 3**

### Pattern 3: RULES + MODEL

```
 ┌─ model ─┐     ┌─ rules ─┐     ┌─ rules ─┐
 │ reads   │ ──► │ compare │ ──► │ policy  │ ──► outcome
 │ input   │     │ claims  │     │ table   │
 └─────────┘     └─────────┘     └─────────┘
```
The model handles what is fuzzy (reading a photo). Python handles what must be exact (limits, policy). Policy people can edit a dict without touching prompts. **Use case 5**

### Pattern 4: DYNAMIC questions

```
 detect: mentions_battery = yes, mentions_price = no, mentions_sound = yes
                    │
                    ▼
 feelings: questions built on the fly ──► {feel_battery, feel_sound}
```
```python
def feeling_questions(state):
    detect = state.decisions["detect"]
    return {f"feel_{t}": FEEL for t in TOPICS if detect[f"mentions_{t}"].value}

AskStep("feelings", feeling_questions, after_feelings)   # pass the function, not a dict
```
**Use case 6**

### Pattern 5: JUDGE (decision model grades another model)

```
 request ──► chat model writes ──► judge (grounded? complete? invented?)
                   ▲                          │
                   └──────── retry ◄──────────┘   max 2 times
```
Pack several texts into one input with `labeled_text(question=..., sources=..., answer=...)`. **Use case 4**

### Pattern 6: CASCADE

```
 item ──► local model (free) ── sure ──► done
                 │
               unsure
                 ▼
          decision model (API)
```
**Use case 7**

### Pattern 7: TEACHER -> STUDENT

```
 unlabeled ──► decision model labels ──► keep sure labels ──► train local model
                                                                   │
            fewer API calls each week  ◄─────── retrain ◄──────────┘
```
**Use case 7**

---

## 4. Lopsided lines (the most important design choice)

```
               P(yes) for "post hints at self-harm"
 0.0 ─────────────0.30─────────────0.50───────────0.85──────── 1.0
                   │
          ALARM fires here.
          A false alarm costs one kind message.
          A miss could cost a life.
```

```
 question                   line         why
 ────────                   ────         ───
 self_harm  (alarm)         0.30         a miss is very costly
 may_cancel (alarm)         0.40         an unhappy customer is worth a call
 spam       (sure yes)      0.85         a wrong removal annoys a real user
 approve    (confidence)    0.90         money leaves the company
```

Keep lines in one visible place:

```python
from decision_kit import Lines
lines = Lines(default=0.85, per_name={"approve": 0.90, "tag": 0.60})
lines.ok("approve", d["approve"])
```

---

## 5. Reading earlier answers in later steps

```python
def after_escalate(d, state):
    team = state.answer("classify", "team").value     # from an earlier step
    if state.has("screen"): ...                       # did that step run?
    state.notes["flagged"] = [...]                    # scratch space between steps
    state.data["claimed_amount"]                      # your own fields per item
```

---

## 6. Running at scale

```
 items (list of dicts) ──► flow.run_many(client, items, workers=4)
                                    │
             ┌──────────────────────┼──────────────────────┐
             ▼                      ▼                      ▼
        worker 1               worker 2               worker 3 ...
             └──────────────────────┼──────────────────────┘
                                    ▼
                     results in the SAME order as items
```

```python
items = [{"id": "T1", "input": "..."}, {"id": "T2", "input": "..."}]
results = flow.run_many(client, items, workers=4)   # "id" lands in the results table

results_table(results)     # one row per item
outcome_counts(results)    # where items landed
cost_summary(results)      # calls, tokens, share automated
client.usage.summary()     # totals for the session
```

**Built-in safety**

```
 API fails after retries      ──►  HUMAN_REVIEW outcome  (never a silent guess)
 route returns unknown step   ──►  HUMAN_REVIEW outcome
 route loops forever          ──►  stops at max_steps, HUMAN_REVIEW
 reply missing an answer      ──►  AnswerFormatError, never a default value
```

---

## 7. Audit trail

```python
from decision_kit import AuditLog
log = AuditLog("logs/tickets.jsonl")
log.write_all(results, flow.name)
log.table()        # back into pandas
```

```
 one line per item:
 {time, flow, data, outcome, reason, needs_human, path, answers{step:{name:{value, confidence}}}, tokens}
```

```
 audit log ──► explain any outcome
          ──► override rate per outcome  ──► tune lines
          ──► human corrections          ──► training data for the student (Use case 7)
```

---

## 8. Cost thinking

```
 tokens per item  ≈  input tokens  x  number of ASK steps that ran
 (0 output tokens)
```

```
 put in step 1 ...                     because
 ─────────────────                     ───────
 questions that end most items         fewer second calls
 ALL questions that need the same      extra questions in the same call
 input and do not depend on answers    add little cost; extra calls resend the input
```

**Rule:** split into steps only when later questions **depend** on earlier answers, or when most items can **stop early**.
