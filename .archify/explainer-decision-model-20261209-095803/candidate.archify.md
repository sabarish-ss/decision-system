# How does gemini-decision-1 work, and how do you call it? {#decision-model}

`gemini-decision-1` answers a batch of structured questions about one input and returns **calibrated probabilities instead of text**, with zero output tokens.

- One call carries one input and many questions; every question gets its own probability.[](source:notes)
- Three question types cover every decision: yes or no (`noul`), pick one (`choice`) and rate on a scale (`score`).
- Probabilities run from 0.01 to 0.99 and are calibrated, so a fixed confidence line can decide when to act alone.[](source:notes)
- No text is generated, so there is no JSON to parse and nothing to break.

@answer scope="gemini-decision-1 · v1beta Decisions API · REST and the local decision_kit wrapper"
@meta locale=en style=product
@source notes title="Project notes: decision-system/context.md" path=doc/decision-system/context.md
@source kit title="decision_kit wrapper (questions, client, answers)" path=doc/decision-system/decision_kit/client.py

## What happens in one call? {#one-call}

@sequence id=call-flow title="One decision call"
| role frontend | Your code |
| role backend | Decisions API |
| role cloud | Decision model |
| actor app | Your code | frontend |
| actor api | Decisions API | backend |
| actor model | gemini-decision-1 | cloud |
| phase | Request |
| app | api | POST /v1beta/decisions + API key | emphasis |
| api | model | input + question batch |
| phase | Answer |
| model | api | probability per question | return |
| api | app | answers + input token usage | return |

@steps id=call-steps
| send | Your code | Send one input and a dictionary of named questions in a single POST. | call-flow | app |
| check | Decisions API | The API checks the key in the `x-goog-api-key` header and the model name. | call-flow | api |
| judge | gemini-decision-1 | The model scores every question against the same input. It writes no text. | call-flow | model |
| decide | Your code | Your code reads each probability and applies its own confidence line. | call-flow | app |

## What goes into the request? {#request}

@tree id=request-body title="Request body"
| body | Request body | - |
| model | model | body |
| input | input | body |
| questions | questions | body |
| qname | question name | questions |
| qtype | type | qname |
| qcriteria | criteria | qname |
| text | text | input |
| file | PDF, image, audio, video | input |

| Parameter | Value | What it does |
| --- | --- | --- |
| Endpoint | `POST https://generativelanguage.googleapis.com/v1beta/decisions` | The single REST route for decisions. |
| `x-goog-api-key` header | your `GEMINI_API_KEY` | Authenticates the call. |
| `model` | `"gemini-decision-1"` | Selects the decision model. |
| `input` | text, or one file | The one thing every question is asked about. |
| `questions` | object of named questions | Each key becomes a key in the answer. |
| `questions.<name>.type` | `noul`, `choice` or `score` | Picks the question type. |
| `questions.<name>.criteria` | string, object or list | Plain-English rule, options or scale levels. |
| client timeout | 60 s is a sensible start | Set on your HTTP client, not in the body. |

@callout level=note title="Question names"
Use short names with letters, digits and underscores, such as `tone` or `has_date`.
The same name comes back as the key of its answer.

## Which question type fits which decision? {#question-types}

| Type | Criteria format | You get back |
| --- | --- | --- |
| `noul` (yes or no) | one string: a statement that is true or false | `P(True)` from 0.01 to 0.99 |
| `choice` (pick one) | object: `{option: description}` | a probability for every option, the top choice and its confidence |
| `score` (rate) | ordered list: level 0 first, highest last | a weighted expected score on your scale |

```json title="All three types in one questions object"
{
  "formal": {
    "type": "noul",
    "criteria": "the text is written in a formal, professional tone"
  },
  "sentiment": {
    "type": "choice",
    "criteria": {
      "positive": "the writer is pleased or satisfied",
      "neutral": "no clear feeling either way",
      "negative": "the writer is unhappy or critical"
    }
  },
  "clarity": {
    "type": "score",
    "criteria": ["confusing", "understandable with effort", "clear", "clear and concise"]
  }
}
```

- Write `noul` criteria as a statement, not a question: "the text includes a date", not "date?".
- Keep `choice` options concrete and non-overlapping, and add an `other` option when inputs may fit none.
- Describe each `score` level so two people would apply it the same way.

## What comes back? {#response}

```mermaid title="Illustrative choice answer: one probability per option"
xychart-beta
  x-axis ["positive", "neutral", "negative"]
  y-axis "probability" 0 --> 1
  bar "P(option)" [0.81, 0.15, 0.04]
```

