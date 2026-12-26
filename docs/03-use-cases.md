# Use Cases: Map and Ideas

> **Read time:** 6 minutes. Part A covers the 7 notebooks. Part B has 15 more ideas you can build with the same kit.

```
                         gemini-decision-1
                                │
     ┌──────────────┬───────────┼────────────┬──────────────┐
     ▼              ▼           ▼            ▼              ▼
  ROUTING       SAFETY      SCREENING     JUDGING       LEARNING
  UC1 tickets   UC2 posts   UC3 papers    UC4 answers   UC7 teacher
                            UC5 receipts  UC6 reviews       -> student
```

---

## Part A: The 7 notebooks

### At a glance

```
┌────┬──────────────────────────────┬──────────┬──────────────┬─────────────────────────┐
│ #  │ notebook                     │ input    │ steps        │ pattern                 │
├────┼──────────────────────────────┼──────────┼──────────────┼─────────────────────────┤
│ 1  │ Support Ticket Orchestrator  │ text     │ 3 ask        │ chain + early exit      │
│ 2  │ Community Content Moderation │ text     │ 2 ask        │ multi-label + context   │
│ 3  │ Research Paper Screening     │ text/PDF │ 2 ask        │ rule checklist          │
│ 4  │ AI Assistant Router + Judge  │ text     │ 1 + 1 ask    │ route + judge + retry   │
│ 5  │ Expense Receipt Approval     │ image/PDF│ 1 ask 2 rule │ rules + model           │
│ 6  │ Product Review Insight Mining│ text     │ 3 ask        │ dynamic questions       │
│ 7  │ Self-Training Classifier     │ text     │ cascade      │ teacher -> student      │
└────┴──────────────────────────────┴──────────┴──────────────┴─────────────────────────┘
```

---

### UC1: Support Ticket Orchestrator

```
 ticket ─► [screen] ─┬─ spam ───────────► CLOSE_SPAM
                     ├─ other language ─► TRANSLATION_QUEUE
                     ├─ no request ─────► SEND_ACKNOWLEDGEMENT
                     ▼
           [classify] ─┬─ urgent / upset / may cancel ─► [escalate]
                       ├─ team sure ──────────────────► ROUTE:<team>
                       └─ team unsure ────────────────► HUMAN_TRIAGE
                                                            │
           [escalate] ─┬─ wide outage ─► INCIDENT_CHANNEL   │
                       ├─ manager ─────► MANAGER_QUEUE      │
                       └─ else ────────► PRIORITY:<team> ◄──┘
```
**Lesson:** cheap filters first. Most tickets never reach step 3.

---

### UC2: Community Content Moderation

```
 post ─► [scan: 6 yes/no] ─┬─ self_harm >= 0.30 ─► OFFER_SUPPORT
                           ├─ spam only ─────────► REMOVE_SPAM
                           ├─ clean, all sure ───► ALLOW
                           ▼
                  [context] ─┬─ quoting to criticize / friendly joke ─► ALLOW_WITH_LABEL
                             ├─ severity 3 or threat ─────────────────► REMOVE_AND_REVIEW_ACCOUNT
                             ├─ severity 2 ───────────────────────────► REMOVE
                             ├─ severity 1 ───────────────────────────► LIMIT_REACH
                             └─ unsure ───────────────────────────────► HUMAN_REVIEW
```
**Lesson:** words alone mislead. A second look at context prevents wrong removals.

---

### UC3: Research Paper Screening

```
 abstract ─► [screen: 4 rules + design] ─┬─ review / observational ─► EXCLUDE (reason)
                                         ├─ any rule sure NO ───────► EXCLUDE (which rule)
                                         ├─ unclear ────────────────► MAYBE
                                         ▼
                                  [quality] ─┬─ good ─► INCLUDE_STRONG
                                             └─ weak ─► INCLUDE_WEAK
```
**Lesson:** one yes/no per rule gives a **reason** for every exclusion.

---

### UC4: AI Assistant Router and Answer Judge

```
 request ─► [route] ─┬─ out of scope ─► DECLINE_AND_REDIRECT
                     ├─ vague ────────► ASK_FOLLOW_UP
                     └─ tool ─────────► USE:<tool> ─► your chat model ─► draft
                                                                          │
                     ┌────────────────────────────────────────────────────┘
                     ▼
                 [judge] ─┬─ invented / ungrounded / off topic / incomplete ─► RETRY (reason)
                          ├─ good, unsure ─────────────────────────────────► SHOW_WITH_NOTE
                          └─ good, sure ───────────────────────────────────► SHOW
```
**Lesson:** grounded does not mean complete. Check both.

---

### UC5: Expense Receipt Approval

```
 receipt image + claim ─► [read] ─┬─ not receipt ─► REJECT_NOT_RECEIPT
                                  ├─ unreadable ──► ASK_FOR_BETTER_SCAN
                                  ▼
                          (match rules) ─── mismatch ─► HUMAN_CHECK_MISMATCH
                                  ▼
                          (policy rules) ─┬─► REJECT_POLICY
                                          ├─► ASK_FOR_DATE / ASK_FOR_ITEMIZED
                                          ├─► NEEDS_MANAGER
                                          └─► AUTO_APPROVE
```
**Lesson:** need a number? Ask for its **band** with pick_one.

---

### UC6: Product Review Insight Mining