| Answer | Meaning | How to read it |
| --- | --- | --- |
| `noul` probability | chance the statement is true | 0.93 means yes, with confidence 0.93; 0.10 means no, with confidence 0.90 |
| `choice` probabilities | one value per option, summing to about 1 | top option = answer; gap to second = how torn the model is |
| `choice` confidence | probability of the top option | compare it with your confidence line |
| `score` value | expected level, such as 2.3 on 0 to 3 | between levels 2 and 3, nearer 2 |
| usage | input tokens only | output tokens are always 0 |

The chart values are illustrative, not measured.

@callout level=warning title="v1beta field names"
The API is in beta. The meaning of each answer comes from the project notes; the exact JSON field names were not confirmed online.
In `decision_kit`, only `answers.py` reads the raw reply, so a renamed field is fixed in one place.

## When should your code trust an answer? {#trust}

@workflow id=trust-gate title="Confidence line"
| role external | Answer |
| role backend | Check |
| role cloud | Action |
| ans | Answer arrives | external |
| sure | Confidence above line? | backend |
| act | Act automatically | cloud |
| person | Send to a person | cloud |
| ans > sure | |
| sure > act | yes | emphasis |
| sure > person | no | dashed |

@steps id=trust-steps
| arrive | Answer arrives | Each answer carries a confidence: the larger of P and 1 minus P for `noul`, the top probability for `choice`. | trust-gate | ans |
| compare | Confidence above line? | Compare it with a line you choose; 0.85 is the line used in the project notes. | trust-gate | sure |
| auto | Act automatically | Above the line, act without review. | trust-gate | act |
| review | Send to a person | Below the line, a person decides; nothing is decided silently. | trust-gate | person |

| Cost of a wrong answer | Line | Rule |
| --- | --- | --- |
| Severe if missed | alarm at P(yes) 0.30 | Act early; a false alarm is cheap {caution:Low line} |
| Money or trust lost | confidence 0.90 | Act only when very sure {good:Strict} |
| Minor | confidence 0.85 | Default line from the project notes |
| Analytics only | confidence 0.60 | Accept more automation |

These lines are rules of thumb, except 0.85, which comes from the project notes.[](source:notes)

## How do you call it? {#call-it}

```python title="Raw HTTP with httpx"
import os
import httpx

reply = httpx.post(
    "https://generativelanguage.googleapis.com/v1beta/decisions",
    headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"]},
    json={
        "model": "gemini-decision-1",
        "input": "Thank you for the quick reply, everything works now.",
        "questions": {
            "formal": {"type": "noul", "criteria": "the text is written in a formal tone"},
            "sentiment": {"type": "choice", "criteria": {
                "positive": "pleased or satisfied",
                "neutral": "no clear feeling",
                "negative": "unhappy or critical",
            }},
            "clarity": {"type": "score", "criteria": ["confusing", "clear", "clear and concise"]},
        },
    },
    timeout=60.0,
)
reply.raise_for_status()
print(reply.json())
```

```python title="Same call with decision_kit"
from decision_kit import DecisionClient, yes_no, pick_one, rate, is_sure

client = DecisionClient()          # reads GEMINI_API_KEY from env or .env

d = client.ask("Thank you for the quick reply, everything works now.", {
    "formal":    yes_no("the text is written in a formal tone"),
    "sentiment": pick_one({"positive": "pleased or satisfied",
                           "neutral": "no clear feeling",
                           "negative": "unhappy or critical"}),
    "clarity":   rate(["confusing", "clear", "clear and concise"]),
})

d["sentiment"].value, d["sentiment"].confidence   # top option and its probability
d["formal"].probability                           # P(True)
d["clarity"].value                                # expected level
is_sure(d["sentiment"])                           # confidence >= 0.85
```

| `decision_kit` helper | API type | Answer fields |
| --- | --- | --- |
| `yes_no(rule)` | `noul` | `.probability`, `.value`, `.confidence` |
| `pick_one(options)` | `choice` | `.value`, `.probabilities`, `.confidence`, `.margin` |
| `rate(levels)` | `score` | `.value`, `.level`, `.confidence` |

The wrapper retries on HTTP 429 and 5xx, and raises an error rather than guessing a missing answer.[](source:kit)

## Before your first call {#checklist}

- [ ] `GEMINI_API_KEY` is set in the environment or a `.env` file.
- [ ] The body names `"model": "gemini-decision-1"` and calls the `v1beta` endpoint.
- [ ] Every question has a simple name, a `type` and matching `criteria`.
- [ ] `choice` options do not overlap, and an `other` option exists where needed.
- [ ] Your code compares each confidence with a chosen line before acting.
- [ ] The first real reply was printed once to confirm the field names.