```
 review ─► [detect] ─┬─ suspicious ─► QUARANTINE
                     ├─ no topic ───► OVERALL_ONLY
                     ▼
           [feelings: questions built from detect] ─┬─ asks feature ─► [request] ─► ANALYZED_WITH_REQUEST
                                                    └─ else ─────────► ANALYZED

 all reviews ─► mentions x pain per topic ─► FIX FIRST ranking
```
**Lesson:** dynamic questions skip topics nobody mentioned.

---

### UC7: Self-Training Classifier

```
 150 unlabeled ─► teacher ─► sure labels ─► student
                                               │
 200 new ─► student ─┬─ sure ───► answer (free)
                     └─ unsure ─► teacher ─► answer + saved for retrain
```
**Lesson:** zero human labels, and API cost falls with every retrain.

---

## Part B: 15 more ideas

Each one uses the same kit. Pick a pattern, write the questions, write the routes.

### Work and productivity

```
 1. MEETING TRANSCRIPT ROUTER                        input: transcript or audio
    [detect] has_decision? has_action_items? has_blocker?
       └─► [owner] pick_one team ─► post summary request to that team's channel

 2. EMAIL INBOX TRIAGE                               input: email text
    [screen] newsletter? needs_reply? meeting_request?
       ├─ newsletter ─► ARCHIVE
       ├─ meeting ────► [calendar] pick_one this_week / later / decline
       └─ needs reply ► rate urgency ─► TODAY / THIS_WEEK

 3. SURVEY OPEN-TEXT CODING                          input: free-text answer
    [code] yes_no per theme (8 themes) + rate sentiment
       └─► theme x sentiment table, same as UC6
```

### Engineering

```
 4. PULL REQUEST REVIEW ROUTER                       input: git diff
    [scan] adds_secret? breaking_change? pick_one area, rate size
       ├─ secret ─────────► BLOCK
       ├─ breaking / large ► SENIOR_REVIEW
       └─ docs only, sure ─► FAST_TRACK

 5. DUPLICATE BUG DETECTOR                           input: labeled_text(new=..., existing=...)
    [compare] same_root_cause? same_component? rate similarity
       └─ sure same ─► LINK_AS_DUPLICATE   else ─► NEW_ISSUE

 6. NIGHTLY DATASET HEALTH GATE                      input: stats written as words
    (rules) row count zero? ─► PAGE
    [judge] looks_normal? pick_one problem type, rate severity
       ├─ normal, sure ─► PUBLISH
       └─ else ─────────► HOLD + ticket
    tip: compute "% change vs last run" in Python, send words, not tables
```

### Documents and media

```
 7. CONTRACT CLAUSE CHECKER                          input: contract PDF
    [read] auto_renewal? exclusive? pick_one notice_period band,
           pick_one liability_cap band, governing_law_matches?
       └─ (policy rules) ─► SIGN / LEGAL_REVIEW / REJECT

 8. AD CREATIVE COMPLIANCE                           input: image
    [check] logo_visible? text_over_20_percent? claims_without_proof?
            pick_one audience
       └─► APPROVE / FIX_LIST / REJECT

 9. CALL QUALITY SCORECARD                           input: call audio
    [score] greeted? verified_identity? solved? rate empathy, rate clarity
       └─► weekly coaching list per agent

10. LECTURE VIDEO ACCESSIBILITY CHECK                input: video
    [check] slides_readable? speaker_audible? captions_present?
       └─► PUBLISH / NEEDS_CAPTIONS / RE-RECORD
```

### People and learning

```
11. ESSAY FEEDBACK HELPER                            input: essay text
    [rubric] rate thesis, rate evidence, rate structure, rate grammar
       └─► lowest rubric line ─► targeted feedback prompt for a chat model

12. ONLINE COURSE QUESTION ROUTER                    input: student forum post
    [route] pick_one topic (week 1..10), already_answered_in_faq?
       ├─ in FAQ ─► LINK_FAQ
       └─ else ───► TA_QUEUE:<week>

13. DIETARY LABEL CHECKER                            input: recipe text or menu photo
    [check] contains_nuts? contains_gluten? vegan? vegetarian?
       └─ alarm(contains_nuts, 0.30) ─► WARN   (a miss is costly)
```

### Safety and trust

```
14. PHISHING EMAIL DETECTOR                          input: email + headers as text
    [scan] urgent_pressure? asks_credentials? link_mismatch? sender_spoofed?
       ├─ 2+ signals ─► QUARANTINE
       ├─ 1 signal ───► WARN_BANNER
       └─ none, sure ─► DELIVER

15. MARKETPLACE LISTING REVIEW                       input: listing text + photo
    [check] prohibited_item? photo_matches_text? price_band pick_one
       ├─ prohibited ─► REMOVE
       ├─ mismatch ───► ASK_SELLER
       └─ ok ─────────► PUBLISH
```

---

## How to start a new use case (5 steps)

```
 [1] write the OUTCOMES first        (what can happen to an item?)
          │
 [2] write the RULES that lead there (in plain English)
          │
 [3] turn each fuzzy rule into a question   yes_no / pick_one / rate
          │
 [4] group questions into steps      (same input, no dependency = same step)
          │
 [5] write route() functions, set lines by cost of a mistake, run 50 items,
     check every HUMAN outcome, then tune
```
